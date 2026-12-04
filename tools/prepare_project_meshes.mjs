// Use exactly the Web parser and v5 material validator during native builds.
import {parseProjectObj} from '../engine/web/editor/objAssets.js';
import {validateGltfMaterial, MAX_TEXTURE_CHARS} from '../engine/web/editor/gltfMaterial.js';
process.stdin.setEncoding('utf8');let input='';
for await (const chunk of process.stdin) {
  input+=chunk;if(input.length>4*1024*1024)throw Error('Project assets exceed build limit');
}
const assets=JSON.parse(input);
if(!Array.isArray(assets)||assets.length>8)throw Error('Invalid assets');
let chars=0,pixels=0;
const result=assets.map(asset=>{
  const mesh=parseProjectObj(asset.source);
  const material=asset.gltfMaterial===undefined?null:validateGltfMaterial(asset.gltfMaterial);
  if(material?.texture) {chars+=material.texture.uri.length;pixels+=material.texture.width*material.texture.height;}
  if(chars>MAX_TEXTURE_CHARS||pixels>16777216)throw Error('Project texture budget exceeded');
  return {vertices:Array.from(mesh.vertices),indices:Array.from(mesh.indices),boundingRadius:mesh.boundingRadius,material};
});
process.stdout.write(JSON.stringify(result));
