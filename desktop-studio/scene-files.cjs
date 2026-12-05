'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const {saveSceneFile}=require('./scene-save.cjs');

const MAX_SCENE_BYTES=16*1024*1024;
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');

async function readSceneFile(filename,io=fs) {
  const handle=await io.open(filename,'r');
  try {
    const stat=await handle.stat();
    if(!stat.isFile())throw Error('Выберите обычный файл проекта');
    if(stat.size>MAX_SCENE_BYTES)throw Error('Файл превышает 16 МиБ');
    const buffer=Buffer.allocUnsafe(MAX_SCENE_BYTES+1);let length=0;
    while(length<buffer.length) {
      const {bytesRead}=await handle.read(buffer,length,buffer.length-length,null);
      if(!bytesRead)break;
      length+=bytesRead;
    }
    if(length>MAX_SCENE_BYTES)throw Error('Файл превышает 16 МиБ');
    // Transfer only initialized bytes to the isolated renderer, not the
    // oversized backing buffer used to detect a growing file.
    const bytes=new Uint8Array(length);bytes.set(buffer.subarray(0,length));return bytes;
  } finally {await handle.close();}
}
async function resolvedIfExists(name,io) {
  const absolute=path.resolve(name);
  try {return await io.realpath(absolute);} catch(error) {if(error.code!=='ENOENT')throw error;}
  // Resolve existing ancestors even if the final destination does not yet
  // exist. A symlinked directory can otherwise disguise an internal path.
  // Refuse dangling links: download APIs may follow them later.
  try {
    if((await io.lstat(absolute)).isSymbolicLink())throw Error('Нельзя использовать неразрешённую символьную ссылку');
  } catch(error) {if(error.code!=='ENOENT')throw error;}
  const parent=path.dirname(absolute);
  if(parent===absolute)return absolute;
  return path.join(await resolvedIfExists(parent,io),path.basename(absolute));
}
async function sameFile(a,b,io=fs) {
  const [ra,rb]=await Promise.all([resolvedIfExists(a,io),resolvedIfExists(b,io)]);
  const normalize=value=>process.platform==='win32'?path.normalize(value).toLowerCase():path.normalize(value);
  if(normalize(ra)===normalize(rb))return true;
  try {
    const [sa,sb]=await Promise.all([io.stat(a,{bigint:true}),io.stat(b,{bigint:true})]);
    return sa.ino!==0n && sb.ino!==0n && sa.dev===sb.dev && sa.ino===sb.ino;
  } catch(error) {if(error.code==='ENOENT')return false;throw error;}
}

// A scene or download must never alias the private recovery file: successful
// scene saves clear that file and autosave is allowed to replace it later.
async function assertNotRecoveryFile(filename,recoveryFile,io=fs) {
  if(await sameFile(filename,recoveryFile,io))throw Error('Нельзя использовать внутренний файл резервной копии как файл проекта или экспорта');
}
async function assertNotSigningFile(filename,signingFile,io=fs) {
  if(await sameFile(filename,signingFile,io))throw Error('Нельзя перезаписать ключ подписи');
}
async function assertNotBuildSettingsFile(filename,settingsFile,io=fs) {
  if(await sameFile(filename,settingsFile,io))throw Error('Нельзя перезаписать внутренние настройки инструментов');
}

// Tokens carry no filesystem path to the renderer. Eviction fails closed.
class SceneFiles {
  constructor(io=fs) {this.io=io;this.entries=new Map();}
  remember(filename,bytes,keepToken=null) {
    const token=crypto.randomBytes(24).toString('hex');
    this.entries.set(token,{filename:path.resolve(filename),hash:digest(bytes)});
    while(this.entries.size>16) {
      const oldest=[...this.entries.keys()].find(key=>key!==keepToken && key!==token);
      if(!oldest)break;
      this.entries.delete(oldest);
    }
    return token;
  }
  entry(token) {
    if(typeof token!=='string' || !this.entries.has(token))throw Error('Путь к сцене недоступен; используйте «Сохранить как»');
    return this.entries.get(token);
  }
  async verifyUnchanged(entry) {
    let current;
    try {current=await readSceneFile(entry.filename,this.io);}
    catch {throw Error('Исходный файл недоступен или изменён; используйте «Сохранить как»');}
    if(digest(current)!==entry.hash)throw Error('Файл изменён вне студии; используйте «Сохранить как»');
  }
  async save(selectedPath,text,token,protectSource) {
    const entry=token===null?null:this.entry(token);
    if(selectedPath===null && !entry)throw Error('Выберите файл для сохранения');
    const output=selectedPath===null?entry.filename:await resolvedIfExists(selectedPath,this.io);
    if(entry && await sameFile(entry.filename,output,this.io)) {
      if(protectSource)throw Error('Исходный проект защищён после миграции; выберите другой файл');
      await this.verifyUnchanged(entry);
    }
    await saveSceneFile(output,text,this.io);
    return this.remember(output,Buffer.from(text,'utf8'),token);
  }
}
module.exports={MAX_SCENE_BYTES,readSceneFile,sameFile,assertNotRecoveryFile,assertNotSigningFile,assertNotBuildSettingsFile,SceneFiles};
