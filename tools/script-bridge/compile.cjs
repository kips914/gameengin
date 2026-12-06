#!/usr/bin/env node
'use strict';
// Optional offline authoring bridge. Compilers inspect trusted source but never
// execute it. The result is plain global JavaScript for the native Script VM.
const fs=require('node:fs');
const path=require('node:path');
const {TextDecoder}=require('node:util');
let ts,coffee;
try {ts=require('typescript');coffee=require('coffeescript');}
catch { /* Optional dependencies are reported by compile(), not at import time. */ }
const MAX_BYTES=64*1024;
function readSource(filename) {
  const fd=fs.openSync(filename,'r');
  try {
    const stat=fs.fstatSync(fd);
    if(!stat.isFile() || stat.size>MAX_BYTES)throw Error('Source must be a regular file of at most 64 KiB.');
    const buf=Buffer.alloc(MAX_BYTES+1);let total=0,n;
    while(total<buf.length && (n=fs.readSync(fd,buf,total,buf.length-total,null))>0)total+=n;
    if(!total || total>MAX_BYTES)throw Error('Source must contain 1 to 65536 UTF-8 bytes.');
    let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,total));}
    catch {throw Error('Source must be valid UTF-8.');}
    if(text.includes('\0'))throw Error('NUL characters are not supported.');
    return text;
  } finally {fs.closeSync(fd);}
}
function diagnostics(errors) {
  return errors.slice(0,12).map(d=>{
    const where=d.file && d.start!==undefined ? `${path.basename(d.file.fileName)}:${d.file.getLineAndCharacterOfPosition(d.start).line+1}: ` : '';
    return where+ts.flattenDiagnosticMessageText(d.messageText,' ');
  }).join('\n');
}
function checkSourceTree(sourceFile,language) {
  if(ts.isExternalModule(sourceFile))throw Error('Imports and exports are not supported by the Script runtime.');
  let update=0,unsupported=false;
  for(const statement of sourceFile.statements) {
    if(ts.isFunctionDeclaration(statement) && statement.name?.text==='update' && statement.body)update++;
    if(language==='coffee' && ts.isExpressionStatement(statement) && ts.isBinaryExpression(statement.expression)) {
      const expr=statement.expression;
      if(expr.operatorToken.kind===ts.SyntaxKind.EqualsToken && ts.isIdentifier(expr.left) && expr.left.text==='update' &&
        (ts.isFunctionExpression(expr.right) || ts.isArrowFunction(expr.right)))update++;
    }
  }
  function visit(node) {
    if(ts.isAwaitExpression(node) || (ts.isCallExpression(node) && node.expression.kind===ts.SyntaxKind.ImportKeyword) ||
       (ts.canHaveModifiers(node) && ts.getModifiers(node)?.some(m=>m.kind===ts.SyntaxKind.AsyncKeyword)))unsupported=true;
    ts.forEachChild(node,visit);
  }
  visit(sourceFile);
  if(unsupported)throw Error('Async, await and dynamic imports are not supported by the Script runtime.');
  if(update!==1)throw Error('Define exactly one top-level update(dt, self) function.');
}
function compileTypeScript(source) {
  const input=path.join(__dirname,'__virtual_script__.ts'),api=path.join(__dirname,'astra-api.d.ts');
  const options={target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.None,strict:true,noEmitOnError:true,
    types:[],lib:['lib.es2020.d.ts'],skipLibCheck:true,newLine:ts.NewLineKind.LineFeed};
  const host=ts.createCompilerHost(options),read=host.readFile.bind(host),exists=host.fileExists.bind(host),get=host.getSourceFile.bind(host);
  host.readFile=f=>path.resolve(f)===input?source:read(f);
  host.fileExists=f=>path.resolve(f)===input||exists(f);
  host.getSourceFile=(f,version,onError,create)=>path.resolve(f)===input ? ts.createSourceFile(f,source,version,true,ts.ScriptKind.TS) : get(f,version,onError,create);
  let output='';host.writeFile=(name,text)=>{if(name.endsWith('.js'))output=text;};
  const program=ts.createProgram([input,api],options,host),file=program.getSourceFile(input);
  checkSourceTree(file,'typescript');
  const errors=ts.getPreEmitDiagnostics(program).filter(d=>d.category===ts.DiagnosticCategory.Error);
  if(errors.length)throw Error('TypeScript errors:\n'+diagnostics(errors));
  const result=program.emit();
  if(result.emitSkipped || !output)throw Error('TypeScript produced no JavaScript.');
  return output;
}
function compileCoffee(source) {
  let output;
  try {output=coffee.compile(source,{bare:true,header:false});}
  catch(error) {throw Error('CoffeeScript error: '+error.message);}
  const file=ts.createSourceFile('output.js',output,ts.ScriptTarget.ES2020,true,ts.ScriptKind.JS);
  if(file.parseDiagnostics.length)throw Error('Generated JavaScript is invalid: '+diagnostics(file.parseDiagnostics));
  checkSourceTree(file,'coffee');
  return output;
}
function compile(language,source) {
  if(!ts || !coffee)throw Error('Script bridge dependencies missing. Run npm ci --ignore-scripts in tools/script-bridge.');
  if(typeof source!=='string' || !source.length || Buffer.byteLength(source,'utf8')>MAX_BYTES || source.includes('\0'))throw Error('Source must contain 1 to 65536 valid UTF-8 bytes without NUL.');
  for(const ch of source) {const cp=ch.codePointAt(0);if(cp>=0xd800 && cp<=0xdfff)throw Error('Source contains invalid Unicode.');}
  const output=language==='typescript'?compileTypeScript(source):language==='coffee'?compileCoffee(source):null;
  if(output===null)throw Error('Language must be typescript or coffee.');
  if(output.includes('\0') || Buffer.byteLength(output,'utf8')>MAX_BYTES)throw Error('Compiled JavaScript exceeds 64 KiB or contains NUL.');
  return output;
}
function publishNew(filename,text) {
  const dest=path.resolve(filename),parent=path.dirname(dest);
  let temporary;
  try {
    temporary=fs.mkdtempSync(path.join(parent,'.astra-script-'));
    const staged=path.join(temporary,'script.js');
    fs.writeFileSync(staged,text,{encoding:'utf8',flag:'wx'});
    // Atomic create-if-absent, including dangling links; never overwrite input or output.
    fs.linkSync(staged,dest);
  } finally {if(temporary)fs.rmSync(temporary,{recursive:true,force:true});}
}
function main(args) {
  if(args.length!==3 || !['typescript','coffee'].includes(args[0]))throw Error('Usage: node compile.cjs <typescript|coffee> <source-file> <new-output.js>');
  if(path.extname(args[2]).toLowerCase()!=='.js')throw Error('Output file must end in .js.');
  const source=readSource(args[1]),output=compile(args[0],source);
  publishNew(args[2],output);
  console.log('Generated '+args[2]+' ('+Buffer.byteLength(output,'utf8')+' bytes). Review it before pasting into a trusted Script component.');
}
if(require.main===module) {try{main(process.argv.slice(2));}catch(error){console.error('Script bridge: '+error.message);process.exitCode=1;}}
module.exports={compile,readSource,publishNew};
