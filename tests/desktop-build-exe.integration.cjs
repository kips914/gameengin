'use strict';
// Opt-in real Linux/WSL toolchain integration. It does not run the Windows EXE.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {compileScene}=require('../desktop-studio/build-runner.cjs');
(async()=>{
  if(process.env.ASTRA_TEST_DESKTOP_EXE!=='1') {console.log('SKIP: set ASTRA_TEST_DESKTOP_EXE=1 and install Zig, Python, Node and objdump');return;}
  if(process.platform!=='linux' && process.platform!=='darwin')throw Error('Use Linux or macOS for this toolchain test');
  const root=path.resolve(__dirname,'..');
  const scene=process.env.ASTRA_TEST_DESKTOP_SCENE || 'examples/native_mesh_scene.json';
  const text=await fs.readFile(path.resolve(root,scene),'utf8');
  const settings=process.env.ASTRA_TEST_ZIG_BIN?{ASTRA_ZIG_BIN:process.env.ASTRA_TEST_ZIG_BIN}:{};
  const result=await compileScene({root,text,target:'exe',scripted:false,settings});
  try {
    const bytes=await fs.readFile(result.artifact);
    assert.equal(bytes.subarray(0,2).toString('ascii'),'MZ');
    const at=bytes.readUInt32LE(0x3c);assert.equal(bytes.subarray(at,at+4).toString('hex'),'50450000');
    assert.equal(bytes.readUInt16LE(at+4),0x8664,'Windows x64 PE');
    console.log(`Desktop scene exporter: Windows x64 PE, ${bytes.length} bytes (not executed on Windows)`);
  } finally {await fs.rm(result.directory,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
