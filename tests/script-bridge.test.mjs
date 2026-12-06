import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,readFileSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url)),bridge=resolve(root,'tools/script-bridge/compile.cjs');
if(!existsSync(resolve(root,'tools/script-bridge/node_modules/typescript')) || !existsSync(resolve(root,'tools/script-bridge/node_modules/coffeescript'))) {
  console.log('SKIP optional script bridge tests: npm ci --ignore-scripts in tools/script-bridge');process.exit(0);
}
const tmp=mkdtempSync(join(tmpdir(),'af-script-bridge-'));
function run(language,src,out) {return spawnSync(process.execPath,[bridge,language,src,out],{cwd:root,encoding:'utf8',timeout:30000});}
try {
  const scene=JSON.parse(readFileSync(resolve(root,'examples/script_bridge_scene.json'),'utf8'));
  for(const [lang,filename] of [['typescript','bob.ts'],['coffee','bob.coffee']]) {
    const src=resolve(root,'examples/scripts/'+filename),out=join(tmp,lang+'.js');
    const result=run(lang,src,out);assert.equal(result.status,0,result.stderr);const js=readFileSync(out,'utf8');
    assert.match(js,/update/);assert.match(js,/self\.astra\.elapsedSeconds/);
    assert.equal(scene.objects.find(o=>o.id===lang).components[0].source,js,'example scene stays in sync with its source');
    const retry=run(lang,src,out);assert.notEqual(retry.status,0);assert.equal(readFileSync(out,'utf8'),js,'existing output preserved');
  }
  function rejected(lang,text,pattern) {
    const src=join(tmp,'bad-input.'+(lang==='coffee'?'coffee':'ts')),out=join(tmp,'not-created.js');
    writeFileSync(src,text);const result=run(lang,src,out);assert.notEqual(result.status,0);assert.match(result.stderr,pattern);assert.equal(existsSync(out),false);
  }
  rejected('typescript','function update(dt: number, self: AstraSelf) { self.x = "oops"; }',/TypeScript errors/);
  rejected('typescript','export function update(dt: number, self: AstraSelf) {}',/Imports and exports/);
  rejected('typescript','async function update(dt: number, self: AstraSelf) {}',/Async/);
  rejected('typescript','function wrong() {}',/top-level update/);
  rejected('typescript','function update(dt: number, self: AstraSelf) { self.missing(); }',/TypeScript errors/);
  rejected('coffee','update = (dt, self) ->\n  await work()\n',/Async|await/i);
  rejected('coffee','answer = 42',/top-level update/);
  const bad=join(tmp,'invalid.ts');writeFileSync(bad,Buffer.from([0xc0,0xaf]));
  assert.notEqual(run('typescript',bad,join(tmp,'bad.js')).status,0);assert.equal(existsSync(join(tmp,'bad.js')),false);
  writeFileSync(bad,Buffer.alloc(65537,32));assert.notEqual(run('typescript',bad,join(tmp,'big.js')).status,0);
  const src=join(tmp,'input.ts');writeFileSync(src,'function update(dt: number, self: AstraSelf) {}');
  const alias=join(tmp,'alias.js');
  try {
    symlinkSync(src,alias);
    assert.notEqual(run('typescript',src,alias).status,0);assert.equal(readFileSync(src,'utf8'),'function update(dt: number, self: AstraSelf) {}');
  } catch(error) {if(process.platform!=='win32' || !['EPERM','EACCES'].includes(error.code))throw error;console.log('SKIP symlink test: Windows symlink privilege unavailable');}
  const same=join(tmp,'same.js');writeFileSync(same,'function update(dt: number, self: AstraSelf) {}');
  assert.notEqual(run('typescript',same,same).status,0);assert.match(readFileSync(same,'utf8'),/AstraSelf/);
  assert.notEqual(run('lua',src,join(tmp,'x.js')).status,0);
  console.log('TypeScript/CoffeeScript bridge validation and non-destructive output OK');
} finally {rmSync(tmp,{recursive:true,force:true});}
