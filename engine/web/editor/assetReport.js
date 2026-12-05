import {validateProject} from './sceneProject.js';

// A bounded authoring-data report, not a GPU/packaged-size estimate. Embedded
// source and images are not included; object IDs and names are still sensitive.
export function createAssetReport(data) {
  const project=validateProject(data),encoder=new TextEncoder();
  const bytes=value=>encoder.encode(value).length;
  const textureSize=texture=>{
    if(!texture)return 0;
    const base64=texture.uri.slice(texture.uri.indexOf(',')+1);
    return base64.length/4*3-(base64.endsWith('==')?2:base64.endsWith('=')?1:0);
  };
  const assets=project.assets.map(asset=>({
    id:asset.id,name:asset.name,format:asset.format,
    objUtf8Bytes:bytes(asset.source),textureBytes:textureSize(asset.gltfMaterial?.texture),
    users:project.objects.filter(object=>object.assetId===asset.id).map(object=>({id:object.id,name:object.name}))
  }));
  const scriptUtf8Bytes=project.objects.reduce((sum,object)=>sum+object.components.filter(c=>c.type==='Script').reduce((part,c)=>part+bytes(c.source),0),0);
  return {format:'AstraForgeAssetReport',version:1,sceneName:project.name,sceneFormatVersion:project.version,
    objectCount:project.objects.length,assetCount:assets.length,unusedAssets:assets.filter(asset=>!asset.users.length).length,
    sceneJsonUtf8Bytes:bytes(JSON.stringify(project,null,2)),objUtf8Bytes:assets.reduce((sum,a)=>sum+a.objUtf8Bytes,0),
    textureBytes:assets.reduce((sum,a)=>sum+a.textureBytes,0),scriptUtf8Bytes,assets};
}
