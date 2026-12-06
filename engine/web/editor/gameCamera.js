import {resolveWorldTransforms} from './sceneRuntime.js';
import {cameraPoseFromMatrix,applyCameraPose} from '../core/projectCameraPose.js';

export function projectCameraPose(data) {
  const object=data.objects.find(o=>o.components.some(c=>c.type==='Camera'));
  if(!object)return null;
  const component=object.components.find(c=>c.type==='Camera');
  return cameraPoseFromMatrix(resolveWorldTransforms(data).get(object.id).matrix,component.fov,object.id);
}
export function snapshotView(camera) {
  return {fov:camera.fov,yaw:camera.yaw,pitch:camera.pitch,distance:camera.distance,target:[camera.target.x,camera.target.y,camera.target.z]};
}
export function applyView(camera,view) { applyCameraPose(camera,view); }

// Native exports currently bake the start pose; signal this when the camera's
// ancestor can change at runtime (animation or an exported script).
export function cameraHasMovingAncestor(data) {
  const objects=new Map(data.objects.map(o=>[o.id,o]));
  let object=data.objects.find(o=>o.components.some(c=>c.type==='Camera'));
  const visited=new Set();
  while(object?.parentId) {
    if(visited.has(object.id))return false; // callers normally supply validated scenes
    visited.add(object.id);object=objects.get(object.parentId);
    if(object?.components.some(c=>c.type==='TransformAnimation' || c.type==='Script'))return true;
  }
  return false;
}
