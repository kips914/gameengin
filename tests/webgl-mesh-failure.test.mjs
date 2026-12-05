import assert from 'node:assert/strict';
import {GLMesh} from '../engine/web/renderer/webgl2Renderer.js';
import {ProjectMeshCache} from '../engine/web/renderer/projectMeshCache.js';
import {parseProjectObj} from '../engine/web/editor/objAssets.js';

const src='v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3';
const data=parseProjectObj(src);
assert.ok(data.wireIndices.length>0);
function mockGL() {
  const gl={UNSIGNED_INT:1,UNSIGNED_SHORT:2,ARRAY_BUFFER:3,ELEMENT_ARRAY_BUFFER:4,STATIC_DRAW:5,FLOAT:6,
    VERTEX_ARRAY_BINDING:7,ARRAY_BUFFER_BINDING:8,NO_ERROR:0,OUT_OF_MEMORY:1285,
    vao:{id:'originalVAO'},array:{id:'originalArray'},created:[],deleted:[],fail:null,error:0,lost:false,counts:{vao:0,buffer:0,upload:0},
    isContextLost(){return this.lost;}, getError(){const v=this.error;this.error=0;return v;},
    getParameter(k){return k===this.VERTEX_ARRAY_BINDING?this.vao:k===this.ARRAY_BUFFER_BINDING?this.array:null;},
    createVertexArray(){this.counts.vao++;if(this.fail==='vao-null')return null;const x={id:'vao'+this.counts.vao};this.created.push(x);return x;},
    createBuffer(){let n=++this.counts.buffer;if(this.fail==='buffer'+n+'-null')return null;const x={id:'buffer'+n};this.created.push(x);return x;},
    bindVertexArray(v){this.vao=v;},bindBuffer(target,v){if(target===this.ARRAY_BUFFER)this.array=v;},
    bufferData(){let n=++this.counts.upload;if(this.fail==='upload'+n+'-throw')throw Error('upload exception');if(this.fail==='upload'+n+'-error')this.error=this.OUT_OF_MEMORY;if(this.fail==='upload'+n+'-lost')this.lost=true;},
    enableVertexAttribArray(){},vertexAttribPointer(){},deleteVertexArray(x){this.deleted.push(x);},deleteBuffer(x){this.deleted.push(x);}
  };
  return gl;
}
function checkFailure(failure,expected) {
 const gl=mockGL(),oldVAO=gl.vao,oldArray=gl.array;gl.fail=failure;
 assert.throws(()=>new GLMesh(gl,data,{checkErrors:true}),expected);
 assert.equal(gl.vao,oldVAO,`${failure}: restore VAO`);assert.equal(gl.array,oldArray,`${failure}: restore array binding`);
 assert.deepEqual(new Set(gl.deleted),new Set(gl.created),`${failure}: free all handles allocated by failed constructor`);
 assert.equal(gl.deleted.length,gl.created.length,`${failure}: release once`);
}
for(const [failure,expected] of [['vao-null',/vertex array allocation/],['buffer1-null',/vertex buffer allocation/],
  ['buffer2-null',/index buffer allocation/],['buffer3-null',/wire buffer allocation/],
  ['upload1-throw',/upload exception/],['upload2-throw',/upload exception/],['upload3-throw',/upload exception/],
  ['upload1-error',/WebGL error 1285/],['upload2-error',/WebGL error 1285/],['upload3-error',/WebGL error 1285/],
  ['upload2-lost',/context lost/]]) checkFailure(failure,expected);
{
 const gl=mockGL();gl.error=gl.OUT_OF_MEMORY;
 assert.throws(()=>new GLMesh(gl,data,{checkErrors:true}),/before mesh upload/);
 assert.deepEqual(gl.created,[]);assert.deepEqual(gl.deleted,[]);
}
{
 const gl=mockGL(),beforeVAO=gl.vao,beforeArray=gl.array;
 const mesh=new GLMesh(gl,data,{checkErrors:true});
 assert.equal(gl.vao,beforeVAO);assert.equal(gl.array,beforeArray);assert.equal(gl.created.length,4);assert.equal(gl.deleted.length,0);
 mesh.destroy(gl);assert.deepEqual(new Set(gl.deleted),new Set(gl.created));
}
// Integration: a real GLMesh constructor fails after allocating buffers during
// a cache update. The previous cached mesh remains intact and usable.
{
 const gl=mockGL();const cache=new ProjectMeshCache(d=>new GLMesh(gl,d,{checkErrors:true}),m=>m.destroy(gl));
 const asset={id:'mesh',source:src};cache.sync([asset]);const old=cache.get('mesh');
 const originalHandles=[old.vao,old.vbo,old.ibo,old.wireIbo];
 gl.fail=`upload${gl.counts.upload+1}-error`; // first upload of replacement
 assert.throws(()=>cache.sync([{...asset,source:src+'\n# changed'}]),/WebGL error/);
 assert.equal(cache.get('mesh'),old);assert.ok(originalHandles.every(h=>!gl.deleted.includes(h)));
 assert.ok(gl.created.filter(h=>!originalHandles.includes(h)).every(h=>gl.deleted.includes(h)));
 gl.fail=null;cache.clear();assert.ok(originalHandles.every(h=>gl.deleted.includes(h)));
}
console.log('WebGL mesh allocation/upload failures clean up and preserve previous project cache');
