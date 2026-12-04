import {validateGltfImage} from '../models/gltfLoader.js';
export const MAX_TEXTURE_BYTES=1024*1024, MAX_TEXTURE_CHARS=2*1024*1024;
const imageCache=new Map();
export function validateProjectTexture(texture) {
  if(!texture||typeof texture!=='object'||Array.isArray(texture))throw Error('Некорректная текстура glTF');
  const uri=texture.uri;
  if(typeof uri!=='string'||uri.length>Math.ceil(MAX_TEXTURE_BYTES/3)*4+64)throw Error('Текстура превышает 1 МиБ');
  let info=imageCache.get(uri);
  if(!info) {
    const match=/^data:(image\/png|image\/jpeg);base64,([A-Za-z0-9+/]*={0,2})$/.exec(uri);
    if(!match||match[2].length%4)throw Error('Некорректная текстура data URI');
    let binary;try{binary=atob(match[2]);}catch{throw Error('Некорректный base64 текстуры');}
    if(binary.length>MAX_TEXTURE_BYTES || btoa(binary)!==match[2])throw Error('Некорректный или слишком большой base64 текстуры');
    const bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
    info=validateGltfImage(bytes,match[1]);imageCache.set(uri,info);
    while(imageCache.size>8)imageCache.delete(imageCache.keys().next().value);
  }
  if(texture.width!==info.width||texture.height!==info.height)throw Error('Размер текстуры не совпадает с заголовком');
  if(![33071,33648,10497].includes(texture.wrapS)||![33071,33648,10497].includes(texture.wrapT)
     ||![9728,9729,9984,9985,9986,9987].includes(texture.minFilter)||![9728,9729].includes(texture.magFilter))throw Error('Некорректный сэмплер glTF');
  return {uri,width:info.width,height:info.height,wrapS:texture.wrapS,wrapT:texture.wrapT,minFilter:texture.minFilter,magFilter:texture.magFilter};
}
export function validateGltfMaterial(material) {
  if(!material||typeof material!=='object'||Array.isArray(material))throw Error('Некорректный материал glTF');
  const scalar=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1;
  const vec=(v,label)=>{if(!Array.isArray(v)||v.length!==3||!v.every(scalar))throw Error(`Некорректный ${label} glTF`);return v.slice();};
  if(!scalar(material.metallic)||!scalar(material.roughness)||typeof material.doubleSided!=='boolean')throw Error('Некорректный материал glTF');
  return {baseColor:vec(material.baseColor,'цвет'),metallic:material.metallic,roughness:material.roughness,
    emissive:vec(material.emissive,'эмиссия'),doubleSided:material.doubleSided,
    texture:material.texture===null?null:validateProjectTexture(material.texture)};
}
