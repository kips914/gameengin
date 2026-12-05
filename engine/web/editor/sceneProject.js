import {validateGltfMaterial, MAX_TEXTURE_CHARS} from './gltfMaterial.js';
import { MAX_ASSETS, MAX_ASSET_CHARS, parseProjectObj } from './objAssets.js';

/** Versioned, portable authoring data. No DOM or WebGL dependency. */
export const PROJECT_VERSION = 6; // Default format for scenes without new features.
export const CAMERA_PROJECT_VERSION = 7; // Experimental Web preview camera.
export const MAX_OBJECTS = 256;
// Keep in sync with the native build and editor server limits.
export const MAX_PROJECT_BYTES = 16 * 1024 * 1024;
// Copy authoring containers, but keep immutable source strings shared by undo snapshots.
// All committed values have passed the plain-data schema before they reach this helper.
const clone = x => Array.isArray(x) ? x.map(clone) :
  (x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k,v])=>[k,clone(v)])) : x);
const finite = (n, min, max, field) => {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) throw new Error(`Некорректное значение: ${field}`);
  return n;
};
const vec = (v, min, max, field) => {
  if (!Array.isArray(v) || v.length !== 3) throw new Error(`Ожидаются три числа: ${field}`);
  return v.map((n) => finite(n, min, max, field));
};
export function validateProject(input) {
  if (!input || input.format !== 'AstraForgeScene' || ![1, 2, 3, 4, 5, PROJECT_VERSION, CAMERA_PROJECT_VERSION].includes(input.version)) throw new Error('Неподдерживаемый формат или версия проекта');
  if (typeof input.name !== 'string' || input.name.length > 100) throw new Error('Некорректное имя проекта');
  const env = input.environment;
  if (!env || !Number.isInteger(env.map) || env.map < 0 || env.map > 4) throw new Error('Некорректная карта');
  if (!Array.isArray(input.objects) || input.objects.length > MAX_OBJECTS) throw new Error(`Максимум объектов: ${MAX_OBJECTS}`);
  if (input.version < 3 && ((input.assets && input.assets.length) || input.objects.some(o=>o && o.assetId != null)))
    throw new Error('Ресурсы моделей требуют формат сцены v3');
  const rawAssets=input.assets === undefined ? [] : input.assets;
  if (!Array.isArray(rawAssets) || rawAssets.length > MAX_ASSETS) throw new Error(`Максимум OBJ ресурсов: ${MAX_ASSETS}`);
  const assetIds=new Set(); let totalChars=0, textureChars=0, texturePixels=0;
  const assets=rawAssets.map(a=>{
    if (!a || typeof a.id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(a.id) || assetIds.has(a.id)) throw Error('Некорректный или повторяющийся ID ресурса');
    if (typeof a.name !== 'string' || !a.name.trim() || a.name.length>100 || a.format !== 'obj') throw Error('Некорректный OBJ ресурс');
    if (typeof a.source !== 'string') throw Error('Некорректный исходный OBJ');
    totalChars+=a.source.length; if(totalChars>MAX_ASSET_CHARS) throw Error('Общий размер OBJ превышает 512 Ки символов');
    parseProjectObj(a.source); assetIds.add(a.id);
    const result={id:a.id,name:a.name,format:'obj',source:a.source};
    if(a.gltfMaterial!==undefined) {
      if(input.version<5)throw Error('Материалы glTF требуют формат сцены v5');
      result.gltfMaterial=validateGltfMaterial(a.gltfMaterial);
      textureChars+=result.gltfMaterial.texture?.uri.length??0;
      const tex=result.gltfMaterial.texture;
      if(tex)texturePixels+=tex.width*tex.height;
      if(textureChars>MAX_TEXTURE_CHARS || texturePixels>16777216)throw Error('Общий размер текстур превышает лимит проекта');
    }
    return result;
  });
  const ids = new Set(); let scriptCount=0,scriptBytes=0,cameraCount=0;
  const objects = input.objects.map((o) => {
    if (!o || typeof o.id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(o.id) || ids.has(o.id)) throw new Error('Повторяющийся или некорректный ID объекта');
    ids.add(o.id);
    if (typeof o.name !== 'string' || !o.name.trim() || o.name.length > 100) throw new Error('Некорректное имя объекта');
    if (!Number.isInteger(o.shape) || o.shape < 0 || o.shape > 5) throw new Error('Некорректная фигура');
    if (!Number.isInteger(o.material) || o.material < 0 || o.material > 9) throw new Error('Некорректный материал');
    if (o.visible !== undefined && typeof o.visible !== 'boolean') throw new Error('Некорректная видимость');
    const parentId = o.parentId == null ? null : o.parentId;
    if (parentId !== null && (typeof parentId !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(parentId))) throw new Error('Некорректный родитель');
    const components = o.components === undefined ? [] : o.components;
    if (!Array.isArray(components) || components.length > 2) throw new Error('Некорректные компоненты');
    if (new Set(components.map(c=>c?.type)).size !== components.length) throw Error('Повторяющийся компонент');
    const normalized = components.map(c => {
      if (!c || typeof c !== 'object') throw Error('Неподдерживаемый компонент');
      if (c.type === 'Camera' && input.version >= CAMERA_PROJECT_VERSION) {
        if(++cameraCount>1)throw Error('В сцене может быть только одна игровая камера');
        return {type:'Camera',fov:finite(c.fov,25,100,'угол камеры')};
      }
      if (c.type === 'RigidBody') {
        if (!['dynamic','static'].includes(c.mode)) throw Error('Неподдерживаемый тип тела');
        return { type:'RigidBody', mode:c.mode, mass:finite(c.mass,0.05,10000,'масса'),
          restitution:finite(c.restitution,0,1,'упругость'), friction:finite(c.friction,0,1,'трение') };
      }
      if (c.type === 'Script' && input.version >= 6) {
        if(typeof c.source!=='string' || !c.source.length || c.source.includes('\0'))throw Error('Некорректный исходный текст скрипта');
        for(const ch of c.source) {const cp=ch.codePointAt(0);if(cp>=0xd800 && cp<=0xdfff)throw Error('Некорректный Unicode в скрипте');}
        const bytes=new TextEncoder().encode(c.source).length;
        if(bytes>65536)throw Error('Скрипт превышает 64 КиБ UTF-8');
        scriptCount++;scriptBytes+=bytes;if(scriptCount>16 || scriptBytes>256*1024)throw Error('Превышен лимит скриптов сцены');
        return {type:'Script',source:c.source};
      }
      if (c.type === 'TransformAnimation' && input.version >= 4) {
        const duration=finite(c.duration,0.05,600,'длительность анимации');
        if (typeof c.loop !== 'boolean' || !Array.isArray(c.keys) || c.keys.length<2 || c.keys.length>64)
          throw Error('Анимация требует от 2 до 64 ключей и параметр loop');
        let prev=-1;
        const keys=c.keys.map(k=>{
          if (!k || typeof k!=='object') throw Error('Некорректный ключ анимации');
          const time=finite(k.time,0,duration,'время ключа');
          if(time<=prev) throw Error('Время ключей должно строго возрастать'); prev=time;
          return {time,position:vec(k.position,-1000,1000,'позиция ключа'),rotation:vec(k.rotation,-36000,36000,'поворот ключа'),scale:vec(k.scale,0.01,100,'масштаб ключа')};
        });
        if (keys[0].time!==0 || keys[keys.length-1].time!==duration) throw Error('Первый ключ должен быть в 0, последний — в конце анимации');
        return {type:'TransformAnimation',duration,loop:c.loop,keys};
      }
      throw Error('Неподдерживаемый компонент');
    });
    if(normalized.some(c=>c.type==='Camera') && (normalized.length>1 || o.assetId != null))throw Error('Камера пока не поддерживает другие компоненты или модель');
    if(normalized.some(c=>c.type==='Script') && normalized.length>1)throw Error('Скрипт несовместим с физикой и анимацией на одном объекте');
    const body=normalized.find(c=>c.type==='RigidBody');
    if (body && normalized.length>1) throw Error('Анимация и физическое тело на одном объекте пока несовместимы');
    const assetId=o.assetId == null ? null : o.assetId;
    if (assetId !== null && !assetIds.has(assetId)) throw Error('OBJ ресурс объекта не найден');
    const scale=vec(o.scale,0.01,100,'масштаб');
    if (body && (parentId !== null || Math.max(...scale)-Math.min(...scale)>1e-6 || scale[0]<0.15))
      throw new Error('Физическое тело должно быть корневым объектом с равномерным масштабом не менее 0.15');
    return {id:o.id, name:o.name, shape:o.shape, material:o.material,
      position:vec(o.position,-1000,1000,'позиция'), rotation:vec(o.rotation,-36000,36000,'поворот'),
      scale, visible:o.visible !== false, parentId, components:normalized, assetId};
  });
  const lookup = new Map(objects.map(o => [o.id,o]));
  for (const o of objects) {
    const visited = new Set([o.id]); let parent = o.parentId;
    while (parent !== null) {
      if (!lookup.has(parent)) throw new Error('Родитель не найден');
      if (visited.has(parent)) throw new Error('Цикл в иерархии');
      visited.add(parent); parent = lookup.get(parent).parentId;
    }
    if (o.parentId !== null && lookup.get(o.parentId).components.some(c=>c.type==='RigidBody'))
      throw new Error('Физическое тело не может быть родителем');
  }
  return {format:'AstraForgeScene', version:Math.max(PROJECT_VERSION,input.version), name:input.name,
    environment:{map:env.map, sunAzimuth:finite(env.sunAzimuth,-360,360,'азимут'), sunElevation:finite(env.sunElevation,8,85,'высота солнца')}, objects, assets};
}
export function newProject(name = 'Новая сцена') {
  return {format:'AstraForgeScene', version:PROJECT_VERSION, name, environment:{map:0,sunAzimuth:42,sunElevation:52}, objects:[], assets:[]};
}
/** Transactional commands with bounded undo / redo. Snapshots contain authoring data only. */
export class SceneProject {
  constructor(data = newProject()) {
    this.data = validateProject(data); this.undoStack = []; this.redoStack = [];
    // Opaque state identities survive undo/redo without hashing large assets.
    this.state = Object.freeze({}); this.undoStates = []; this.redoStates = [];
  }
  commit(fn) {
    const before=clone(this.data), next=clone(before);
    fn(next); const valid=validateProject(next);
    if (JSON.stringify(before) === JSON.stringify(valid)) return;
    this.undoStack.push(before);this.undoStates.push(this.state);
    if(this.undoStack.length>100) {this.undoStack.shift();this.undoStates.shift();}
    this.data=valid;this.state=Object.freeze({});this.redoStack=[];this.redoStates=[];
  }
  static fromJSON(text) { return new SceneProject(JSON.parse(text)); }
  getObject(id) { const object=this.data.objects.find(x=>x.id===id); return object ? clone(object) : null; }
  listObjects() { return clone(this.data.objects); }
  add(object) { this.commit(p=>p.objects.push(object)); }
  addCamera(object) { this.commit(p=>{p.version=CAMERA_PROJECT_VERSION;p.objects.push({...clone(object),components:[{type:'Camera',fov:48}],assetId:null});}); }
  duplicate(id, newId) {
    this.commit(p=>{const o=p.objects.find(x=>x.id===id); if(!o) throw Error('Объект не найден');
      const copy=clone(o); copy.id=newId; copy.name=(copy.name+' копия').slice(0,100); p.objects.push(copy);});
  }
  /** Duplicate a hierarchy in one undoable transaction; model assets stay shared. */
  duplicateSubtree(id, allocateId) {
    if(typeof allocateId!=='function')throw Error('Нужен генератор идентификаторов');
    this.commit(p=>{
      const root=p.objects.find(o=>o.id===id);if(!root)throw Error('Объект не найден');
      const included=new Set([id]);let changed=true;
      while(changed) {changed=false;for(const o of p.objects)if(o.parentId && included.has(o.parentId) && !included.has(o.id)){included.add(o.id);changed=true;}}
      const originals=p.objects.filter(o=>included.has(o.id));
      if(p.objects.length+originals.length>MAX_OBJECTS)throw Error(`Максимум объектов: ${MAX_OBJECTS}`);
      const ids=new Set(p.objects.map(o=>o.id)),remap=new Map();
      for(const o of originals) {
        const newId=allocateId(o.id);
        if(typeof newId!=='string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(newId) || ids.has(newId))throw Error('Некорректный или повторяющийся ID копии');
        ids.add(newId);remap.set(o.id,newId);
      }
      for(const o of originals) {
        const copy=clone(o);copy.id=remap.get(o.id);
        if(o.id===id) {copy.name=(o.name+' копия').slice(0,100);copy.position[0]=Math.min(1000,copy.position[0]+1);}
        if(remap.has(o.parentId))copy.parentId=remap.get(o.parentId);
        p.objects.push(copy);
      }
    });
  }
  setTransform(id, transform) {
    const allowed={}; for(const key of ['position','rotation','scale']) if(key in transform) allowed[key]=transform[key];
    this.update(id,allowed);
  }
  clear() { this.commit(p=>{p.objects=[];p.assets=[];}); }
  addAsset(asset) { this.commit(p=>{p.assets.push(clone(asset));}); }
  addObjAsset(asset, object) {
    this.commit(p=>{p.assets.push(clone(asset));p.objects.push({...clone(object),assetId:asset.id});});
  }
  addAssetInstance(assetId, object) {
    this.commit(p=>{
      if(!p.assets.some(a=>a.id===assetId))throw Error('Ресурс модели не найден');
      p.objects.push({...clone(object),assetId});
    });
  }
  removeUnusedAsset(assetId) {
    this.commit(p=>{
      if(!p.assets.some(a=>a.id===assetId))throw Error('Ресурс модели не найден');
      if(p.objects.some(o=>o.assetId===assetId))throw Error('Ресурс используется объектами сцены');
      p.assets=p.assets.filter(a=>a.id!==assetId);
    });
  }
  // Unreferenced assets can safely be removed; referenced meshes are shared by duplicates.
  pruneAssets() { this.commit(p=>{const used=new Set(p.objects.map(o=>o.assetId));p.assets=p.assets.filter(a=>used.has(a.id));}); }
  update(id, changes) { this.commit(p=>{const o=p.objects.find(x=>x.id===id); if(!o) throw Error('Объект не найден'); Object.assign(o, clone(changes));}); }
  remove(id) { this.commit(p=>{if(!p.objects.some(x=>x.id===id)) throw Error('Объект не найден');
    const removed=new Set([id]); let changed=true;
    while(changed) { changed=false; for(const o of p.objects) if(o.parentId && removed.has(o.parentId) && !removed.has(o.id)) {removed.add(o.id);changed=true;} }
    const removedAssets=new Set(p.objects.filter(o=>removed.has(o.id)).map(o=>o.assetId));
    p.objects=p.objects.filter(o=>!removed.has(o.id)); const used=new Set(p.objects.map(o=>o.assetId));
    p.assets=p.assets.filter(a=>!removedAssets.has(a.id) || used.has(a.id)); }); }
  setParent(id,parentId) { this.update(id,{parentId}); }
  addComponent(id,component) { this.commit(p=>{const o=p.objects.find(x=>x.id===id); if(!o) throw Error('Объект не найден'); o.components.push(clone(component));}); }
  updateComponent(id,type,changes) { this.commit(p=>{const o=p.objects.find(x=>x.id===id), c=o?.components.find(x=>x.type===type); if(!c) throw Error('Компонент не найден'); Object.assign(c,clone(changes));}); }
  removeComponent(id,type) { this.commit(p=>{const o=p.objects.find(x=>x.id===id); if(!o || !o.components.some(x=>x.type===type)) throw Error('Компонент не найден'); o.components=o.components.filter(x=>x.type!==type);}); }
  setName(name) {
    if(typeof name!=='string' || !name.trim())throw Error('Укажите имя сцены');
    this.commit(p=>{p.name=name.trim();});
  }
  setEnvironment(changes) { this.commit(p=>Object.assign(p.environment,clone(changes))); }
  undo() { if(!this.undoStack.length)return false; this.redoStack.push(clone(this.data));this.redoStates.push(this.state);this.data=this.undoStack.pop();this.state=this.undoStates.pop();return true; }
  redo() { if(!this.redoStack.length)return false; this.undoStack.push(clone(this.data));this.undoStates.push(this.state);this.data=this.redoStack.pop();this.state=this.redoStates.pop();return true; }
  serialize() { return JSON.stringify(this.data,null,2); }
}
export function createObject(id, name = 'Объект', shape = 0, material = 0) {
  return {id,name,shape,material,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],visible:true,parentId:null,components:[],assetId:null};
}
