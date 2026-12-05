'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {KEYS,LIMIT,normalizeBuildEnv,readBuildSettings,saveBuildSettings}=require('../desktop-studio/build-settings.cjs');
const {processSettings}=require('../desktop-studio/build-runner.cjs');
(async()=>{
  assert.deepEqual(normalizeBuildEnv({ANDROID_SDK_ROOT:'',ANDROID_NDK_HOME:'/home/user/SDK & NDK'}),{ANDROID_NDK_HOME:'/home/user/SDK & NDK'});
  for(const bad of [{PATH:'/bin'},{JAVA_BIN:'relative'}, {JAVA_BIN:'/a\nother'}, {JAVA_BIN:'/a\0b'}, {JAVA_BIN:42}, [], null])assert.throws(()=>normalizeBuildEnv(bad));
  const injection='/sdk/$(touch marker); echo hello';
  const config=processSettings('win32',{ANDROID_NDK_HOME:injection});
  assert.deepEqual(config.prefix,['--exec','env',`ANDROID_NDK_HOME=${injection}`,'python3']);
  const linux=processSettings('linux',{ASTRA_ZIG_BIN:'/tmp/zig tool'});
  assert.equal(linux.options.env.ASTRA_ZIG_BIN,'/tmp/zig tool');assert.deepEqual(linux.prefix,[]);
  assert.equal(KEYS.length,11);
  assert.deepEqual(await readBuildSettings(path.join(__dirname,'../examples/desktop_build_tools.example.json')),{ASTRA_ZIG_BIN:'/opt/zig/zig',ANDROID_SDK_ROOT:'/opt/android-sdk',ANDROID_NDK_HOME:'/opt/android-ndk'});
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'astra-tool-settings-'));
  try {
    const file=path.join(dir,'build-tools.json');assert.deepEqual(await readBuildSettings(file),{});
    const expected={ANDROID_SDK_ROOT:'/home/test/sdk',ANDROID_NDK_HOME:injection};
    await saveBuildSettings(file,expected);assert.deepEqual(await readBuildSettings(file),expected);
    await assert.rejects(saveBuildSettings(file,{ANDROID_SDK_ROOT:'/new'},{...fs,rename:async()=>{throw Error('disk failure');}}),/disk failure/);
    assert.deepEqual(await readBuildSettings(file),expected);assert.deepEqual(await fs.readdir(dir),['build-tools.json']);
    await fs.writeFile(file,'{broken');await assert.rejects(readBuildSettings(file),/JSON/);
    await fs.writeFile(file,JSON.stringify({format:'AstraForgeBuildSettings',version:1,env:{PATH:'/bin'}}));
    await assert.rejects(readBuildSettings(file),/Недопустимая/);
    const large=await fs.open(file,'w');try {await large.truncate(LIMIT+1);} finally {await large.close();}
    await assert.rejects(readBuildSettings(file),/слишком велик/);
  } finally {await fs.rm(dir,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
