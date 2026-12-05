import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const require=createRequire(import.meta.url);
const {resourcePath,within}=require('../desktop-studio/resource-policy.cjs');
const {saveSceneFile}=require('../desktop-studio/scene-save.cjs');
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
} finally {await rm(dir,{recursive:true,force:true});}
console.log('Desktop resource policy and scene save');
