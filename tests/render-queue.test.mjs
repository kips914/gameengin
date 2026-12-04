import assert from 'node:assert/strict';
import {sortGlassBackToFront} from '../engine/web/renderer/renderQueue.js';
const list=[{id:'near',position:{x:0,y:0,z:1}},{id:'far',position:{x:0,y:0,z:5}},{id:'middle',position:{x:3,y:0,z:0}}];
assert.deepEqual(sortGlassBackToFront(list,{x:0,y:0,z:0}).map(x=>x.id),['far','middle','near']);
console.log('Refractive render queue sorting OK');
