import {newProject,validateProject,MAX_OBJECTS,MAX_PROJECT_BYTES} from './sceneProject.js';
import {parseProjectJson} from './projectJson.js';
import {inspectProjectImport} from './projectImport.js';

// Portable subtree snapshot; not a linked prefab asset or a runtime-spawn API.
const copy=value=>structuredClone(value);
function subtree(objects,id) {
  if(!objects.some(o=>o.id===id))throw Error('Объект не найден');
  const ids=new Set([id]);let changed=true;
  while(changed) {changed=false;for(const o of objects)if(o.parentId && ids.has(o.parentId) && !ids.has(o.id)){ids.add(o.id);changed=true;}}
  return ids;
}
export function exportPrefab(data,rootId) {
  const valid=validateProject(data),ids=subtree(valid.objects,rootId);
  const objects=valid.objects.filter(o=>ids.has(o.id)).map(o=>{
    const result=copy(o);if(result.id===rootId)result.parentId=null;return result;
  });
  if(objects.some(o=>o.components.some(c=>c.type==='Camera')))throw Error('Перенос камеры через prefab пока не поддерживается');
  const used=new Set(objects.map(o=>o.assetId).filter(Boolean));
  const scene={...newProject('Prefab'),objects,assets:valid.assets.filter(a=>used.has(a.id)).map(copy)};
  const text=JSON.stringify({format:'AstraForgePrefab',version:1,scene},null,2);
  if(new TextEncoder().encode(text).length>MAX_PROJECT_BYTES)throw Error('Prefab превышает 16 МиБ');
  return text;
}

export function inspectPrefab(text) {
  const raw=parseProjectJson(text);
  if(!raw || Array.isArray(raw) || typeof raw!=='object' || raw.format!=='AstraForgePrefab' || raw.version!==1 ||
    Object.keys(raw).some(key=>!['format','version','scene'].includes(key)))throw Error('Неподдерживаемый формат prefab');
  const inspected=inspectProjectImport(JSON.stringify(raw.scene));
  if(inspected.report.sourceVersion!==6 || inspected.requiresReview)throw Error('Prefab содержит неподдерживаемые или изменяемые поля сцены');
  const scene=inspected.project.data,roots=scene.objects.filter(o=>o.parentId===null);
  if(roots.length!==1 || subtree(scene.objects,roots[0].id).size!==scene.objects.length)throw Error('Prefab должен содержать одну связанную ветку');
  const used=new Set(scene.objects.map(o=>o.assetId).filter(Boolean));
  if(scene.assets.some(a=>!used.has(a.id)))throw Error('Prefab содержит неиспользуемый ресурс');
  return {scene,rootId:roots[0].id};
}

// Import the entire prefab as one validated, undoable change. IDs are remapped;
// identical assets (including name and material) are reused when possible.
export function importPrefab(model,text,allocateId) {
  if(typeof allocateId!=='function')throw Error('Нужен генератор идентификаторов');
  const {scene,rootId}=inspectPrefab(text);let newRoot=null;
  model.commit(project=>{
    if(project.objects.length+scene.objects.length>MAX_OBJECTS)throw Error(`Максимум объектов: ${MAX_OBJECTS}`);
    const ids=new Set([...project.objects.map(o=>o.id),...project.assets.map(a=>a.id)]);
    const nextId=()=>{
      const id=allocateId();
      if(typeof id!=='string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(id) || ids.has(id))throw Error('Некорректный или повторяющийся ID prefab');
      ids.add(id);return id;
    };
    const key=asset=>JSON.stringify([asset.name,asset.format,asset.source,asset.gltfMaterial??null]);
    const assetMap=new Map();
    for(const asset of scene.assets) {
      let target=project.assets.find(existing=>key(existing)===key(asset));
      if(!target) {target={...copy(asset),id:nextId()};project.assets.push(target);}
      assetMap.set(asset.id,target.id);
    }
    const objectMap=new Map(scene.objects.map(object=>[object.id,nextId()]));
    newRoot=objectMap.get(rootId);
    for(const object of scene.objects) {
      const next=copy(object);next.id=objectMap.get(object.id);
      next.parentId=object.parentId?objectMap.get(object.parentId):null;
      next.assetId=object.assetId?assetMap.get(object.assetId):null;
      project.objects.push(next);
    }
  });
  return newRoot;
}
