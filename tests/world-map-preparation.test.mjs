import assert from 'node:assert/strict';
import {WorldMapManager, MAP_TYPES} from '../engine/web/world/worldMapManager.js';
import {PhysicsWorld} from '../engine/web/physics/physicsWorld.js';
import {applyProjectToEngine} from '../engine/web/editor/sceneRuntime.js';
import {newProject,createObject} from '../engine/web/editor/sceneProject.js';

const manager=new WorldMapManager(),physics=new PhysicsWorld(),gl={};
const satellites=[{visible:true},{visible:true}],floor={material:{name:'original'}};
const engine={physics,gl,satellites,floor,sunElevationDeg:52,sunUpdates:0,updateSun(){this.sunUpdates++;}};
const expected=[
  [MAP_TYPES.STUDIO,5.5,52], [MAP_TYPES.VILLAGE,18,46],
  [MAP_TYPES.CITY,22,40], [MAP_TYPES.PARKOUR,16,55], [MAP_TYPES.CYBER,22,14]
];
for(const [map,bounds,elevation] of expected) {
  const before={map:manager.currentMap,batches:manager.mapBatches,proxies:manager.mapProxies,
    colliders:physics.staticColliders,bounds:physics.arenaBounds,material:floor.material,sun:engine.sunElevationDeg};
  const staged=manager.prepareMap(map,physics.floorY);
  assert.equal(manager.currentMap,before.map);assert.equal(manager.mapBatches,before.batches);
  assert.equal(manager.mapProxies,before.proxies);assert.equal(physics.staticColliders,before.colliders);
  assert.equal(physics.arenaBounds,before.bounds);assert.equal(floor.material,before.material);assert.equal(engine.sunElevationDeg,before.sun);
  assert.equal(staged.currentMap,map);assert.equal(staged.arenaBounds,bounds);assert.equal(staged.sunElevationDeg,elevation);
  assert.ok(staged.mapBatches.length>0);
  manager.buildMap(map,engine);
  assert.equal(manager.currentMap,map);assert.equal(physics.arenaBounds,bounds);assert.equal(engine.sunElevationDeg,elevation);
  assert.equal(satellites[0].visible,map===MAP_TYPES.STUDIO);
  assert.equal(physics.staticColliders.length,staged.staticColliders.length);
  assert.equal(manager.mapBatches.length,staged.mapBatches.length);
}

let released=0;manager.mapBatches[0].gpuMesh={destroy(context){assert.equal(context,gl);released++;}};
const old={map:manager.currentMap,batches:manager.mapBatches,proxies:manager.mapProxies,
  colliders:physics.staticColliders,bounds:physics.arenaBounds,material:floor.material,
  sun:engine.sunElevationDeg,sunUpdates:engine.sunUpdates,visible:satellites.map(x=>x.visible)};
// Fail after a partial batch is generated. The staged arrays must not alias the
// live arrays, and previously uploaded GPU meshes must not be destroyed.
manager._addBatch=function(builder,material) {
  WorldMapManager.prototype._addBatch.call(this,builder,material);
  throw Error('injected map preparation failure');
};
assert.throws(()=>manager.buildMap(MAP_TYPES.VILLAGE,engine),/injected map preparation failure/);
assert.equal(manager.currentMap,old.map);assert.equal(manager.mapBatches,old.batches);assert.equal(manager.mapProxies,old.proxies);
assert.equal(physics.staticColliders,old.colliders);assert.equal(physics.arenaBounds,old.bounds);assert.equal(floor.material,old.material);
assert.equal(engine.sunElevationDeg,old.sun);assert.equal(engine.sunUpdates,old.sunUpdates);
assert.deepEqual(satellites.map(x=>x.visible),old.visible);assert.equal(released,0);
delete manager._addBatch;
engine.sunDir={x:1,y:2,z:3};
const oldUpdateSun=engine.updateSun;
engine.updateSun=function(){this.sunDir.x=999;throw Error('sun update failed');};
assert.throws(()=>manager.buildMap(MAP_TYPES.VILLAGE,engine),/sun update failed/);
assert.equal(manager.currentMap,old.map);assert.equal(manager.mapBatches,old.batches);assert.equal(manager.mapProxies,old.proxies);
assert.equal(physics.staticColliders,old.colliders);assert.equal(physics.arenaBounds,old.bounds);assert.equal(floor.material,old.material);
assert.equal(engine.sunElevationDeg,old.sun);assert.deepEqual(engine.sunDir,{x:1,y:2,z:3});
assert.deepEqual(satellites.map(x=>x.visible),old.visible);assert.equal(released,0);
engine.updateSun=oldUpdateSun;
manager.buildMap(MAP_TYPES.VILLAGE,engine);assert.equal(manager.currentMap,MAP_TYPES.VILLAGE);assert.equal(released,1);

// An editor project importing a different map leaves existing objects and map
// untouched when generation fails before publication.
const hero={visible:true};
Object.assign(engine,{hero,worldMap:manager,entities:[hero,...satellites],nextId:1,renderer:{hasHistory:true},
  loadMap(map){manager.buildMap(map,this);},setTrafficLoadLevel(){}});
const first=newProject();first.environment.map=MAP_TYPES.VILLAGE;first.objects=[createObject('previous')];
applyProjectToEngine(engine,first);
const previousEntity=engine.entities.find(e=>e.projectId==='previous'),previousMap=manager.mapBatches,previousIds=engine.nextId;
const replacement=newProject();replacement.environment.map=MAP_TYPES.CITY;replacement.objects=[createObject('incoming')];
manager._buildLargeCity=function(fy,world){world.staticColliders.push({});this.mapBatches.push({});throw Error('injected city failure');};
assert.throws(()=>applyProjectToEngine(engine,replacement),/injected city failure/);
assert.equal(manager.currentMap,MAP_TYPES.VILLAGE);assert.equal(manager.mapBatches,previousMap);
assert.equal(engine.entities.find(e=>e.projectId==='previous'),previousEntity);assert.equal(engine.nextId,previousIds);
assert.equal(engine.entities.some(e=>e.projectId==='incoming'),false);
delete manager._buildLargeCity;
console.log('Map preparation keeps the live map intact until CPU geometry succeeds');
