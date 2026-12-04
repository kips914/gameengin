/**
 * Bounded glTF 2.0 / GLB reader for static triangle scenes. Returns typed
 * geometry, hierarchy, PBR descriptions and compressed image bytes; it does
 * not decode textures, render, animate, or fetch URLs. External resources are
 * supplied explicitly in a Map keyed by the exact glTF URI.
 */
const MAX_BYTES=16*1024*1024, MAX_JSON=4*1024*1024, MAX_VERTICES=300000, MAX_INDICES=900000;
const fail=m=>{throw new Error(`glTF: ${m}`);};
const int=(n,min,max,label)=>{if(!Number.isSafeInteger(n)||n<min||n>max) fail(`invalid ${label}`);return n;};
const number=(n,min,max,label)=>{if(typeof n!=='number'||!Number.isFinite(n)||n<min||n>max)fail(`invalid ${label}`);return n;};
const list=(v,max,label)=>{if(v===undefined)return [];if(!Array.isArray(v)||v.length>max)fail(`invalid ${label}`);return v;};
const array=(v,n,def,min,max,label)=>{if(v===undefined)return def.slice();if(!Array.isArray(v)||v.length!==n)fail(`invalid ${label}`);return v.map(x=>number(x,min,max,label));};
const obj=(v,label)=>{if(!v||typeof v!=='object'||Array.isArray(v))fail(`invalid ${label}`);return v;};
const noExt=(v,label)=>{if(v?.extensions && Object.keys(obj(v.extensions,'extensions')).length)fail(`unsupported ${label} extension`);};
const bytes=v=>{
  if(v instanceof ArrayBuffer)return new Uint8Array(v);
  if(ArrayBuffer.isView(v))return new Uint8Array(v.buffer,v.byteOffset,v.byteLength);
  fail('expected binary data');
};
const utf8=new TextDecoder('utf-8',{fatal:true});
function unpack(input) {
  if(typeof input==='string') {if(input.length>MAX_JSON)fail('JSON too large');return {json:input,bin:null};}
  const b=bytes(input);if(b.length>MAX_BYTES)fail('file too large');
  if(b.length<12)fail('truncated GLB');
  const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
  if(d.getUint32(0,true)!==0x46546c67 || d.getUint32(4,true)!==2 || d.getUint32(8,true)!==b.length)fail('invalid GLB header');
  let off=12,json=null,bin=null,index=0;
  while(off<b.length) {
    if(off+8>b.length)fail('truncated GLB chunk');
    const len=d.getUint32(off,true),type=d.getUint32(off+4,true);off+=8;
    if(len%4 || len>b.length-off)fail('invalid GLB chunk length');
    const chunk=b.subarray(off,off+len);off+=len;
    if(index===0 && type===0x4e4f534a) {if(len>MAX_JSON)fail('JSON too large');json=utf8.decode(chunk).trimEnd();}
    else if(index===1 && type===0x004e4942)bin=chunk;
    else fail('unsupported or misplaced GLB chunk');
    index++;
  }
  if(json===null)fail('missing GLB JSON');
  return {json,bin};
}
function resolveUri(uri,resources) {
  if(typeof uri!=='string'||uri.length>MAX_BYTES*2)fail('invalid resource URI');
  if(uri.startsWith('data:')) {
    const match=/^data:([^;,]*);base64,([A-Za-z0-9+/]*={0,2})$/.exec(uri);
    if(!match||match[2].length%4!==0||match[2].length>Math.ceil(MAX_BYTES/3)*4)fail('invalid data URI');
    let raw;try{raw=atob(match[2]);}catch{fail('invalid base64');}
    const out=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);
    return {data:out,mime:match[1]};
  }
  // No networking, path interpretation, or implicit access to local files.
  if(!(resources instanceof Map)||!resources.has(uri))fail(`missing external resource: ${uri}`);
  const data=bytes(resources.get(uri));if(data.length>MAX_BYTES)fail('resource too large');
  return {data,mime:''};
}
function imageSize(data,mime) {
  if(mime==='image/png') {
    const sig=[137,80,78,71,13,10,26,10];
    if(data.length<24 || !sig.every((v,i)=>data[i]===v) || String.fromCharCode(...data.subarray(12,16))!=='IHDR') fail('invalid PNG header');
    const view=new DataView(data.buffer,data.byteOffset,data.byteLength);
    return [view.getUint32(16),view.getUint32(20)];
  }
  if(mime==='image/jpeg') {
    if(data.length<4 || data[0]!==255 || data[1]!==216)fail('invalid JPEG header');
    let p=2;
    while(p<data.length) {
      if(data[p++]!==255)fail('invalid JPEG marker');
      while(p<data.length&&data[p]===255)p++;
      if(p>=data.length)break;
      const marker=data[p++];
      if(marker===0xd9 || marker===0xda)break;
      if(marker===0x01 || (marker>=0xd0&&marker<=0xd7))continue;
      if(p+2>data.length)break;
      const len=(data[p]<<8)|data[p+1];if(len<2||p+len>data.length)fail('invalid JPEG segment');
      if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)) {
        if(len<7)fail('invalid JPEG frame');return [(data[p+5]<<8)|data[p+6],(data[p+3]<<8)|data[p+4]];
      }
      p+=len;
    }
    fail('missing JPEG dimensions');
  }
  fail('only PNG and JPEG images are supported');
}
// Validates the bounded image header; browser decoding is a separate async step.
export function validateGltfImage(data,mime) {
  data=bytes(data);
  const [width,height]=imageSize(data,mime);
  if(!width||!height||width>8192||height>8192||width*height>16777216)fail('image dimensions exceed limit');
  return {width,height};
}
const components={5120:[1,'getInt8'],5121:[1,'getUint8'],5122:[2,'getInt16'],5123:[2,'getUint16'],5125:[4,'getUint32'],5126:[4,'getFloat32']};

export function parseGltf(input,{resources=new Map()}={}) {
  const packed=unpack(input);let doc;try{doc=JSON.parse(packed.json);}catch{fail('invalid JSON');}
  obj(doc,'document');obj(doc.asset,'asset');
  if(doc.asset.version!=='2.0' || (doc.asset.minVersion!==undefined && doc.asset.minVersion!=='2.0'))fail('only glTF 2.0 is supported');
  if(list(doc.extensionsUsed,64,'extensionsUsed').length || list(doc.extensionsRequired,64,'extensionsRequired').length || doc.extensions)fail('extensions are not supported');
  if(list(doc.animations,256,'animations').length || list(doc.skins,256,'skins').length)fail('animations and skins are not supported');
  const rawBuffers=list(doc.buffers,8,'buffers'), views=list(doc.bufferViews,256,'bufferViews'), accessors=list(doc.accessors,256,'accessors');
  let totalBytes=0;
  const buffers=rawBuffers.map((v,i)=>{
    obj(v,'buffer');noExt(v,'buffer');const size=int(v.byteLength,1,MAX_BYTES,'buffer length');let data;
    if(v.uri===undefined) {if(i!==0||!packed.bin)fail('missing GLB buffer');data=packed.bin;if(data.length-size>3)fail('invalid GLB BIN padding');}
    else data=resolveUri(v.uri,resources).data;
    if(data.length<size)fail('truncated buffer');totalBytes+=size;if(totalBytes>MAX_BYTES)fail('buffer budget exceeded');return data.subarray(0,size);
  });
  const checkedViews=views.map(v=>{
    obj(v,'bufferView');noExt(v,'bufferView');const buffer=buffers[int(v.buffer,0,buffers.length-1,'buffer index')];
    const offset=int(v.byteOffset??0,0,buffer.length,'view offset'),length=int(v.byteLength,1,buffer.length,'view length');
    if(offset+length>buffer.length)fail('bufferView out of bounds');
    const stride=v.byteStride===undefined?null:int(v.byteStride,4,252,'byteStride');if(stride!==null && stride%4)fail('invalid byteStride');
    return {buffer,offset,length,stride};
  });
  let totalElements=0;const accessorCache=new Map();
  function readAccessor(index,type,kind) {
    int(index,0,accessors.length-1,'accessor index');const key=`${index}/${type}/${kind}`;if(accessorCache.has(key))return accessorCache.get(key);
    const a=obj(accessors[index],'accessor');noExt(a,'accessor');if(a.sparse!==undefined||a.bufferView===undefined)fail('sparse or unbacked accessor is not supported');
    if(a.type!==type)fail(`expected ${type} accessor`);
    const n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[type],spec=components[a.componentType];if(!spec)fail('unsupported accessor component type');
    const normalized=a.normalized??false;if(typeof normalized!=='boolean')fail('invalid normalized flag');
    if(kind==='index' && (![5121,5123,5125].includes(a.componentType)||normalized))fail('invalid index accessor');
    if(['position','normal','tangent'].includes(kind) && (a.componentType!==5126||normalized))fail(`invalid ${kind} component type`);
    if(['uv','color'].includes(kind) && !(a.componentType===5126&&!normalized || [5121,5123].includes(a.componentType)&&normalized))fail(`invalid ${kind} component type`);
    const view=checkedViews[int(a.bufferView,0,checkedViews.length-1,'bufferView index')],size=spec[0]*n;
    const offset=int(a.byteOffset??0,0,view.length,'accessor offset'),count=int(a.count,1,kind==='index'?MAX_INDICES:MAX_VERTICES,'accessor count');
    const stride=view.stride??size;
    if((view.offset+offset)%spec[0]||stride<size||stride%spec[0]||offset+(count-1)*stride+size>view.length)fail('accessor out of bounds or misaligned');
    if(kind==='index' && view.stride!==null)fail('strided indices are not supported');
    totalElements+=count*n;if(totalElements>MAX_INDICES*4)fail('accessor budget exceeded');
    const dv=new DataView(view.buffer.buffer,view.buffer.byteOffset+view.offset+offset,view.length-offset);
    const out=kind==='index'?new Uint32Array(count):new Float32Array(count*n);
    for(let i=0;i<count;i++)for(let j=0;j<n;j++) {
      let value=dv[spec[1]](i*stride+j*spec[0],true);
      if(normalized) {
        if(a.componentType===5121)value/=255; else if(a.componentType===5123)value/=65535;
        else fail('unsupported normalized type');
      }
      if(!Number.isFinite(value))fail('non-finite accessor');out[i*n+j]=value;
    }
    const result={values:out,count};accessorCache.set(key,result);return result;
  }
  const rawImages=list(doc.images,16,'images');let imageBytes=0;
  const images=rawImages.map(image=>{
    obj(image,'image');noExt(image,'image');let data,mime=image.mimeType;
    if(image.uri!==undefined) {if(image.bufferView!==undefined)fail('image has multiple sources');const r=resolveUri(image.uri,resources);data=r.data;mime=mime||r.mime;}
    else {const v=checkedViews[int(image.bufferView,0,checkedViews.length-1,'image bufferView')];if(v.stride!==null)fail('strided image bufferView');data=v.buffer.subarray(v.offset,v.offset+v.length);}
    imageBytes+=data.length;if(imageBytes>MAX_BYTES)fail('image budget exceeded');
    if(!mime) {
      if(data.length>=8 && data[0]===137 && data[1]===80) mime='image/png';
      else if(data.length>=2 && data[0]===255 && data[1]===216) mime='image/jpeg';
    }
    const {width,height}=validateGltfImage(data,mime);
    return {name:image.name??'',mimeType:mime,width,height,data:new Uint8Array(data)};
  });
  const samplers=list(doc.samplers,64,'samplers').map(s=>{
    obj(s,'sampler');noExt(s,'sampler');const valid=(x,opts,label)=>{if(!opts.includes(x))fail(`invalid ${label}`);return x;};
    return {magFilter:s.magFilter===undefined?null:valid(s.magFilter,[9728,9729],'magFilter'),minFilter:s.minFilter===undefined?null:valid(s.minFilter,[9728,9729,9984,9985,9986,9987],'minFilter'),wrapS:valid(s.wrapS??10497,[33071,33648,10497],'wrapS'),wrapT:valid(s.wrapT??10497,[33071,33648,10497],'wrapT')};
  });
  const textures=list(doc.textures,64,'textures').map(t=>{
    obj(t,'texture');noExt(t,'texture');return {source:int(t.source,0,images.length-1,'texture source'),sampler:t.sampler===undefined?null:int(t.sampler,0,samplers.length-1,'sampler index')};
  });
  function textureInfo(t,label) {
    if(t===undefined)return null;obj(t,label);noExt(t,label);
    if((t.texCoord??0)!==0)fail('only TEXCOORD_0 is supported');
    return {index:int(t.index,0,textures.length-1,'texture index'),texCoord:0};
  }
  const materials=list(doc.materials,128,'materials').map(m=>{
    obj(m,'material');noExt(m,'material');const p=m.pbrMetallicRoughness===undefined?{}:obj(m.pbrMetallicRoughness,'PBR material');noExt(p,'PBR');
    const alphaMode=m.alphaMode??'OPAQUE';if(!['OPAQUE','MASK','BLEND'].includes(alphaMode)||typeof (m.doubleSided??false)!=='boolean')fail('invalid material mode');
    const normalTexture=textureInfo(m.normalTexture,'normal texture'),occlusionTexture=textureInfo(m.occlusionTexture,'occlusion texture');
    if(normalTexture)normalTexture.scale=number(m.normalTexture.scale??1,-1e6,1e6,'normal scale');
    if(occlusionTexture)occlusionTexture.strength=number(m.occlusionTexture.strength??1,0,1,'occlusion strength');
    return {name:m.name??'',baseColorFactor:array(p.baseColorFactor,4,[1,1,1,1],0,1,'base color'),metallicFactor:number(p.metallicFactor??1,0,1,'metallic'),roughnessFactor:number(p.roughnessFactor??1,0,1,'roughness'),
      baseColorTexture:textureInfo(p.baseColorTexture,'base color texture'),metallicRoughnessTexture:textureInfo(p.metallicRoughnessTexture,'metallic roughness texture'),normalTexture,occlusionTexture,emissiveTexture:textureInfo(m.emissiveTexture,'emissive texture'),
      emissiveFactor:array(m.emissiveFactor,3,[0,0,0],0,1,'emissive'),alphaMode,alphaCutoff:number(m.alphaCutoff??0.5,0,1,'alpha cutoff'),doubleSided:m.doubleSided??false};
  });
  let triangles=0,primitiveCount=0;
  const meshes=list(doc.meshes,256,'meshes').map(mesh=>{
    obj(mesh,'mesh');noExt(mesh,'mesh');if(mesh.weights!==undefined)fail('morph weights are not supported');
    const primitives=list(mesh.primitives,256,'primitives');if(!primitives.length)fail('empty mesh');
    return {name:mesh.name??'',primitives:primitives.map(primitive=>{
      obj(primitive,'primitive');noExt(primitive,'primitive');if((primitive.mode??4)!==4||primitive.targets!==undefined)fail('only non-morphed TRIANGLES are supported');
      if(++primitiveCount>256)fail('too many primitives');const attrs=obj(primitive.attributes,'attributes');
      for(const a of Object.keys(attrs))if(!['POSITION','NORMAL','TANGENT','TEXCOORD_0','COLOR_0'].includes(a))fail(`unsupported attribute ${a}`);
      const pos=readAccessor(attrs.POSITION,'VEC3','position');
      const get=(field,type,kind)=>{if(attrs[field]===undefined)return null;const v=readAccessor(attrs[field],type,kind);if(v.count!==pos.count)fail('attribute count mismatch');return v.values;};
      const normals=get('NORMAL','VEC3','normal'),tangents=get('TANGENT','VEC4','tangent'),uv=get('TEXCOORD_0','VEC2','uv');
      let colors=null;if(attrs.COLOR_0!==undefined){const a=obj(accessors[int(attrs.COLOR_0,0,accessors.length-1,'color accessor')],'color accessor');if(!['VEC3','VEC4'].includes(a.type))fail('invalid color accessor');colors=get('COLOR_0',a.type,'color');}
      const indices=primitive.indices===undefined?Uint32Array.from({length:pos.count},(_,i)=>i):readAccessor(primitive.indices,'SCALAR','index').values;
      if(indices.length%3)fail('triangle indices are not a multiple of three');for(const i of indices)if(i>=pos.count)fail('index out of bounds');
      triangles+=indices.length/3;if(triangles>MAX_INDICES/3)fail('triangle budget exceeded');
      const material=primitive.material===undefined?null:int(primitive.material,0,materials.length-1,'material index');
      if(material!==null && Object.keys(materials[material]).some(k=>k.endsWith('Texture')&&materials[material][k]) && !uv)fail('textured primitive is missing TEXCOORD_0');
      return {positions:pos.values,normals,tangents,texcoords:uv,colors,indices,material};
    })};
  });
  const rawNodes=list(doc.nodes,512,'nodes'),parents=new Int32Array(rawNodes.length).fill(-1);
  const nodes=rawNodes.map((node,i)=>{
    obj(node,'node');noExt(node,'node');if(node.skin!==undefined||node.weights!==undefined||node.camera!==undefined)fail('skin, weights or camera nodes are not supported');
    if(node.matrix!==undefined && (node.translation!==undefined||node.rotation!==undefined||node.scale!==undefined))fail('node has matrix and TRS');
    const children=list(node.children,512,'children').map(child=>{int(child,0,rawNodes.length-1,'child');if(parents[child]!==-1)fail('node has multiple parents');parents[child]=i;return child;});
    const rotation=array(node.rotation,4,[0,0,0,1],-1,1,'rotation');if(node.rotation!==undefined && Math.abs(Math.hypot(...rotation)-1)>0.002)fail('rotation quaternion must be unit length');
    const matrix=node.matrix===undefined?null:array(node.matrix,16,[], -1e9,1e9,'matrix');
    if(matrix && (matrix[3]!==0||matrix[7]!==0||matrix[11]!==0||matrix[15]!==1))fail('node matrix must be affine');
    return {name:node.name??'',mesh:node.mesh===undefined?null:int(node.mesh,0,meshes.length-1,'mesh index'),children,matrix,translation:array(node.translation,3,[0,0,0],-1e9,1e9,'translation'),rotation,scale:array(node.scale,3,[1,1,1],-1e9,1e9,'scale')};
  });
  const state=new Uint8Array(nodes.length);function visit(i){if(state[i]===1)fail('cycle in node hierarchy');if(state[i]===2)return;state[i]=1;for(const c of nodes[i].children)visit(c);state[i]=2;}for(let i=0;i<nodes.length;i++)visit(i);
  const scenes=list(doc.scenes,64,'scenes').map(scene=>{obj(scene,'scene');noExt(scene,'scene');const roots=list(scene.nodes,512,'scene nodes');const seen=new Set();for(const r of roots){int(r,0,nodes.length-1,'scene node');if(parents[r]!==-1||seen.has(r))fail('invalid scene root');seen.add(r);}return {name:scene.name??'',nodes:roots.slice()};});
  const scene=doc.scene===undefined?null:int(doc.scene,0,scenes.length-1,'default scene');
  if(packed.bin && !rawBuffers.some((b,i)=>i===0&&b.uri===undefined))fail('unused GLB BIN chunk');
  return {meshes,nodes,scenes,scene,materials,textures,samplers,images,triangleCount:triangles};
}
