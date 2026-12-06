import { Entity3D, MATERIAL_PRESETS, cloneMaterial } from '../index.js';
import { Mat4, Quat, Vec3 } from '../core/math3d.js';
import { RigidBody } from '../physics/physicsWorld.js';
import { validateProject } from './sceneProject.js';
import { CUSTOM_MODEL_MESH_TYPE } from '../renderer/webgl2Renderer.js';
import { parseProjectObj } from './objAssets.js';
import { SceneAnimator } from './sceneAnimation.js';

/** Build world matrices from validated authoring data, including full parent scale/rotation. */
export function resolveWorldTransforms(data) {
  const project=validateProject(data), byId=new Map(project.objects.map(o=>[o.id,o])), result=new Map();
  function resolve(o) {
    if(result.has(o.id)) return result.get(o.id);
    const rotation=new Quat();
    for(let i=0;i<3;i++) {
      const axis=[[1,0,0],[0,1,0],[0,0,1]][i];
      rotation.mulLeft(new Quat().setAxisAngle(...axis,o.rotation[i]*Math.PI/180));
    }
    const local=new Mat4().setTRS(new Vec3(...o.position),rotation,new Vec3(...o.scale));
    let matrix=local, visible=o.visible;
    if(o.parentId) {
      const parent=resolve(byId.get(o.parentId));
      matrix=Mat4.multiply(parent.matrix,local,new Mat4()); visible=visible && parent.visible;
    }
    const value={matrix,rotation,visible};result.set(o.id,value);return value;
  }
  for(const o of project.objects)resolve(o);
  return result;
}

/** Replace editor-owned entities and bodies. The authoring scene is never mutated. */
export function applyProjectToEngine(engine, data, {simulate=false,allowInertScripts=false} = {}) {
  const project=validateProject(data), transforms=resolveWorldTransforms(project);
  if (simulate && allowInertScripts!==true && project.objects.some(o=>o.components.some(c=>c.type==='Script'))) throw Error('Web-предпросмотр скриптов не поддерживается; скрипты не исполняются в браузере');
  if (simulate && !engine.physics) throw Error('Физический мир недоступен');
  if (project.assets.length && !engine.renderer.projectMeshes) throw Error('Ресурсы моделей недоступны в рендерере');
  if (project.assets.some(a=>a.gltfMaterial?.texture) && !engine.renderer.projectTextures) throw Error('Текстуры моделей недоступны в рендерере');
  // Construct project-owned data without altering the live scene or consuming IDs.
  const projectEntities=[], projectBodies=[];
  let nextId=engine.nextId;
  for(const o of project.objects) {
    const asset=o.assetId ? project.assets.find(a=>a.id===o.assetId) : null;
    const gm=asset?.gltfMaterial;
    const material=gm ? {key:'gltf',name:'glTF',albedo:gm.baseColor.slice(),metallic:gm.metallic,roughness:gm.roughness,
      transmission:0,ior:1.5,clearcoat:0,emissive:gm.emissive.slice(),patternType:0} : cloneMaterial(MATERIAL_PRESETS[o.material]);
    const e=new Entity3D(nextId++,o.name,o.assetId ? CUSTOM_MODEL_MESH_TYPE : o.shape,material);
    e.projectGltfMaterial=!!gm; e.projectDoubleSided=gm?.doubleSided??true;
    const world=transforms.get(o.id), m=world.matrix.m;
    e.isProjectObject=true;e.projectId=o.id;e.projectAssetId=o.assetId;
    // The authoring proxy is visible for editing, but is not game geometry.
    e.visible=world.visible && !(simulate && o.components.some(c=>c.type==='Camera'));
    e.position.set(m[12],m[13],m[14]);
    // The Frobenius norm conservatively bounds shear from nonuniform parent scales.
    const radiusScale=Math.hypot(m[0],m[1],m[2],m[4],m[5],m[6],m[8],m[9],m[10]);
    e.scale.set(...o.scale);
    e.rotation.copyFrom(world.rotation);
    // Preserve the exact matrix for hierarchy / non-uniform scale; don't rebuild it from TRS.
    e.modelMatrix=world.matrix;
    e.updateMatrix=()=>{};
    e.projectRadius=1.1*radiusScale;
    e.getBoundingRadius=()=>e.projectRadius;
    const component=o.components.find(c=>c.type==='RigidBody');
    if(simulate && component) {
      const body=new RigidBody(e.id,o.assetId ? 1 : o.shape,component.mass,o.scale[0]);
      if(o.assetId) {
        const asset=project.assets.find(a=>a.id===o.assetId);
        body.setSphereRadius(Math.max(0.001, parseProjectObj(asset.source).boundingRadius * o.scale[0]));
      }
      body.isProjectBody=true;body.position.copyFrom(e.position);body.rotation.copyFrom(e.rotation);
      body.restitution=component.restitution;body.staticFriction=component.friction;body.dynamicFriction=component.friction;
      if(component.mode==='static')body.setKinematic(true);
      body.updateAxesAndAABB(); e.rigidBody=body;projectBodies.push(body);
      // Dynamic bodies have uniform root scale, so the normal engine transform path is exact.
      if(component.mode==='dynamic') e.updateMatrix=Entity3D.prototype.updateMatrix;
    }
    projectEntities.push(e);
  }
  let animation=null;
  if (simulate && project.objects.some(o=>o.components.some(c=>c.type==='TransformAnimation'))) {
    animation=new SceneAnimator(project,projectEntities);
    animation.update(0);
  }
  // Built-in caches stage both updates before old GPU resources are released.
  // Custom legacy renderers exposing only sync() retain their prior behaviour.
  const updates=[];
  try {
    for(const cache of [engine.renderer.projectMeshes,engine.renderer.projectTextures]) {
      if(!cache)continue;
      if(typeof cache.prepare==='function')updates.push(cache.prepare(project.assets));
      else cache.sync(project.assets);
    }
  } catch(error) {
    for(const update of updates.reverse())update.rollback();
    throw error;
  }
  try {
    // Map/traffic updates have their own side effects and are not transactional.
    if(engine.worldMap.currentMap!==project.environment.map)engine.loadMap(project.environment.map);
    engine.setTrafficLoadLevel(0);
    engine.sunAzimuthDeg=project.environment.sunAzimuth;
    engine.sunElevationDeg=project.environment.sunElevation;
    engine.updateSun();
    if(engine.physics) {
      const showcaseBodies=new Set([engine.hero.rigidBody,...engine.satellites.map(s=>s.rigidBody)]);
      engine.physics.bodies=engine.physics.bodies.filter(b=>!b.isProjectBody && !showcaseBodies.has(b)).concat(projectBodies);
      engine.physics.gravityEnabled=simulate;
      engine.physics.fixedStepEnabled=simulate;
      engine.physics.resetAccumulator();
    }
    for(const update of updates)update.commit();
    engine.entities=engine.entities.filter(e=>!e.isProjectObject).concat(projectEntities);
    engine.nextId=nextId;
    engine.hero.visible=false;
    for(const sat of engine.satellites)sat.visible=false;
    engine.projectAnimation=animation;
    const cameraObject=simulate && project.objects.find(o=>o.components.some(c=>c.type==='Camera'));
    engine.projectCamera=cameraObject ? {entity:projectEntities.find(e=>e.projectId===cameraObject.id),fov:cameraObject.components.find(c=>c.type==='Camera').fov,invalid:false} : null;
    engine.renderer.hasHistory=false;
  } catch(error) {
    for(const update of updates.reverse())update.rollback();
    throw error;
  }
  return project;
}
