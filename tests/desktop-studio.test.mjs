import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const require=createRequire(import.meta.url);
const {resourcePath,within}=require('../desktop-studio/resource-policy.cjs');
const {saveSceneFile}=require('../desktop-studio/scene-save.cjs');
const {readSceneFile,sameFile,assertNotRecoveryFile,SceneFiles,MAX_SCENE_BYTES}=require('../desktop-studio/scene-files.cjs');
const manifest=require('../desktop-studio/package.json');
const lock=require('../desktop-studio/package-lock.json');
assert.equal(manifest.scripts.postinstall,'install-electron');
assert.equal(lock.packages[''].devDependencies.electron,manifest.devDependencies.electron);
for(const file of ['recovery-store.cjs','build-runner.cjs','build-settings.cjs','scene-files.cjs'])assert.ok(manifest.build.files.includes(file));
for(const resource of ['studio-data/engine/web','studio-data/engine/native','studio-data/engine/android','studio-data/engine/third_party/quickjs','studio-data/tools','studio-data/pc-benchmark','studio-data/android-test-app'])assert.ok(manifest.build.extraResources.some(item=>item.to===resource),resource);
assert.ok(manifest.build.extraResources.find(item=>item.to==='studio-data/tools').filter.includes('!**/node_modules/**'),'optional compiler packages must not be copied into the Studio bundle');
assert.equal(resourcePath('astraforge://studio/'),'visual-editor/index.html');
assert.equal(resourcePath('astraforge://studio/visual-editor/editor.js'),'visual-editor/editor.js');
assert.equal(resourcePath('astraforge://studio/engine/web/index.js'),'engine/web/index.js');
for(const url of ['https://studio/engine/web/index.js','astraforge://other/visual-editor/editor.js',
  'astraforge://studio/.git/config','astraforge://studio/tools/build_scene.py',
  'astraforge://studio/engine/web/%2e%2e%2f%2e%2e%2fREADME.md',
  'astraforge://studio/engine/web/%5csecret.js','astraforge://studio/engine/web/%00.js',
  'astraforge://studio/engine/web/a.exe']) assert.equal(resourcePath(url),null,url);
assert.equal(within('/repo/web','/repo/web/editor.js'),true);
assert.equal(within('/repo/web','/repo/web-extra/editor.js'),false);
assert.equal(within('/repo/web','/repo/web'),false);
const dir=await mkdtemp(path.join(os.tmpdir(),'af-desktop-save-'));
try {
 const output=path.join(dir,'scene.json');await writeFile(output,'old scene');
 const failing={...fs,rename:async()=>{throw new Error('rename failed');}};
 await assert.rejects(saveSceneFile(output,'new scene',failing),/rename failed/);
 assert.equal(await readFile(output,'utf8'),'old scene');assert.deepEqual(await readdir(dir),['scene.json']);
 await saveSceneFile(output,'new scene');assert.equal(await readFile(output,'utf8'),'new scene');
 assert.deepEqual(await readdir(dir),['scene.json']);
 const files=new SceneFiles();const bytes=await readSceneFile(output);const token=files.remember(output,bytes);
 const entry=files.entry(token);assert.equal(entry.filename,output);await files.verifyUnchanged(entry);
 await writeFile(output,'changed externally');
 await assert.rejects(files.verifyUnchanged(entry),/изменён вне студии/);
 await assert.rejects(files.save(null,'not written',token,false),/изменён вне студии/);
 assert.equal(await readFile(output,'utf8'),'changed externally');
 assert.equal(await sameFile(output,output),true);
 const alias=path.join(dir,'alias.json');
 await fs.link(output,alias);assert.equal(await sameFile(output,alias),true);
 await assert.rejects(files.save(alias,'not written',token,true),/защищён после миграции/);
 const other=path.join(dir,'other.json');await writeFile(other,'other');assert.equal(await sameFile(output,other),false);
 await assertNotRecoveryFile(other,output);
 await assert.rejects(assertNotRecoveryFile(output,output),/резервной копии/);
 await assert.rejects(assertNotRecoveryFile(alias,output),/резервной копии/);
 const sym=path.join(dir,'recovery-link.json');await fs.symlink(output,sym);
 await assert.rejects(assertNotRecoveryFile(sym,output),/резервной копии/);
 await assert.rejects(assertNotRecoveryFile(path.join(dir,'future.json'),path.join(dir,'future.json')),/резервной копии/);
 const parentAlias=path.join(dir,'parent-alias');await fs.symlink(dir,parentAlias,'dir');
 await assert.rejects(assertNotRecoveryFile(path.join(parentAlias,'future.json'),path.join(dir,'future.json')),/резервной копии/);
 const dangling=path.join(dir,'dangling');await fs.symlink(path.join(dir,'future.json'),dangling);
 await assert.rejects(assertNotRecoveryFile(dangling,path.join(dir,'future.json')),/неразрешённую символьную ссылку/);
 const newToken=await files.save(other,'migrated scene',token,true);
 assert.equal(await readFile(output,'utf8'),'changed externally');
 assert.equal(await readFile(other,'utf8'),'migrated scene');
 await files.save(null,'edited scene',newToken,false);
 assert.equal(await readFile(other,'utf8'),'edited scene');
 const large=path.join(dir,'large.json');
 const handle=await fs.open(large,'w');try {await handle.truncate(MAX_SCENE_BYTES+1);} finally {await handle.close();}
 await assert.rejects(readSceneFile(large),/16 МиБ/);
 for(let i=0;i<17;i++)files.remember(output,Buffer.from('test'));
 assert.throws(()=>files.entry(token),/Сохранить как/);
} finally {await rm(dir,{recursive:true,force:true});}
console.log('Desktop resource policy and scene save');
