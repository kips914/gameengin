import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectProjectImport} from '../engine/web/editor/projectImport.js';
import {MAX_PROJECT_BYTES,newProject,createObject} from '../engine/web/editor/sceneProject.js';

const legacyText=readFileSync('examples/legacy_v1_scene.json','utf8');
const original=JSON.parse(legacyText), before=JSON.stringify(original);
const migrated=inspectProjectImport(legacyText);
assert.equal(migrated.requiresReview,true);
assert.equal(migrated.report.sourceVersion,1);assert.equal(migrated.report.targetVersion,6);
assert.equal(migrated.report.discardedCount,0);assert.equal(migrated.report.changedCount,0);
assert.ok(migrated.report.addedPaths.includes('/assets'));
assert.ok(migrated.report.addedPaths.includes('/objects/0/components'));
assert.equal(migrated.project.getObject('child').parentId,'root');
assert.equal(migrated.project.getObject('child').visible,false);
assert.deepEqual(migrated.project.getObject('root').position,[1,2,3]);
assert.equal(JSON.stringify(original),before);

for(let version=1;version<=6;version++) {
 const scene=JSON.parse(legacyText);scene.version=version;
 const result=inspectProjectImport(JSON.stringify(scene));
 assert.equal(result.project.data.version,6);
 assert.equal(result.requiresReview,version!==6);
 assert.equal(result.report.discardedCount,0);
}
// Real checked-in scenes exercise assets, animation, physics and scripts.
for(const file of ['examples/editor_animation_scene.json','examples/native_mesh_scene.json','examples/native_model_physics_scene.json','examples/native_script_follow_scene.json']) {
 const data=JSON.parse(readFileSync(file,'utf8')),result=inspectProjectImport(JSON.stringify(data));
 assert.equal(result.report.discardedCount,0,file);assert.equal(result.report.changedCount,0,file);
 assert.equal(result.report.sourceVersion,data.version,file);
 for(const o of data.objects) {
  const restored=result.project.getObject(o.id);
  assert.equal(restored.name,o.name,file);assert.deepEqual(restored.components,o.components,file);
  assert.deepEqual(restored.position,o.position,file);assert.equal(restored.parentId,o.parentId??null,file);
 }
 assert.deepEqual(result.project.data.assets,data.assets??[],file);
}
const project=newProject();project.objects=[createObject('a')];
assert.equal(inspectProjectImport(JSON.stringify(project)).requiresReview,false);
project.objects[0].extra={secret:'do-not-put-values-in-report'};
project.environment['a/b~c']=true;project['__proto__']=null;
const warning=inspectProjectImport(JSON.stringify(project));
assert.equal(warning.requiresReview,true);assert.equal(warning.report.discardedCount,2);
assert.ok(warning.report.discardedPaths.includes('/objects/0/extra'));
assert.ok(warning.report.discardedPaths.includes('/environment/a~1b~0c'));
assert.ok(!JSON.stringify(warning.report).includes('do-not-put-values-in-report'));
const many=newProject();for(let i=0;i<200;i++)many['future'+i]=i;
const capped=inspectProjectImport(JSON.stringify(many)).report;
assert.equal(capped.discardedCount,200);assert.equal(capped.discardedPaths.length,128);
const raw=JSON.parse('{"format":"AstraForgeScene","version":6,"name":"test","environment":{"map":0,"sunAzimuth":42,"sunElevation":52},"objects":[],"__proto__":{"polluted":true}}');
assert.ok(inspectProjectImport(JSON.stringify(raw)).report.discardedPaths.includes('/__proto__'));
assert.equal({}.polluted,undefined);
assert.throws(()=>inspectProjectImport('{broken'));
assert.throws(()=>inspectProjectImport(JSON.stringify({...newProject(),version:7})),/версия/);
assert.throws(()=>inspectProjectImport(JSON.stringify({...newProject(),objects:[{...createObject('a'),parentId:'missing'}]})),/Родитель/);
assert.throws(()=>inspectProjectImport(' '.repeat(MAX_PROJECT_BYTES+1)),/16 МиБ/);
assert.throws(()=>inspectProjectImport(null),/текст/);
console.log('Project import: migration, validation, preservation, loss report and limits OK');
