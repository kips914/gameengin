import assert from 'node:assert/strict';
import {sceneScripts} from '../engine/web/editor/scriptIndex.js';
const objects=[{id:'a',name:'Без скрипта',components:[]},{id:'b',name:'Игрок',components:[{type:'Script',source:'secret'}]},{id:'c',name:'Мир',components:[{type:'RigidBody'}]}];
assert.deepEqual(sceneScripts(objects),[{id:'b',name:'Игрок'}]);
assert.equal(JSON.stringify(sceneScripts(objects)).includes('secret'),false);
assert.deepEqual(sceneScripts([]),[]);
console.log('Scene script index OK');
