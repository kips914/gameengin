import assert from 'node:assert/strict';
import {parseGltf} from '../engine/web/models/gltfLoader.js';

// Three interleaved vertices (position + UV), uint16 triangle indices, and a
// tiny PNG header. Image bytes are passed through, not decoded by the loader.
const bin=Buffer.alloc(24*3+6+2+24);
const vertices=[[0,0,0,0,0],[1,0,0,1,0],[0,1,0,0,1]];
vertices.forEach((v,i)=>v.forEach((x,j)=>bin.writeFloatLE(x,i*24+j*4)));
[0,1,2].forEach((v,i)=>bin.writeUInt16LE(v,72+i*2));
Buffer.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,2,0,0,0,3]).copy(bin,80);
const gltf={asset:{version:'2.0'},buffers:[{byteLength:bin.length,uri:'mesh.bin'}],bufferViews:[{buffer:0,byteOffset:0,byteLength:72,byteStride:24},{buffer:0,byteOffset:72,byteLength:6},{buffer:0,byteOffset:80,byteLength:24}],
 accessors:[{bufferView:0,byteOffset:0,componentType:5126,count:3,type:'VEC3'},{bufferView:0,byteOffset:12,componentType:5126,count:3,type:'VEC2'},{bufferView:1,componentType:5123,count:3,type:'SCALAR'}],
 images:[{bufferView:2,mimeType:'image/png'}],samplers:[{wrapS:33071}],textures:[{source:0,sampler:0}],
 materials:[{pbrMetallicRoughness:{baseColorFactor:[.5,.6,.7,.8],baseColorTexture:{index:0},metallicFactor:.25,roughnessFactor:.75},alphaMode:'BLEND',doubleSided:true}],
 meshes:[{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},indices:2,material:0}]}],nodes:[{name:'root',translation:[1,2,3],children:[1]},{name:'child',mesh:0,rotation:[0,0,0,1]}],scenes:[{nodes:[0]}],scene:0};
const json=JSON.stringify(gltf), resources=new Map([['mesh.bin',bin]]);
function check(result){
 assert.equal(result.triangleCount,1);assert.deepEqual([...result.meshes[0].primitives[0].indices],[0,1,2]);
 assert.deepEqual([...result.meshes[0].primitives[0].positions],[0,0,0,1,0,0,0,1,0]);
 assert.deepEqual([...result.meshes[0].primitives[0].texcoords],[0,0,1,0,0,1]);
 assert.deepEqual(result.nodes[0].children,[1]);assert.equal(result.nodes[1].mesh,0);
 assert.deepEqual(result.materials[0].baseColorFactor,[.5,.6,.7,.8]);assert.equal(result.materials[0].alphaMode,'BLEND');
 assert.equal(result.materials[0].baseColorTexture.index,0);assert.equal(result.images[0].width,2);assert.equal(result.images[0].height,3);
 assert.equal(result.samplers[0].wrapT,10497);assert.equal(result.scene,0);
}
check(parseGltf(json,{resources}));
const embedded=structuredClone(gltf);embedded.buffers[0].uri=`data:application/octet-stream;base64,${bin.toString('base64')}`;check(parseGltf(JSON.stringify(embedded)));
function glb(doc,data){
 const text=Buffer.from(JSON.stringify(doc));const pad=(4-text.length%4)%4;const j=Buffer.concat([text,Buffer.alloc(pad,0x20)]);
 const b=Buffer.concat([data,Buffer.alloc((4-data.length%4)%4)]);const out=Buffer.alloc(12+8+j.length+8+b.length);
 out.writeUInt32LE(0x46546c67,0);out.writeUInt32LE(2,4);out.writeUInt32LE(out.length,8);out.writeUInt32LE(j.length,12);out.writeUInt32LE(0x4e4f534a,16);j.copy(out,20);
 let o=20+j.length;out.writeUInt32LE(b.length,o);out.writeUInt32LE(0x004e4942,o+4);b.copy(out,o+8);return out;
}
const glbDoc=structuredClone(gltf);delete glbDoc.buffers[0].uri;const binary=glb(glbDoc,bin);check(parseGltf(binary));
const mutated=(fn)=>{const d=structuredClone(gltf);fn(d);return JSON.stringify(d);};
assert.throws(()=>parseGltf(json),/missing external resource/);
assert.throws(()=>parseGltf(binary.subarray(0,binary.length-1)),/header/);
assert.throws(()=>parseGltf(mutated(d=>d.accessors[0].byteOffset=999),{resources}),/accessor/);
assert.throws(()=>parseGltf(mutated(d=>d.accessors[0].count=9999),{resources}),/accessor/);
assert.throws(()=>parseGltf(mutated(d=>d.accessors[0].sparse={count:1}),{resources}),/sparse/);
assert.throws(()=>parseGltf(mutated(d=>d.nodes[1].children=[0]),{resources}),/cycle/);
assert.throws(()=>parseGltf(mutated(d=>d.nodes[1].children=[1]),{resources}),/cycle|parents/);
assert.throws(()=>parseGltf(mutated(d=>d.extensionsUsed=['KHR_draco_mesh_compression']),{resources}),/extensions/);
assert.throws(()=>parseGltf(mutated(d=>d.animations=[{}]),{resources}),/animations/);
assert.throws(()=>parseGltf(mutated(d=>d.materials[0].pbrMetallicRoughness.baseColorTexture.texCoord=1),{resources}),/TEXCOORD_0/);
assert.throws(()=>parseGltf(mutated(d=>d.meshes[0].primitives[0].mode=5),{resources}),/TRIANGLES/);
const bad=Buffer.from(bin);bad.writeUInt16LE(3,76);assert.throws(()=>parseGltf(json,{resources:new Map([['mesh.bin',bad]])}),/index out of bounds/);
const huge=Buffer.from(bin);huge.writeUInt32BE(100000,96);assert.throws(()=>parseGltf(json,{resources:new Map([['mesh.bin',huge]])}),/dimensions/);
const external=structuredClone(gltf);external.images=[{uri:'texture.png'}];const result=parseGltf(JSON.stringify(external),{resources:new Map([['mesh.bin',bin],['texture.png',bin.subarray(80,104)]])});assert.equal(result.images[0].mimeType,'image/png');
console.log('glTF/GLB geometry, hierarchy, PBR, image bytes and rejection checks OK');
// Unsigned normalized UVs are converted to floats without changing authored units.
{
 const data=Buffer.alloc(48);[[0,0,0],[1,0,0],[0,1,0]].forEach((v,i)=>v.forEach((x,j)=>data.writeFloatLE(x,i*12+j*4)));
 data.set([0,0,255,0,0,255],36); data.set([0,1,2],42);
 const d=structuredClone(gltf);d.buffers=[{byteLength:data.length,uri:'uv.bin'}];d.bufferViews=[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:6},{buffer:0,byteOffset:42,byteLength:3}];
 d.accessors=[{bufferView:0,componentType:5126,count:3,type:'VEC3'},{bufferView:1,componentType:5121,normalized:true,count:3,type:'VEC2'},{bufferView:2,componentType:5121,count:3,type:'SCALAR'}];
 d.images=[];d.textures=[];d.samplers=[];d.materials=[];delete d.meshes[0].primitives[0].material;
 assert.deepEqual([...parseGltf(JSON.stringify(d),{resources:new Map([['uv.bin',data]])}).meshes[0].primitives[0].texcoords],[0,0,1,0,0,1]);
 d.accessors[1].normalized=false;assert.throws(()=>parseGltf(JSON.stringify(d),{resources:new Map([['uv.bin',data]])}),/uv component/);
}
// JPEG SOF dimensions and all core material texture slots are preserved.
{
 const jpeg=Uint8Array.from([0xff,0xd8,0xff,0xc0,0,11,8,0,3,0,2,1,1,0x11,0,0xff,0xd9]);
 const d=structuredClone(gltf);d.images=[{uri:'texture.jpg'}];d.materials[0].normalTexture={index:0,scale:.75};d.materials[0].occlusionTexture={index:0,strength:.5};d.materials[0].emissiveTexture={index:0};
 d.materials[0].pbrMetallicRoughness.metallicRoughnessTexture={index:0};
 const r=parseGltf(JSON.stringify(d),{resources:new Map([['mesh.bin',bin],['texture.jpg',jpeg]])});
 assert.equal(r.images[0].mimeType,'image/jpeg');assert.equal(r.images[0].width,2);assert.equal(r.images[0].height,3);
 assert.equal(r.materials[0].normalTexture.scale,.75);assert.equal(r.materials[0].occlusionTexture.strength,.5);
 assert.equal(r.materials[0].emissiveTexture.index,0);assert.equal(r.materials[0].metallicRoughnessTexture.index,0);
}
