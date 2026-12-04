import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {newProject, createObject} from '../engine/web/editor/sceneProject.js';
import {resolveWorldTransforms} from '../engine/web/editor/sceneRuntime.js';

const parent={...createObject('parent'),position:[3,-2,4],rotation:[28,42,-77],scale:[2,0.5,3],visible:false};
const child={...createObject('child'),parentId:'parent',position:[1,3,-2],rotation:[-34,81,12],scale:[0.5,3,1]};
const grandchild={...createObject('grandchild'),parentId:'child',position:[-7,2,1],rotation:[29,-11,19],scale:[2,1,0.8]};
const project={...newProject(),objects:[grandchild,child,parent]};
const code=`import json,sys\nsys.path.insert(0,'tools')\nimport build_scene\np=json.load(sys.stdin)\nbuild_scene.validate(p)\nprint(json.dumps(build_scene.flatten_scene(p)))`;
const proc=spawnSync('python3',['-c',code],{input:JSON.stringify(project),encoding:'utf8'});
assert.equal(proc.status,0,proc.stderr);
const native=JSON.parse(proc.stdout), web=resolveWorldTransforms(project);
for (let i=0;i<project.objects.length;i++) {
  const expected=web.get(project.objects[i].id);
  assert.equal(native[i][1],expected.visible);
  native[i][0].forEach((v,j)=>assert.ok(Math.abs(v-expected.matrix.m[j]) < 2e-5, `${i}:${j} ${v} != ${expected.matrix.m[j]}`));
}
console.log('Native baked hierarchy matches Web world matrices and visibility');
