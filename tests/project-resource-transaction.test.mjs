import assert from 'node:assert/strict';
import {SceneProject,createObject} from '../engine/web/editor/sceneProject.js';
import {importGltfGeometry} from '../engine/web/editor/gltfGeometryImport.js';
import {applyProjectToEngine} from '../engine/web/editor/sceneRuntime.js';
import {ProjectMeshCache} from '../engine/web/renderer/projectMeshCache.js';
import {ProjectTextureCache} from '../engine/web/renderer/projectTextureCache.js';

// A valid small textured model: image decoding is simulated, not device-tested.
const geometry=Buffer.alloc(60);
[0,0,0,1,0,0,0,1,0,0,0,1,0,0,1].forEach((v,i)=>geometry.writeFloatLE(v,4*i));
const png=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,2,0,0,0,3]);
const doc={asset:{version:'2.0'},buffers:[{uri:'mesh.bin',byteLength:60}],bufferViews:[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:24}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'},{bufferView:1,componentType:5126,count:3,type:'VEC2'}],images:[{uri:'image.png'}],textures:[{source:0}],materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0}}}],meshes:[{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},material:0}]}],nodes:[{mesh:0}],scenes:[{nodes:[0]}],scene:0};
const converted=importGltfGeometry(JSON.stringify(doc),new Map([['mesh.bin',geometry],['image.png',png]]),{keepMaterial:true});
const project=new SceneProject();project.addObjAsset({id:'mesh',name:'model',format:'obj',source:converted.source,gltfMaterial:converted.gltfMaterial},createObject('old'));
const incoming=structuredClone(project.data);incoming.assets[0].source+='\n# changed';incoming.assets[0].gltfMaterial.texture.wrapS=33071;incoming.objects[0].name='new';

let nextMesh=0,meshFailure=false,imageFailure=false;const destroyed=[],images=[];
const meshes=new ProjectMeshCache(()=>{if(meshFailure)throw Error('mesh fail');return {id:++nextMesh}},mesh=>destroyed.push(mesh.id));
const textures=new ProjectTextureCache({deleteTexture(){}},{makeImage:()=>{if(imageFailure)throw Error('image fail');const i={};images.push(i);return i;}});
const hero={visible:true},sat={visible:true};
const e={entities:[hero,sat],hero,satellites:[sat],worldMap:{currentMap:0},nextId:10,renderer:{projectMeshes:meshes,projectTextures:textures,hasHistory:true},setTrafficLoadLevel(){},updateSun(){},loadMap(){throw Error('map fail')}};
applyProjectToEngine(e,project.data);
const oldEntity=e.entities.find(x=>x.projectId==='old'),oldMesh=meshes.get('mesh'),oldTexture=textures.entries.get('mesh'),oldId=e.nextId;
assert.equal(images.length,1);assert.equal(textures.state('mesh'),'loading');
imageFailure=true;
assert.throws(()=>applyProjectToEngine(e,incoming),/image fail/);
assert.equal(meshes.get('mesh'),oldMesh);assert.equal(textures.entries.get('mesh'),oldTexture);
assert.deepEqual(destroyed,[2]);assert.equal(e.entities.find(x=>x.projectId==='old'),oldEntity);assert.equal(e.nextId,oldId);
imageFailure=false;meshFailure=true;
assert.throws(()=>applyProjectToEngine(e,incoming),/mesh fail/);
assert.equal(meshes.get('mesh'),oldMesh);assert.equal(textures.entries.get('mesh'),oldTexture);assert.equal(images.length,1);assert.equal(e.nextId,oldId);
meshFailure=false;
const mapChange=structuredClone(incoming);mapChange.environment.map=1;
assert.throws(()=>applyProjectToEngine(e,mapChange),/map fail/);
assert.equal(meshes.get('mesh'),oldMesh);assert.equal(textures.entries.get('mesh'),oldTexture);
assert.deepEqual(destroyed,[2,3]);assert.equal(images.length,2);
images[1].onload();images[1].onerror();assert.equal(textures.entries.get('mesh'),oldTexture,'late callback from aborted update ignored');
assert.equal(e.entities.find(x=>x.projectId==='old'),oldEntity);assert.equal(e.nextId,oldId);
applyProjectToEngine(e,incoming);
assert.notEqual(meshes.get('mesh'),oldMesh);assert.deepEqual(destroyed,[2,3,1]);
assert.notEqual(textures.entries.get('mesh'),oldTexture);assert.equal(oldTexture.disposed,true);
assert.equal(e.entities.find(x=>x.projectId==='old').name,'new');assert.equal(e.nextId,oldId+1);

// Stale prepared transactions cannot overwrite a newer sync; rollback frees only
// their own newly created resources and never the committed entries.
const stale=meshes.prepare([{...incoming.assets[0],source:incoming.assets[0].source+'\n# stale'}]);
const committed=meshes.get('mesh');meshes.sync(incoming.assets);
assert.throws(()=>stale.commit(),/Устаревшее/);stale.rollback();stale.rollback();
assert.equal(meshes.get('mesh'),committed);assert.equal(destroyed.at(-1),5);
const oldEntry=textures.entries.get('mesh');
const staleTexture=textures.prepare([{...incoming.assets[0],gltfMaterial:{...incoming.assets[0].gltfMaterial,texture:{...incoming.assets[0].gltfMaterial.texture,wrapS:10497}}}]);
textures.sync(incoming.assets);assert.throws(()=>staleTexture.commit(),/Устаревшее/);staleTexture.rollback();
assert.equal(textures.entries.get('mesh'),oldEntry);assert.equal(oldEntry.disposed,false);
images.at(-1).onload();
console.log('Staged mesh/texture preparation preserves prior resources on synchronous failures');
