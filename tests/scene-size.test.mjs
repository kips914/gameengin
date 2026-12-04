import assert from 'node:assert/strict';
import {SceneProject, newProject, createObject, MAX_PROJECT_BYTES} from '../engine/web/editor/sceneProject.js';

const objects=Array.from({length:256},(_,i)=>({
  ...createObject('obj'+i),
  components:[{type:'TransformAnimation',duration:1,loop:!!(i%2),
    keys:Array.from({length:64},(_,j)=>{
      const value=(i*64+j)/31.12345;
      return {time:j/63,position:[value%999,(-value%100),value/7],
        rotation:[value,-value*2,value*3],scale:[.01+value%30,1,2]};
    })}]
}));
const project=new SceneProject({...newProject(),objects});
const saved=project.serialize();
assert.ok(Buffer.byteLength(saved)>4*1024*1024,'fixture must exceed the old file limit');
assert.ok(Buffer.byteLength(saved)<MAX_PROJECT_BYTES,'maximum scene should fit the project file limit');
const reopened=SceneProject.fromJSON(saved);
assert.equal(reopened.data.objects.length,256);
assert.equal(reopened.data.objects[255].components[0].keys.length,64);
console.log(`Maximum animation scene saved and reopened (${Buffer.byteLength(saved)} bytes)`);
