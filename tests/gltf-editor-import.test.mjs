import assert from 'node:assert/strict';
import {importGltfGeometry} from '../engine/web/editor/gltfGeometryImport.js';
import {parseProjectObj} from '../engine/web/editor/objAssets.js';
import {SceneProject,createObject} from '../engine/web/editor/sceneProject.js';
const bytes=Buffer.alloc(3*3*4+3*3*4+3*2*4+3);
[0,0,0,1,0,0,0,1,0, 0,0,1,0,0,1,0,0,1, 0,0,1,0,0,1].forEach((x,i)=>bytes.writeFloatLE(x,i*4));
bytes.set([0,1,2],96);
const doc={asset:{version:'2.0'},buffers:[{uri:'mesh.bin',byteLength:bytes.length}],bufferViews:[
 {buffer:0,byteOffset:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:36},{buffer:0,byteOffset:72,byteLength:24},{buffer:0,byteOffset:96,byteLength:3}],
 accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'},{bufferView:1,componentType:5126,count:3,type:'VEC3'},
 {bufferView:2,componentType:5126,count:3,type:'VEC2'},{bufferView:3,componentType:5121,count:3,type:'SCALAR'}],
 meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1,TEXCOORD_0:2},indices:3}]}],
 nodes:[{translation:[2,3,4],children:[1,2]},{mesh:0,scale:[-2,1,1]},{mesh:0,translation:[0,0,1]}],scenes:[{nodes:[0]}],scene:0};
const resources=new Map([['mesh.bin',bytes]]);
const result=importGltfGeometry(JSON.stringify(doc),resources);
assert.equal(result.triangleCount,2);
assert.match(result.source,/v 2 3 4\nv 0 3 4\nv 2 4 4/);
assert.match(result.source,/f 1\/1\/1 3\/3\/3 2\/2\/2/);
assert.match(result.source,/f 4\/4\/4 5\/5\/5 6\/6\/6/);
const mesh=parseProjectObj(result.source);assert.equal(mesh.triangleCount,2);assert.equal(mesh.vertexCount,6);
const project=new SceneProject();project.addObjAsset({id:'asset',name:'glTF',format:'obj',source:result.source},createObject('object','model'));
const loaded=SceneProject.fromJSON(project.serialize());assert.equal(loaded.data.assets[0].source,result.source);
project.undo();assert.equal(project.data.assets.length,0);project.redo();assert.equal(project.data.assets.length,1);
const missing=structuredClone(doc);delete missing.scene;missing.scenes.push({nodes:[0]});assert.throws(()=>importGltfGeometry(JSON.stringify(missing),resources),/сцен несколько/);
const singular=structuredClone(doc);singular.nodes[1].scale=[0,1,1];assert.throws(()=>importGltfGeometry(JSON.stringify(singular),resources),/вырожденная/);
const mixed=structuredClone(doc);delete mixed.meshes[0].primitives[0].attributes.NORMAL;
mixed.meshes.push({primitives:[{attributes:{POSITION:0,NORMAL:1},indices:3}]});mixed.nodes[2].mesh=1;
const m=importGltfGeometry(JSON.stringify(mixed),resources);assert.match(m.source,/f 4\/\/1 5\/\/2 6\/\/3/);
assert.throws(()=>importGltfGeometry(JSON.stringify(doc)),/missing external resource/);
console.log('glTF geometry import: hierarchy, mirrored winding, normals, mixed attributes and project roundtrip OK');
// A rotated normal transformed by a nonuniform scale uses inverse transpose.
{
 const data=Buffer.from(bytes);for(let i=0;i<3;i++){data.writeFloatLE(Math.SQRT1_2,36+i*12);data.writeFloatLE(Math.SQRT1_2,40+i*12);data.writeFloatLE(0,44+i*12);}
 const d=structuredClone(doc);d.nodes=[{mesh:0,scale:[2,1,1]}];d.scenes=[{nodes:[0]}];
 const converted=importGltfGeometry(JSON.stringify(d),new Map([['mesh.bin',data]]));
 const n=converted.source.split('\n').find(line=>line.startsWith('vn ')).split(' ').slice(1).map(Number);
 assert.ok(Math.abs(n[0]-1/Math.sqrt(5))<1e-6 && Math.abs(n[1]-2/Math.sqrt(5))<1e-6);
}
