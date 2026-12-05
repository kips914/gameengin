import {resolveWorldTransforms} from './sceneRuntime.js';

// The Web preview uses an orbit camera. A scene camera maps its world +Z axis
// to the orbit direction; roll is not represented by this renderer.
export function projectCameraPose(data) {
  const object=data.objects.find(o=>o.components.some(c=>c.type==='Camera'));
  if(!object)return null;
  const component=object.components.find(c=>c.type==='Camera');
  const m=resolveWorldTransforms(data).get(object.id).matrix.m;
  const [x,y,z,dx,dy,dz]=[m[12],m[13],m[14],m[8],m[9],m[10]];
  const length=Math.hypot(dx,dy,dz);
  if(![x,y,z,dx,dy,dz,length].every(Number.isFinite) || length<1e-12)throw Error('Некорректное положение игровой камеры');
  const yaw=Math.atan2(dx,dz),pitch=Math.max(-1.569,Math.min(1.569,Math.atan2(dy,Math.hypot(dx,dz))));
  const cp=Math.cos(pitch),vx=cp*Math.sin(yaw),vy=Math.sin(pitch),vz=cp*Math.cos(yaw);
  return {id:object.id,fov:component.fov,yaw,pitch,distance:1,target:[x-vx,y-vy,z-vz]};
}
export function snapshotView(camera) {
  return {fov:camera.fov,yaw:camera.yaw,pitch:camera.pitch,distance:camera.distance,target:[camera.target.x,camera.target.y,camera.target.z]};
}
export function applyView(camera,view) {
  camera.target.set(...view.target);camera.fov=view.fov;camera.yaw=view.yaw;camera.pitch=view.pitch;camera.distance=view.distance;
}
