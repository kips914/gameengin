import assert from 'node:assert/strict';
import {createFrameLoop} from '../visual-editor/frameLoop.js';
const listeners=new Set(),doc={hidden:false,addEventListener:(n,f)=>listeners.add(f),removeEventListener:(n,f)=>listeners.delete(f)};
let id=0;const queue=new Map(),dts=[],errors=[];
const request=f=>{queue.set(++id,f);return id;}, cancel=i=>queue.delete(i);
function frame(t) {const [i,f]=queue.entries().next().value;queue.delete(i);f(t);}
const loop=createFrameLoop(doc,request,cancel,dt=>dts.push(dt),e=>errors.push(e));
loop.start();loop.start();assert.equal(queue.size,1);frame(1000);frame(1016);assert.deepEqual(dts,[0,.016]);
doc.hidden=true;for(const f of listeners)f();assert.equal(queue.size,0);
doc.hidden=false;for(const f of listeners)f();assert.equal(queue.size,1);frame(100000);assert.equal(dts.at(-1),0,'no large catch-up after backgrounding');
frame(100500);assert.equal(dts.at(-1),.05,'large frame delta is bounded');
loop.stop();assert.equal(queue.size,0);assert.equal(listeners.size,0);assert.deepEqual(errors,[]);
console.log('Background pause / frame scheduling OK');
