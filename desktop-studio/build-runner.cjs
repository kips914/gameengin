'use strict';
const path=require('node:path');
const fs=require('node:fs/promises');
const fsConstants=require('node:fs').constants;
const os=require('node:os');
const {spawn}=require('node:child_process');
const {StringDecoder}=require('node:string_decoder');
const {normalizeBuildEnv}=require('./build-settings.cjs');

const MAX_OUTPUT=512*1024*1024;
const LOG_LIMIT=24000;
function run(command,args,{timeout=900000,killGrace=2000,spawnFn=spawn,env=process.env}={}) {
  return new Promise((resolve,reject)=>{
    let child,done=false,timedOut=false,log='',graceTimer=null;
    const append=part=>{log=(log+part).slice(-LOG_LIMIT);};
    const timeoutError=()=>Error('Превышено время сборки. Дочерние процессы WSL могут завершиться не сразу.\n'+log);
    const groupKill=signal=>{
      if(process.platform!=='win32' && Number.isInteger(child.pid) && child.pid>0) {
        try {process.kill(-child.pid,signal);return;} catch(_) { /* Fall back to the direct child. */ }
      }
      try {child.kill(signal);} catch(_) { /* It may have exited already. */ }
    };
    try {child=spawnFn(command,args,{shell:false,windowsHide:true,detached:process.platform!=='win32',stdio:['ignore','pipe','pipe'],env});}
    catch(error){reject(error);return;}
    const out=new StringDecoder('utf8'),err=new StringDecoder('utf8');
    child.stdout.on('data',chunk=>append(out.write(chunk)));
    child.stderr.on('data',chunk=>append(err.write(chunk)));
    const timer=setTimeout(()=>{
      timedOut=true;groupKill('SIGTERM');
      if(done)return;
      // Some descendants can inherit the pipes or outlive the WSL launcher.
      // Do not leave the editor blocked forever if close never arrives.
      graceTimer=setTimeout(()=>{
        if(done)return;done=true;groupKill('SIGKILL');
        child.stdout.destroy();child.stderr.destroy();child.unref();reject(timeoutError());
      },killGrace);
    },timeout);
    child.once('error',error=>{if(done)return;done=true;clearTimeout(timer);if(graceTimer)clearTimeout(graceTimer);reject(timedOut?timeoutError():error);});
    child.once('close',(code,signal)=>{
      if(done)return;done=true;clearTimeout(timer);if(graceTimer)clearTimeout(graceTimer);append(out.end());append(err.end());
      if(timedOut)reject(timeoutError());
      else if(code!==0)reject(Error(`Процесс сборки завершился с ошибкой (${code??signal}).\n${log}`));
      else resolve(log);
    });
  });
}
function flags(target,scripted,key) {
  if(target!=='exe' && target!=='apk')throw Error('Неподдерживаемая цель сборки');
  if(typeof scripted!=='boolean')throw Error('Некорректное состояние скриптов');
  const result=[];
  if(scripted)result.push('--allow-scripts');
  // Never label a Java-only demo as a native APK: require the NDK core.
  if(target==='apk') {
    if(typeof key!=='string' || !key)throw Error('Не указан тестовый ключ APK');
    result.push('--native-core','--debug-keystore',key);
    if(scripted)result.push('--native-script-core');
  }
  return result;
}
function wslExecutable(systemRoot=process.env.SystemRoot) {
  if(!systemRoot)throw Error('Не найден SystemRoot для запуска WSL');
  return path.win32.join(systemRoot,'System32','wsl.exe');
}
async function wslPath(filename,execute,wsl) {
  let result;
  try {result=(await execute(wsl,['--exec','wslpath','-a','-u',filename],{timeout:30000})).trim();}
  catch(error) {throw Error('Не удалось запустить WSL или преобразовать путь. Проверьте установленный дистрибутив WSL и доступ к диску Windows. Подробности: '+error.message);}
  if(!result.startsWith('/') || result.includes('\n') || result.includes('\0'))throw Error('WSL не смог преобразовать путь: '+filename);
  return result;
}

// Stages the built artifact beside the destination and publishes only after
// successful compilation and ABI checks. Replacing symlinks is handled by the
// caller, which resolves the dialog result before calling this function.
async function publishArtifact(source,destination,io=fs) {
  const stat=await io.stat(source);
  if(!stat.isFile() || stat.size<=0 || stat.size>MAX_OUTPUT)throw Error('Сборщик не создал допустимый выходной файл');
  const parent=path.dirname(path.resolve(destination));let directory=null;
  try {
    let mode=null;
    try {mode=(await io.stat(destination)).mode & 0o777;}
    catch(error){if(error.code!=='ENOENT')throw error;}
    directory=await io.mkdtemp(path.join(parent,'.astraforge-build-'));
    const staged=path.join(directory,'artifact');
    await io.copyFile(source,staged,fsConstants.COPYFILE_EXCL);
    const handle=await io.open(staged,'r+');
    try {await handle.sync();} finally {await handle.close();}
    if(mode!==null)await io.chmod(staged,mode);
    await io.rename(staged,destination);
  } finally {if(directory)await io.rm(directory,{recursive:true,force:true}).catch(()=>{});}
}

function processSettings(platform,settings) {
  const env=normalizeBuildEnv(settings),assignments=Object.entries(env).map(([key,value])=>`${key}=${value}`);
  if(platform==='win32')return {prefix:['--exec',...(assignments.length?['env',...assignments]:[]),'python3'],options:{}};
  if(platform==='linux' || platform==='darwin')return {prefix:[],options:{env:{...process.env,...env}}};
  throw Error('Эта платформа сборки не поддерживается');
}
async function compileScene({root,text,target,scripted,keyPath,settings={},platform=process.platform,execute=run}) {
  if(typeof text!=='string')throw Error('Некорректная сцена');
  const config=processSettings(platform,settings);
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'astraforge-desktop-'));
  try {
    const input=path.join(directory,'scene.json'),output=path.join(directory,'Scene.'+target);
    await fs.writeFile(input,text,{encoding:'utf8',flag:'wx',mode:0o600});
    let script=path.join(root,'tools','build_scene.py'),verify=path.join(root,'tools','verify_android_abi.py');
    let scene=input,artifact=output,key=keyPath,command='python3';
    if(platform==='win32') {
      const wsl=wslExecutable();command=wsl;
      [script,verify,scene,artifact]=await Promise.all([script,verify,scene,artifact].map(p=>wslPath(p,execute,wsl)));
      if(target==='apk')key=await wslPath(keyPath,execute,wsl);
    }
    const args=[script,scene,'--target',target,'--out',artifact,...flags(target,scripted,key)];
    let log=await execute(command,[...config.prefix,...args],config.options);
    if(target==='apk') {
      // A header/symbol check does not prove Android device compatibility.
      const abiArgs=[verify,artifact,'--require-16k-pages','--require-world-ray'];
      if(scripted)abiArgs.push('--require-script','--require-script-physics');
      log+='\n'+await execute(command,[...config.prefix,...abiArgs],config.options);
    }
    return {directory,artifact:output,log:log.slice(-LOG_LIMIT)};
  } catch(error) {
    await fs.rm(directory,{recursive:true,force:true}).catch(()=>{});
    throw error;
  }
}
async function diagnoseBuild({root,target,settings={},platform=process.platform,execute=run}) {
  if(target!=='exe' && target!=='apk')throw Error('Неподдерживаемая цель диагностики');
  const config=processSettings(platform,settings);
  let script=path.join(root,'tools','desktop_build_doctor.py'),command='python3';
  if(platform==='win32') {
    command=wslExecutable();script=await wslPath(script,execute,command);
  }
  let report;
  try {report=JSON.parse(await execute(command,[...config.prefix,script,'--target',target],{...config.options,timeout:30000}));}
  catch(error) {throw Error('Не удалось выполнить диагностику: '+error.message);}
  if(report?.format!=='AstraForgeBuildDoctor' || report.version!==1 || report.target!==target || !Array.isArray(report.checks) || report.checks.length>40 ||
     typeof report.notice!=='string' || !Number.isInteger(report.missing) || report.missing<0 ||
     report.checks.some(item=>!item || typeof item.label!=='string' || typeof item.detail!=='string' || !['ok','missing','warning'].includes(item.state)) ||
     report.missing!==report.checks.filter(item=>item.state==='missing').length)throw Error('Некорректный отчёт диагностики');
  return report;
}
module.exports={run,flags,wslExecutable,wslPath,publishArtifact,processSettings,compileScene,diagnoseBuild};
