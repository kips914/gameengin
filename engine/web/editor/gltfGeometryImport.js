import { parseGltf } from '../models/gltfLoader.js';
import { Mat4, Quat, Vec3 } from '../core/math3d.js';
import { MAX_ASSET_CHARS, MAX_ASSET_TRIANGLES, parseProjectObj } from './objAssets.js';

/**
 * Convert the selected static glTF scene into the editor's existing OBJ asset.
 * Existing OBJ pipeline normalizes the bounds. Optional limited opaque single
 * glTF material is preserved separately. Node identities/animation are lost. No I/O.
 */
export function importGltfGeometry(input, resources = new Map(), {keepMaterial=false} = {}) {
  const model = parseGltf(input, { resources });
  const sceneIndex = model.scene ?? (model.scenes.length === 1 ? 0 : null);
  if (sceneIndex === null) throw Error('glTF: нет выбранной сцены (или сцен несколько без default scene)');
  const lines=[], verticesLimit=100000, importOffsets={uv:0,normal:0};let chars=0, vertexOffset=0, triangles=0, materialIndex=undefined;
  const append = line => {
    chars+=line.length+1;
    if(chars>MAX_ASSET_CHARS)throw Error('glTF: геометрия после преобразования превышает лимит проекта 512 Ки символов');
    lines.push(line);
  };
  const stack=model.scenes[sceneIndex].nodes.slice().reverse().map(i=>({i,parent:new Mat4()}));
  while(stack.length) {
    const {i,parent}=stack.pop(),node=model.nodes[i];
    const local=new Mat4();
    if(node.matrix) local.m.set(node.matrix);
    else {
      const [x,y,z,w]=node.rotation, length=Math.hypot(x,y,z,w);
      local.setTRS(new Vec3(...node.translation),new Quat(x/length,y/length,z/length,w/length),new Vec3(...node.scale));
    }
    const matrix=Mat4.multiply(parent,local,new Mat4()),m=matrix.m;
    if(!Array.from(m).every(Number.isFinite))throw Error('glTF: трансформация за пределами float32');
    for(let c=node.children.length-1;c>=0;c--)stack.push({i:node.children[c],parent:matrix});
    if(node.mesh===null)continue;
    const determinant=m[0]*(m[5]*m[10]-m[6]*m[9])-m[4]*(m[1]*m[10]-m[2]*m[9])+m[8]*(m[1]*m[6]-m[2]*m[5]);
    const inverse=new Mat4();
    if(!Number.isFinite(determinant)||Math.abs(determinant)<1e-15||!matrix.invert(inverse)||!Array.from(inverse.m).every(Number.isFinite))
      throw Error('glTF: вырожденная или чрезмерная трансформация меша');
    const n=inverse.m;
    for(const primitive of model.meshes[node.mesh].primitives) {
      if(keepMaterial) {
        if(primitive.colors)throw Error('glTF: цвета вершин пока не поддерживаются в режиме материала');
        if(materialIndex===undefined)materialIndex=primitive.material;
        else if(materialIndex!==primitive.material)throw Error('glTF: несколько материалов пока не поддерживаются; используйте импорт только геометрии');
      }
      const count=primitive.positions.length/3;
      triangles+=primitive.indices.length/3;
      if(vertexOffset+count>verticesLimit||triangles>MAX_ASSET_TRIANGLES)throw Error('glTF: превышен лимит геометрии проекта');
      const pos=primitive.positions,normal=primitive.normals,uv=primitive.texcoords;
      for(let v=0;v<count;v++) {
        const x=pos[v*3],y=pos[v*3+1],z=pos[v*3+2];
        const values=[m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]];
        if(!values.every(Number.isFinite))throw Error('glTF: чрезмерные координаты');
        append(`v ${values.join(' ')}`);
      }
      if(uv)for(let v=0;v<count;v++)append(`vt ${uv[v*2]} ${uv[v*2+1]}`);
      if(normal)for(let v=0;v<count;v++) {
        const x=normal[v*3],y=normal[v*3+1],z=normal[v*3+2];
        const values=[n[0]*x+n[1]*y+n[2]*z,n[4]*x+n[5]*y+n[6]*z,n[8]*x+n[9]*y+n[10]*z];
        const length=Math.hypot(...values);
        if(!Number.isFinite(length)||length<1e-12)throw Error('glTF: некорректная нормаль');
        append(`vn ${values.map(x=>x/length).join(' ')}`);
      }
      // OBJ uses independently numbered v/vt/vn streams; each preceding
      // primitive may omit either stream, so track their offsets separately.
      const uvOffset=importOffsets.uv, normalOffset=importOffsets.normal;
      const token=index=>`${vertexOffset+index+1}${uv||normal?'/'+(uv?uvOffset+index+1:''):''}${normal?'/'+(normalOffset+index+1):''}`;
      for(let j=0;j<primitive.indices.length;j+=3) {
        const a=primitive.indices[j],b=primitive.indices[j+1],c=primitive.indices[j+2];
        append(`f ${token(a)} ${token(determinant<0?c:b)} ${token(determinant<0?b:c)}`);
      }
      vertexOffset+=count;if(uv)importOffsets.uv+=count;if(normal)importOffsets.normal+=count;
    }
  }
  if(!triangles)throw Error('glTF: выбранная сцена не содержит треугольников');
  const source=lines.join('\n');parseProjectObj(source);
  let gltfMaterial=null;
  if(keepMaterial) {
    const material=materialIndex===null ? {baseColorFactor:[1,1,1,1],metallicFactor:1,roughnessFactor:1,emissiveFactor:[0,0,0],alphaMode:'OPAQUE',doubleSided:false} : model.materials[materialIndex];
    if(material.alphaMode!=='OPAQUE'||material.metallicRoughnessTexture||material.normalTexture||material.occlusionTexture||material.emissiveTexture)
      throw Error('glTF: прозрачность и дополнительные PBR-текстуры пока не поддерживаются; используйте импорт только геометрии');
    let texture=null;
    if(material.baseColorTexture) {
      const tex=model.textures[material.baseColorTexture.index], image=model.images[tex.source];
      if(image.data.length>1024*1024)throw Error('glTF: текстура превышает 1 МиБ');
      let binary='';for(let i=0;i<image.data.length;i+=8192) binary+=String.fromCharCode(...image.data.subarray(i,i+8192));
      const sampler=tex.sampler===null?null:model.samplers[tex.sampler];
      texture={uri:`data:${image.mimeType};base64,${btoa(binary)}`,width:image.width,height:image.height,
        wrapS:sampler?.wrapS??10497,wrapT:sampler?.wrapT??10497,
        minFilter:sampler?.minFilter??9987,magFilter:sampler?.magFilter??9729};
    }
    gltfMaterial={baseColor:material.baseColorFactor.slice(0,3),metallic:material.metallicFactor,roughness:material.roughnessFactor,
      emissive:material.emissiveFactor.slice(),doubleSided:material.doubleSided,texture};
  }
  return {source, triangleCount:triangles, gltfMaterial};
}
