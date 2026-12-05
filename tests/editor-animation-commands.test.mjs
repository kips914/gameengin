// Regression scenarios prepared for the visual animation and draft workflow.
import assert from 'node:assert/strict';
import {SceneProject,createObject} from '../engine/web/editor/sceneProject.js';
import {EditorDrafts} from '../engine/web/editor/editorDrafts.js';
import {setAnimationDuration,setAnimationLoop,setAnimationKeyValue,setAnimationKeyTime,insertAnimationKey,removeAnimationKey} from '../engine/web/editor/animationCommands.js';

const animation={type:'TransformAnimation',duration:2,loop:true,keys:[
  {time:0,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]},
  {time:2,position:[2,0,0],rotation:[0,360,0],scale:[2,1,1]}
]};
const scene=new SceneProject();scene.add(createObject('cube','Куб'));scene.addComponent('cube',animation);
const original=scene.serialize();
let result=insertAnimationKey(animation,0);
assert.equal(animation.keys.length,2);assert.equal(result.keys.length,3);
assert.deepEqual(result.keys[1],{time:1,position:[1,0,0],rotation:[0,180,0],scale:[1.5,1,1]});
result=setAnimationKeyTime(result,1,0.5);result=setAnimationKeyValue(result,1,'position',1,3);
result=setAnimationDuration(result,4);assert.deepEqual(result.keys.map(k=>k.time),[0,1,4]);
result=setAnimationLoop(result,false);scene.updateComponent('cube','TransformAnimation',result);
assert.equal(scene.getObject('cube').components[0].keys[1].position[1],3);
scene.undo();assert.equal(scene.serialize(),original);scene.redo();
result=removeAnimationKey(result,1);assert.equal(result.keys.length,2);
assert.throws(()=>removeAnimationKey(result,0),/обязательны/);
assert.throws(()=>setAnimationKeyTime(animation,0,1),/длительностью/);
assert.throws(()=>setAnimationDuration(animation,NaN),/Длительность/);
assert.throws(()=>setAnimationKeyValue(animation,0,'scale',0,NaN),/Некорректное/);
const unchanged=scene.serialize();
assert.throws(()=>scene.updateComponent('cube','TransformAnimation',setAnimationKeyValue(animation,0,'scale',0,-1)),/масштаб/);
assert.equal(scene.serialize(),unchanged);
const many={...animation,keys:Array.from({length:64},(_,i)=>({...animation.keys[0],time:i}))};
assert.throws(()=>insertAnimationKey(many,0),/64/);
const d=new EditorDrafts();d.update('cube','Script','original','edit');const version=d.revision;
d.update('cube','Script','original','edit');assert.equal(d.revision,version);
assert.equal(d.size,1);assert.equal(d.conflict('cube','Script','original'),false);
assert.equal(d.conflict('cube','Script','updated'),true);
d.update('cube','Script','updated','more text');assert.equal(d.get('cube','Script').base,'original');
d.update('cube','Script','updated','original');assert.equal(d.conflict('cube','Script','updated'),true);
d.update('other','Script','a','b');d.discard('cube','Script');assert.equal(d.size,1);
d.update('other','Script','a','a');assert.equal(d.size,0);
d.update('cube','TransformAnimation','{}','{');assert.equal(d.size,1);d.clear();assert.equal(d.size,0);
