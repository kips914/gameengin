import assert from 'node:assert/strict';
import {parseObjModel,parseJsonModel} from '../engine/web/models/modelLoader.js';
const obj=`v 0 0 0\nv 1 0 0\nv 0 1 0\nvn 1 0 0\nf -3//1 -2//1 -1//1 # triangle\nv 0 0 1\nf -3//1 -2//1 -1//1`;
const mesh=parseObjModel(obj);assert.equal(mesh.triangleCount,2);assert.equal(mesh.vertexCount,4);
assert.deepEqual(Array.from(mesh.vertices.slice(3,6)),[1,0,0],'zero normal components preserved');
assert.throws(()=>parseObjModel('v 0 0 0\nf 1 2 3'),/вне диапазона/);
assert.throws(()=>parseObjModel('v 0 NaN 0\nf 1 1 1'),/число/);
assert.throws(()=>parseJsonModel(JSON.stringify({positions:[0,0,0,1,0,0,0,1,0],indices:[0,1,999]})),/повреждённая/);
const plain=parseObjModel('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3');assert.equal(plain.triangleCount,1);assert.ok(Number.isFinite(plain.vertices[5]));
console.log('OBJ indices / normals / validation OK');

assert.throws(()=>parseObjModel('v 1e308 0 0\nv -1e308 0 0\nv 0 1 0\nf 1 2 3'),/диапазон/);
assert.throws(()=>parseObjModel('v 0 0 0\nv 1 0 0\nv 0 1 0\nvt 1e100 0\nf 1/1 2/1 3/1'),/float32/);
{
 const poly='v 0 0 0\nv 2 0 0\nv 2 2 0\nv 1 1 0\nv 0 2 0\nf 1 2 3 4 5';
 const concave=parseObjModel(poly);assert.equal(concave.triangleCount,3);
 let area=0;for(let i=0;i<concave.indices.length;i+=3){
  const a=concave.indices[i]*8,b=concave.indices[i+1]*8,c=concave.indices[i+2]*8,v=concave.vertices;
  const signed=(v[b]-v[a])*(v[c+1]-v[a+1])-(v[b+1]-v[a+1])*(v[c]-v[a]);
  assert.ok(signed>0,'winding preserved');area+=signed/2;
 }
 assert.ok(Math.abs(area-(3*.68*.68))<1e-5,'triangles cover the concave polygon, not its convex hull');
 const reversed=parseObjModel(poly.replace('f 1 2 3 4 5','f 5 4 3 2 1'));assert.equal(reversed.triangleCount,3);
 assert.throws(()=>parseObjModel('v 0 0 0\nv 1 1 0\nv 0 1 0\nv 1 0 0\nf 1 2 3 4'),/вырожденная/);
}
assert.equal(parseObjModel('v 0 0 0\nv .00000001 0 0\nv .00000001 .00000001 0\nv 0 .00000001 0\nf 1 2 3 4').triangleCount,2);
const {parseFbxModel,getBuiltInSampleModel}=await import('../engine/web/models/modelLoader.js');
const enc=s=>new TextEncoder().encode(s).buffer;
const fbx=(poly,extra='')=>`; FBX 7.4\nVertices: *9 { a: 0,0,0,1,0,0,0,1,0 }\nPolygonVertexIndex: *3 { a: ${poly} }\n${extra}`;
const basic=await parseFbxModel(enc(fbx('0,1,-3','KeyValueFloat: *3 { a: 0,1,0 }')));
assert.equal(basic.triangleCount,1);assert.deepEqual(basic.animations,[],'do not invent FBX animation from unrelated curve values');
await assert.rejects(()=>parseFbxModel(enc(fbx('0,1,-10'))),/вне диапазона/);
await assert.rejects(()=>parseFbxModel(enc(fbx('0,1,2'))),/незавершённая/);
assert.ok((await getBuiltInSampleModel('fbx_mechacore')).triangleCount>0);
{
 const {deflateSync}=await import('node:zlib');
 function binary(encoding=0,version=7400) {
  const wide=version>=7500,h=wide?25:13, parts=[Buffer.concat([Buffer.from('Kaydara FBX Binary  \0\x1a\0','binary'),Buffer.from([version&255,(version>>8)&255,0,0])])];
  let offset=27;
  for(const [name,type,arr] of [['Vertices','d',[0,0,0,1,0,0,0,1,0]],['PolygonVertexIndex','i',[0,1,-3]]]) {
   const raw=Buffer.alloc(arr.length*(type==='d'?8:4));arr.forEach((v,i)=>type==='d'?raw.writeDoubleLE(v,i*8):raw.writeInt32LE(v,i*4));
   const bytes=encoding?deflateSync(raw):raw,prop=Buffer.alloc(13);prop.write(type);prop.writeUInt32LE(arr.length,1);prop.writeUInt32LE(encoding,5);prop.writeUInt32LE(bytes.length,9);
   const label=Buffer.from(name),head=Buffer.alloc(h),end=offset+h+label.length+prop.length+bytes.length;
   if(wide){head.writeBigUInt64LE(BigInt(end),0);head.writeBigUInt64LE(1n,8);head.writeBigUInt64LE(BigInt(prop.length+bytes.length),16);head[24]=label.length;}
   else{head.writeUInt32LE(end,0);head.writeUInt32LE(1,4);head.writeUInt32LE(prop.length+bytes.length,8);head[12]=label.length;}
   parts.push(head,label,prop,bytes);offset=end;
  }
  parts.push(Buffer.alloc(h));const buf=Buffer.concat(parts);return buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength);
 }
 for(const version of [7400,7500])for(const encoding of [0,1]) assert.equal((await parseFbxModel(binary(encoding,version))).triangleCount,1,'binary FBX arrays');
 const malformed=binary();new DataView(malformed).setUint32(27,28,true);
 await assert.rejects(()=>parseFbxModel(malformed),/границы/);
 const truncated=enc('Kaydara FBX Binary');await assert.rejects(()=>parseFbxModel(truncated),/заголовок/);
}
