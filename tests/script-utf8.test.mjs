import {mkdtempSync,rmSync,existsSync,writeFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {execFileSync} from 'node:child_process';
const temp=mkdtempSync(join(tmpdir(),'af-script-utf8-'));
try {
 let state=0x9d2516a7;const rand=()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return state>>>0;};
 const input=[Buffer.from([0]),Buffer.from([0x7f]),Buffer.from([0xc0,0x80]),Buffer.from([0xed,0xa0,0x80]),Buffer.from([0xf4,0x90,0x80,0x80]),Buffer.from([0xf4,0x8f,0xbf,0xbf]),Buffer.from('Привет 🌍')];
 for(let i=0;i<20000;i++) {
  const n=1+rand()%8,bytes=Buffer.alloc(n);for(let j=0;j<n;j++)bytes[j]=rand()%256;input.push(bytes);
  if(i%5===0){let s='';for(let j=0;j<4;j++){let cp=1+rand()%0x10ffff;if(cp>=0xd800&&cp<=0xdfff)cp=0x20;s+=String.fromCodePoint(cp);}input.push(Buffer.from(s));}
 }
 const oracle=input.map(bytes=>{try{new TextDecoder('utf-8',{fatal:true}).decode(bytes);return bytes.includes(0)?'0':'1';}catch{return '0';}});
 const file=join(temp,'input.txt');writeFileSync(file,input.map(b=>b.toString('hex')).join('\n'));
 const exe=join(temp,'utf8');execFileSync('g++',['-std=c++17','-O2','-Wall','-Wextra','-Werror','-Wno-unused-parameter','-I',resolve('.'),resolve('tests/script_utf8.cpp'),'-o',exe],{stdio:'inherit'});
 function verify(label,output) {const rows=output.trim().split('\n');if(rows.length!==oracle.length)throw Error(`${label}: wrong count`);for(let i=0;i<rows.length;i++)if(rows[i]!==oracle[i])throw Error(`${label}: ${input[i].toString('hex')} expected ${oracle[i]}, got ${rows[i]}`);}
 verify('C++',execFileSync(exe,[file],{encoding:'utf8'}));
 const java=process.env.JAVA_BIN||'/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java',ecj=process.env.ECJ_JAR||'/tmp/android-sdk/ecj.jar',android=process.env.ANDROID_JAR||'/tmp/android-sdk/platforms/android-34/android.jar';
 if([java,ecj,android].every(existsSync)) {
  writeFileSync(join(temp,'Context.java'),'package android.content; public class Context {public android.content.res.AssetManager getAssets(){return null;}}');
  writeFileSync(join(temp,'AssetManager.java'),'package android.content.res; public class AssetManager {public java.io.InputStream open(String path) throws java.io.IOException {return null;}}');
  execFileSync(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-d',temp,join(temp,'Context.java'),join(temp,'AssetManager.java'),resolve('engine/android/com/astraforge/engine/core/ProjectScriptLoader.java'),resolve('tests/script_utf8.java')],{stdio:'inherit'});
  verify('Java loader',execFileSync(java,['-cp',temp,'ScriptUtf8Test',file],{encoding:'utf8'}));
  console.log(`${input.length} UTF-8 inputs agree between C++, Android loader and independent decoder`);
 } else console.log('Java UTF-8 loader skipped: configure JDK/SDK');
} finally {rmSync(temp,{recursive:true,force:true});}
