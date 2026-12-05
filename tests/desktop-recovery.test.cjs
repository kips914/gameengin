'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {RecoveryStore}=require('../desktop-studio/recovery-store.cjs');
const {MAX_SCENE_BYTES}=require('../desktop-studio/scene-files.cjs');
(async()=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'astra-recovery-test-'));
  const file=path.join(dir,'scene-recovery.json');
  try {
    let store=new RecoveryStore(file);
    assert.equal(await store.inspect(),null);assert.equal(store.state,'active');
    await store.write('first');assert.equal(await fs.readFile(file,'utf8'),'first');
    const failure=new RecoveryStore(file,{...fs,rename:async()=>{throw Error('disk failure');}});
    assert.equal(Buffer.from(await failure.inspect()).toString(),'first');await failure.decide(true);
    await assert.rejects(failure.write('second'),/disk failure/);
    assert.equal(await fs.readFile(file,'utf8'),'first');
    assert.deepEqual(await fs.readdir(dir),['scene-recovery.json']);
    store=new RecoveryStore(file);assert.equal(Buffer.from(await store.inspect()).toString(),'first');
    await assert.rejects(store.write('too early'),/отключено/);await store.decide(false);
    await assert.rejects(store.write('blocked'),/отключено/);await store.clear();
    assert.equal(await fs.readFile(file,'utf8'),'first');
    store=new RecoveryStore(file);await store.inspect();await store.decide(true);
    await assert.rejects(store.write('x'.repeat(MAX_SCENE_BYTES+1)),/16 МиБ/);
    const writing=store.write('newest'),clearing=store.clear();await Promise.all([writing,clearing]);
    await assert.rejects(fs.readFile(file),error=>error.code==='ENOENT');
    await fs.writeFile(file,'invalid recovery bytes');
    store=new RecoveryStore(file);await store.inspect();await store.decide(false);
    assert.equal(await fs.readFile(file,'utf8'),'invalid recovery bytes');
  } finally {await fs.rm(dir,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
