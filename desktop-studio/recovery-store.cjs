'use strict';
const fs=require('node:fs/promises');
const {MAX_SCENE_BYTES,readSceneFile}=require('./scene-files.cjs');
const {saveSceneFile}=require('./scene-save.cjs');

// One fixed, application-owned file. Never stores arbitrary paths or drafts.
// Existing snapshots remain protected until the user chooses to restore them.
class RecoveryStore {
  constructor(filename,io=fs) {this.filename=filename;this.io=io;this.state='new';this.queue=Promise.resolve();}
  serial(fn) {
    const operation=this.queue.then(fn);
    this.queue=operation.catch(()=>{});
    return operation;
  }
  inspect() {return this.serial(async()=>{
    if(this.state!=='new')throw Error('Восстановление уже рассмотрено');
    try {
      const bytes=await readSceneFile(this.filename,this.io);
      this.state='offered';return bytes;
    } catch(error) {
      if(error.code==='ENOENT') {this.state='active';return null;}
      this.state='blocked';throw error;
    }
  });}
  decide(restore) {return this.serial(async()=>{
    if(this.state!=='offered' || typeof restore!=='boolean')throw Error('Некорректное решение о восстановлении');
    this.state=restore?'active':'blocked';
  });}
  write(text) {return this.serial(async()=>{
    if(this.state!=='active')throw Error('Автокопирование отключено до решения о восстановлении');
    if(typeof text!=='string' || Buffer.byteLength(text,'utf8')>MAX_SCENE_BYTES)throw Error('Сцена превышает 16 МиБ');
    await saveSceneFile(this.filename,text,this.io);
  });}
  clear() {return this.serial(async()=>{
    if(this.state!=='active')return;
    try {await this.io.unlink(this.filename);}catch(error){if(error.code!=='ENOENT')throw error;}
  });}
}
module.exports={RecoveryStore};
