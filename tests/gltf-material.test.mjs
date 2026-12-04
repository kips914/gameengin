import assert from 'node:assert/strict';
import {importGltfGeometry} from '../engine/web/editor/gltfGeometryImport.js';
import {SceneProject,createObject} from '../engine/web/editor/sceneProject.js';
import {applyProjectToEngine} from '../engine/web/editor/sceneRuntime.js';
import {ProjectTextureCache} from '../engine/web/renderer/projectTextureCache.js';
const data=Buffer.alloc(36);[0,0,0,1,0,0,0,1,0].forEach((v,i)=>data.writeFloatLE(v,i*4));
const png=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,2,0,0,0,3]);
const doc={asset:{version:'2.0'},buffers:[{uri:'mesh.bin',byteLength:36}],bufferViews:[{buffer:0,byteLength:36}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'}],images:[{uri:'image.png'}],textures:[{source:0}],materials:[{pbrMetallicRoughness:{baseColorFactor:[.2,.4,.6,1],metallicFactor:.25,roughnessFactor:.7,baseColorTexture:{index:0}},doubleSided:true}],meshes:[{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},material:0}]}],nodes:[{mesh:0}],scenes:[{nodes:[0]}],scene:0};
// TEXCOORD_0 points at an actual vec2 accessor.
const uv=Buffer.alloc(24);[0,0,1,0,0,1].forEach((v,i)=>uv.writeFloatLE(v,4*i));const all=Buffer.concat([data,uv]);doc.buffers[0].byteLength=all.length;doc.bufferViews.push({buffer:0,byteOffset:36,byteLength:24});doc.accessors.push({bufferView:1,componentType:5126,count:3,type:'VEC2'});
const resources=new Map([['mesh.bin',all],['image.png',png]]);const convert=(d=doc)=>importGltfGeometry(JSON.stringify(d),resources,{keepMaterial:true});
const result=convert();assert.equal(result.triangleCount,1);assert.deepEqual(result.gltfMaterial.baseColor,[.2,.4,.6]);assert.equal(result.gltfMaterial.texture.width,2);assert.equal(result.gltfMaterial.texture.height,3);assert.equal(result.gltfMaterial.texture.minFilter,9987);
for(const mutate of [d=>d.materials[0].alphaMode='BLEND',d=>d.materials[0].normalTexture={index:0},d=>{d.materials.push({});d.meshes[0].primitives.push({...d.meshes[0].primitives[0],material:1});}]) {const d=structuredClone(doc);mutate(d);assert.throws(()=>convert(d),/поддержива/);}
const model=new SceneProject();model.addObjAsset({id:'mesh',name:'model',format:'obj',source:result.source,gltfMaterial:result.gltfMaterial},createObject('a'));
assert.equal(model.data.version,6);const restored=SceneProject.fromJSON(model.serialize());assert.deepEqual(restored.data,model.data);
assert.throws(()=>new SceneProject({...model.data,version:4}),/v5/);
let bad=structuredClone(model.data);bad.assets[0].gltfMaterial.texture.width=999;assert.throws(()=>new SceneProject(bad),/Размер текстуры/);
bad=structuredClone(model.data);bad.assets[0].gltfMaterial.texture.uri='https://example.com/img.png';assert.throws(()=>new SceneProject(bad),/data URI/);
bad=structuredClone(model.data);bad.assets[0].gltfMaterial.roughness=-1;assert.throws(()=>new SceneProject(bad),/материал/);
const hero={visible:true};let synced=false;
const engine={entities:[hero],hero,satellites:[],worldMap:{currentMap:0},nextId:1,renderer:{projectMeshes:{sync(){}},projectTextures:{sync(){synced=true}}},setTrafficLoadLevel(){},updateSun(){}};
applyProjectToEngine(engine,model.data);const entity=engine.entities.find(e=>e.projectId==='a');assert.ok(synced);assert.equal(entity.material.metallic,.25);assert.deepEqual(entity.material.albedo,[.2,.4,.6]);assert.ok(entity.projectDoubleSided);
// Resource lifecycle: late image callbacks never resurrect removed textures, GL state is restored.
const calls=[],images=[],deleted=[];const values=new Map([[1,100],[2,false],[3,false],[4,77],[5,'previous'],[6,4096]]);let seq=0;
const gl={ACTIVE_TEXTURE:1,UNPACK_FLIP_Y_WEBGL:2,UNPACK_PREMULTIPLY_ALPHA_WEBGL:3,UNPACK_COLORSPACE_CONVERSION_WEBGL:4,TEXTURE_BINDING_2D:5,MAX_TEXTURE_SIZE:6,NO_ERROR:0,TEXTURE1:101,TEXTURE_2D:10,NONE:0,RGBA:11,UNSIGNED_BYTE:12,TEXTURE_WRAP_S:13,TEXTURE_WRAP_T:14,TEXTURE_MIN_FILTER:15,TEXTURE_MAG_FILTER:16,
 getParameter(k){return values.get(k)},getError(){return 0},activeTexture(x){calls.push(['active',x]);},isContextLost(){return false},createTexture(){return {id:++seq}},deleteTexture(t){deleted.push(t.id)},bindTexture(...x){calls.push(['bind',...x])},pixelStorei(...x){calls.push(['pixel',...x])},texImage2D(){calls.push(['upload'])},texParameteri(){},generateMipmap(){calls.push(['mipmap'])}};
let changed=0,failed=0;const cache=new ProjectTextureCache(gl,{makeImage:()=>{const i={naturalWidth:2,naturalHeight:3};images.push(i);return i},onChange:()=>changed++,onError:()=>failed++});
const asset=model.data.assets[0];cache.sync([asset]);assert.equal(cache.state('mesh'),'loading');images[0].onload();assert.equal(cache.state('mesh'),'ready');assert.equal(cache.get('mesh').id,1);assert.ok(calls.some(c=>c[0]==='mipmap'));assert.ok(calls.some(c=>c[0]==='bind'&&c[2]==='previous'));assert.equal(changed,1);
cache.sync([asset]);assert.equal(images.length,1);cache.clear();assert.deepEqual(deleted,[1]);
cache.sync([asset]);cache.clear();images[1].onload();assert.equal(seq,1,'late callbacks cannot create GPU resources');
cache.sync([asset]);images[2].onerror();assert.equal(cache.state('mesh'),'error');assert.equal(failed,1);
console.log('glTF single opaque material schema, serialization, runtime and texture lifecycle OK');
// Unsupported GPU limits and upload failures surface as errors, not false readiness.
cache.clear();values.set(6,1);cache.sync([asset]);images[3].onload();assert.equal(cache.state('mesh'),'error');assert.equal(failed,2);assert.equal(cache.get('mesh'),null);
cache.clear();values.set(6,4096);gl.getError=()=>1285;cache.sync([asset]);images[4].onload();assert.equal(cache.state('mesh'),'error');assert.equal(failed,3);assert.deepEqual(deleted,[1,2]);
