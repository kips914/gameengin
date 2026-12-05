'use strict';
// Host tests with mocked toolchains; WSL and actual device execution are separate.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {flags,publishArtifact,compileScene,wslPath,diagnoseBuild,run}=require('../desktop-studio/build-runner.cjs');
const {EventEmitter}=require('node:events');
const {PassThrough}=require('node:stream');
(async()=>{
  let child;
  const hungSpawn=()=>{
    child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.signals=[];
    child.kill=signal=>child.signals.push(signal);child.unref=()=>{child.unreferenced=true;};return child;
  };
  await assert.rejects(run('hung',[],{spawnFn:hungSpawn,timeout:5,killGrace:5}),/Превышено время/);
  assert.deepEqual(child.signals,['SIGTERM','SIGKILL']);assert.equal(child.unreferenced,true);
  assert.equal(child.stdout.destroyed,true);assert.equal(child.stderr.destroyed,true);
  assert.deepEqual(flags('exe',false),[]);
  assert.deepEqual(flags('exe',true),['--allow-scripts']);
  assert.deepEqual(flags('apk',true,'/test/key'),['--allow-scripts','--native-core','--debug-keystore','/test/key','--native-script-core']);
  assert.throws(()=>flags('apk',false,''),/ключ/);
  assert.throws(()=>flags('other',false),/цель/);
  const calls=[];
  assert.equal(await wslPath('C:\\space & name\\a.json',async(cmd,args)=>{calls.push([cmd,args]);return '/mnt/c/space & name/a.json\n';},'wsl.exe'),'/mnt/c/space & name/a.json');
  assert.deepEqual(calls[0][1],['--exec','wslpath','-a','-u','C:\\space & name\\a.json']);
  await assert.rejects(wslPath('bad',async()=>'/a\n/b','wsl.exe'),/путь/);
  await assert.rejects(wslPath('C:\\x',async()=>{throw Error('WSL unavailable');},'wsl.exe'),/установленный дистрибутив WSL.*WSL unavailable/);
  const report={format:'AstraForgeBuildDoctor',version:1,target:'exe',checks:[{label:'Node',state:'missing',detail:'not found'}],missing:1,notice:'Presence only'};
  const commands=[];
  assert.deepEqual(await diagnoseBuild({root:'/example path',target:'exe',platform:'linux',execute:async(cmd,args)=>{commands.push([cmd,args]);return JSON.stringify(report);}}),report);
  assert.deepEqual(commands[0],['python3',['/example path/tools/desktop_build_doctor.py','--target','exe']]);
  const envValue='/home/sdk with spaces;$(touch bad)';
  await diagnoseBuild({root:'/x',target:'exe',platform:'linux',settings:{ANDROID_SDK_ROOT:envValue},execute:async(_cmd,_args,options)=>{assert.equal(options.env.ANDROID_SDK_ROOT,envValue);return JSON.stringify(report);}});
  const oldRoot=process.env.SystemRoot;process.env.SystemRoot='C:\\Windows';
  try {
    const wslCalls=[];
    await diagnoseBuild({root:'C:\\test path',target:'exe',platform:'win32',settings:{ANDROID_SDK_ROOT:envValue},execute:async(cmd,args)=>{
      wslCalls.push([cmd,args]);return args.includes('wslpath')?'/mnt/c/test path/tools/desktop_build_doctor.py\n':JSON.stringify(report);
    }});
    assert.equal(wslCalls.length,2);
    assert.deepEqual(wslCalls[1][1],['--exec','env',`ANDROID_SDK_ROOT=${envValue}`,'python3','/mnt/c/test path/tools/desktop_build_doctor.py','--target','exe']);
    const builds=[];
    const built=await compileScene({root:'C:\\test path',text:'{}',target:'exe',scripted:false,platform:'win32',settings:{ASTRA_ZIG_BIN:'/opt/zig tool'},execute:async(cmd,args)=>{
      builds.push(args);return args.includes('wslpath')?'/mnt/c/mock path\n':'ok';
    }});
    try {assert.deepEqual(builds.at(-1).slice(0,4),['--exec','env','ASTRA_ZIG_BIN=/opt/zig tool','python3']);}
    finally {await fs.rm(built.directory,{recursive:true,force:true});}
  } finally {if(oldRoot===undefined)delete process.env.SystemRoot;else process.env.SystemRoot=oldRoot;}
  await assert.rejects(diagnoseBuild({root:'/x',target:'apk',platform:'linux',execute:async()=>JSON.stringify(report)}),/Некорректный отчёт/);
  await assert.rejects(diagnoseBuild({root:'/x',target:'other',platform:'linux',execute:async()=>''}),/цель/);
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'astra-build-test-'));
  try {
    const source=path.join(dir,'built.exe'),dest=path.join(dir,'result.exe');
    await fs.writeFile(source,'built');await fs.writeFile(dest,'old');
    await assert.rejects(publishArtifact(source,dest,{...fs,rename:async()=>{throw Error('rename failed');}}),/rename failed/);
    assert.equal(await fs.readFile(dest,'utf8'),'old');
    assert.deepEqual((await fs.readdir(dir)).sort(),['built.exe','result.exe']);
    await publishArtifact(source,dest);assert.equal(await fs.readFile(dest,'utf8'),'built');
    await fs.writeFile(source,'');await assert.rejects(publishArtifact(source,dest),/выходной файл/);
    assert.equal(await fs.readFile(dest,'utf8'),'built');
    const invocations=[];
    const result=await compileScene({root:dir,text:'{}',target:'apk',scripted:true,keyPath:path.join(dir,'dev.keystore'),platform:'linux',execute:async(cmd,args)=>{
      invocations.push([cmd,args]);
      if(args.includes('--target'))await fs.writeFile(args[args.indexOf('--out')+1],'fake artifact');
      return 'mock';
    }});
    try {
      assert.equal(invocations.length,2);assert.equal(invocations[0][0],'python3');
      assert.ok(invocations[0][1].includes('--native-core'));assert.ok(invocations[0][1].includes('--native-script-core'));
      assert.ok(invocations[1][1].includes('--require-16k-pages'));assert.ok(invocations[1][1].includes('--require-script-physics'));
    } finally {await fs.rm(result.directory,{recursive:true,force:true});}
    await assert.rejects(compileScene({root:dir,text:'{}',target:'apk',scripted:false,keyPath:path.join(dir,'dev.keystore'),platform:'linux',execute:async(_cmd,args)=>{
      if(args.includes('--target')) {await fs.writeFile(args[args.indexOf('--out')+1],'bad');return 'mock';}
      throw Error('ABI rejected');
    }}),/ABI rejected/);
    assert.equal(await fs.readFile(dest,'utf8'),'built');
  } finally {await fs.rm(dir,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
