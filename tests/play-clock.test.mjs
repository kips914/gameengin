import assert from 'node:assert/strict';
import {PlayClock} from '../engine/web/editor/playClock.js';
import {SceneProject,createObject} from '../engine/web/editor/sceneProject.js';
import {applyProjectToEngine} from '../engine/web/editor/sceneRuntime.js';
import {PhysicsWorld} from '../engine/web/physics/physicsWorld.js';
const clock=new PlayClock();assert.equal(clock.consume(.03),.03);assert.throws(()=>clock.step(),/паузу/);
clock.start();assert.throws(()=>clock.start(),/уже/);assert.equal(clock.consume(.016),.016);
clock.pause();assert.equal(clock.consume(.05),0);clock.step();clock.step();assert.equal(clock.consume(.03),1/60);assert.equal(clock.consume(.03),1/60);assert.equal(clock.consume(.03),0);
clock.step();clock.resume();assert.equal(clock.consume(.02),.02);clock.pause();assert.equal(clock.consume(.02),0);
for(let i=0;i<60;i++)clock.step();assert.throws(()=>clock.step(),/много/);clock.stop();assert.equal(clock.pending,0);
assert.throws(()=>new PlayClock(0),/шаг/);assert.throws(()=>clock.consume(NaN),/интервал/);
const project=new SceneProject();project.add(createObject('obj'));project.addComponent('obj',{type:'TransformAnimation',duration:1,loop:false,keys:[
  {time:0,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]},
  {time:1,position:[1,0,0],rotation:[0,0,0],scale:[1,1,1]}
]});
const hero={visible:true},sat={visible:true};const engine={entities:[hero,sat],hero,satellites:[sat],worldMap:{currentMap:0},nextId:1,renderer:{},physics:new PhysicsWorld(),setTrafficLoadLevel(){},updateSun(){}};
const original=project.serialize();applyProjectToEngine(engine,project.data,{simulate:true});
clock.start();engine.projectAnimation.update(clock.consume(.1));clock.pause();
for(let i=0;i<10;i++)engine.projectAnimation.update(clock.consume(.05));
assert.ok(Math.abs(engine.projectAnimation.time-.1)<1e-9);clock.step();engine.projectAnimation.update(clock.consume(.05));
assert.ok(Math.abs(engine.projectAnimation.time-(.1+1/60))<1e-9);assert.equal(project.serialize(),original);
clock.stop();applyProjectToEngine(engine,project.data);assert.equal(engine.projectAnimation,null);assert.equal(project.serialize(),original);
