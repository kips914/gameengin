'use strict';
const fs=require('node:fs/promises');
const {saveSceneFile}=require('./scene-save.cjs');

const KEYS=Object.freeze(['ANDROID_SDK_ROOT','ANDROID_NDK_HOME','JAVA_BIN','KEYTOOL_BIN','AAPT2_BIN','ZIPALIGN_BIN','ANDROID_JAR','ECJ_JAR','D8_JAR','APKSIGNER_JAR','ASTRA_ZIG_BIN']);
const LIMIT=32768;
function normalizeBuildEnv(input) {
  if(!input || typeof input!=='object' || Array.isArray(input))throw Error('Некорректные настройки инструментов');
  const output={};
  for(const [key,value] of Object.entries(input)) {
    if(!KEYS.includes(key) || typeof value!=='string')throw Error('Недопустимая настройка инструментов');
    if(value==='')continue;
    // Values are Linux/WSL absolute paths, not shell fragments. They are always
    // passed as one argument or environment entry; they are never evaluated.
    if(!value.startsWith('/') || value.length>2048 || /[\x00-\x1f\x7f]/.test(value))throw Error(`Для ${key} укажите абсолютный путь Linux без управляющих символов`);
    output[key]=value;
  }
  return output;
}
async function readBuildSettings(filename,io=fs) {
  let handle;
  try {handle=await io.open(filename,'r');} catch(error){if(error.code==='ENOENT')return {};throw error;}
  try {
    const stat=await handle.stat();if(!stat.isFile() || stat.size>LIMIT)throw Error('Файл настроек инструментов повреждён или слишком велик');
    const buffer=Buffer.alloc(LIMIT+1);let size=0;
    while(size<buffer.length){const {bytesRead}=await handle.read(buffer,size,buffer.length-size,null);if(!bytesRead)break;size+=bytesRead;}
    if(size>LIMIT)throw Error('Файл настроек инструментов слишком велик');
    let value;
    try {value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,size)));}
    catch {throw Error('Не удалось прочитать JSON настроек инструментов');}
    if(!value || value.format!=='AstraForgeBuildSettings' || value.version!==1 || Object.keys(value).some(key=>!['format','version','env'].includes(key)))throw Error('Неподдерживаемый формат настроек инструментов');
    return normalizeBuildEnv(value.env);
  } finally {await handle.close();}
}
async function saveBuildSettings(filename,input,io=fs) {
  const env=normalizeBuildEnv(input),text=JSON.stringify({format:'AstraForgeBuildSettings',version:1,env},null,2);
  if(Buffer.byteLength(text,'utf8')>LIMIT)throw Error('Настройки инструментов слишком велики');
  await saveSceneFile(filename,text,io);return env;
}
module.exports={KEYS,LIMIT,normalizeBuildEnv,readBuildSettings,saveBuildSettings};
