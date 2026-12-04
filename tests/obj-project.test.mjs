import assert from 'node:assert/strict';
import {SceneProject,createObject,newProject} from '../engine/web/editor/sceneProject.js';
import {ProjectMeshCache} from '../engine/web/renderer/projectMeshCache.js';
import {applyProjectToEngine} from '../engine/web/editor/sceneRuntime.js';
import {CUSTOM_MODEL_MESH_TYPE} from '../engine/web/renderer/webgl2Renderer.js';

const src='v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3';
const asset={id:'mesh',name:'triangle',format:'obj',source:src};
const p=new SceneProject();p.addObjAsset(asset,createObject('one'));
assert.equal(p.data.version,6);assert.equal(p.getObject('one').assetId,'mesh');
const loaded=SceneProject.fromJSON(p.serialize());assert.deepEqual(loaded.data,p.data);
loaded.duplicate('one','two');assert.equal(loaded.data.assets.length,1);
loaded.remove('one');assert.equal(loaded.data.assets.length,1,'shared asset stays');
loaded.remove('two');assert.equal(loaded.data.assets.length,0,'unused asset released');
loaded.undo();assert.equal(loaded.data.assets.length,1);loaded.undo();assert.equal(loaded.listObjects().length,2);
loaded.addComponent('one',{type:'RigidBody',mode:'dynamic',mass:1,restitution:.2,friction:.5});
assert.equal(loaded.getObject('one').components[0].type,'RigidBody');
assert.throws(()=>p.addObjAsset({...asset,id:'broken',source:'not obj'},createObject('bad')),/повреждённая/);
assert.equal(p.listObjects().length,1,'failed imports are transactional');
assert.throws(()=>new SceneProject({...p.data,assets:[]}),/не найден/);
assert.throws(()=>new SceneProject({...p.data,version:2}),/v3/);
for (const version of [1,2]) {
 const old={...newProject(),version,objects:[createObject('legacy')]};
 assert.equal(new SceneProject(old).data.version,6);
}
let created=0;const destroyed=[];
const cache=new ProjectMeshCache(data=>({id:++created,triangles:data.triangleCount}),mesh=>destroyed.push(mesh.id));
cache.sync([asset]);const first=cache.get('mesh');assert.equal(first.triangles,1);
cache.sync([asset]);assert.equal(created,1,'unchanged asset is reused');
const changed={...asset,source:src+'\n# edited'};cache.sync([changed]);assert.deepEqual(destroyed,[first.id]);
const current=cache.get('mesh');
assert.throws(()=>cache.sync([changed,{...asset,id:'bad',source:'bad'}]),/повреждённая/);
assert.equal(cache.get('mesh'),current,'failed update preserves old resources');
let shouldFail=false;const cleaned=[];
const atomic=new ProjectMeshCache(data=>{if(shouldFail && data.triangleCount===2)throw Error('GPU');return {n:data.triangleCount};},m=>cleaned.push(m.n));
atomic.sync([asset]);const previous=atomic.get('mesh');shouldFail=true;
assert.throws(()=>atomic.sync([{...asset,id:'new'}, {...asset,id:'fail',source:src+'\nf 1 3 2'}]),/GPU/);
assert.equal(atomic.get('mesh'),previous);assert.deepEqual(cleaned,[1], 'newly created resources cleaned after failure');
const hero={visible:true},sat={visible:true};
const e={entities:[hero,sat],hero,satellites:[sat],worldMap:{currentMap:0},nextId:1,renderer:{hasHistory:true,projectMeshes:cache},setTrafficLoadLevel(){},updateSun(){}};
applyProjectToEngine(e,p.data);const entity=e.entities.find(e=>e.projectId==='one');
assert.equal(entity.meshType,CUSTOM_MODEL_MESH_TYPE);assert.equal(entity.projectAssetId,'mesh');assert.ok(cache.get('mesh'));
applyProjectToEngine(e,newProject());assert.equal(cache.get('mesh'),null);
assert.ok(destroyed.length>=2,'removed GPU resources destroyed');
console.log('OBJ assets: schema, roundtrip, shared ownership, runtime and GPU cache OK');
// Exercise actual renderer mesh selection and GL resource ownership without a GPU.
const {GLMesh,WebGL2Renderer}=await import('../engine/web/renderer/webgl2Renderer.js');
const calls=[];let next=0;const gl=new Proxy({UNSIGNED_INT:1,UNSIGNED_SHORT:2,TRIANGLES:3,LINES:4,ARRAY_BUFFER:5,ELEMENT_ARRAY_BUFFER:6,STATIC_DRAW:7,FLOAT:8,
 createBuffer:()=>({id:++next}), createVertexArray:()=>({id:++next})},
 {get(target,key){return key in target?target[key]:(...args)=>{calls.push([key,...args]);};}});
const realCache=new ProjectMeshCache(data=>new GLMesh(gl,data),m=>m.destroy(gl));realCache.sync([asset]);
const fakeRenderer={projectMeshes:realCache,customHeroMesh:{hero:true},meshBank:{0:[{cube:true}]}};
const resolved=WebGL2Renderer.prototype._resolveEntityMesh.call(fakeRenderer,{projectAssetId:'mesh',meshType:7},0);
assert.equal(resolved,realCache.get('mesh'));resolved.draw(gl);assert.ok(calls.some(c=>c[0]==='drawElements'));
realCache.clear();assert.equal(calls.filter(c=>c[0]==='deleteBuffer').length,3);assert.equal(calls.filter(c=>c[0]==='deleteVertexArray').length,1);
const withLibrary=new SceneProject({...newProject(),assets:[asset],objects:[createObject('plain')]});
withLibrary.remove('plain');assert.equal(withLibrary.data.assets.length,1,'removing unrelated objects must not remove library assets');
withLibrary.pruneAssets();assert.equal(withLibrary.data.assets.length,0);
assert.throws(()=>new SceneProject({...newProject(),assets:Array.from({length:9},(_,i)=>({...asset,id:`asset${i}`}))}),/Максимум/);
assert.throws(()=>new SceneProject({...newProject(),assets:[{...asset,source:'#'.repeat(512*1024+1)}]}),/512/);
const e2={...e,entities:[hero,sat],renderer:{projectMeshes:cache,hasHistory:true}};
assert.throws(()=>applyProjectToEngine(e2,{...p.data,assets:[]}),/не найден/);
assert.equal(e2.entities.length,2,'invalid model references do not alter existing scene');
