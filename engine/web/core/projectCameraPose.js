// Convert the world matrix's +Z axis to a roll-free orbit view. Shared by the
// scene preview and the engine's per-frame camera follower.
export function cameraPoseFromMatrix(matrix, fov, id=null) {
  const m=matrix?.m ?? matrix;
  if(!m || m.length!==16)throw Error('Некорректная матрица игровой камеры');
  const [x,y,z,dx,dy,dz]=[m[12],m[13],m[14],m[8],m[9],m[10]];
  const length=Math.hypot(dx,dy,dz);
  // Match the exporter's world-position bound and avoid loss of direction at
  // extreme coordinates when computing a unit-distance target.
  if(![x,y,z,dx,dy,dz,length,fov].every(Number.isFinite) || length<1e-12 || Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>100000)throw Error('Некорректное положение игровой камеры');
  const yaw=Math.atan2(dx,dz),pitch=Math.max(-1.569,Math.min(1.569,Math.atan2(dy,Math.hypot(dx,dz))));
  const cp=Math.cos(pitch),vx=cp*Math.sin(yaw),vy=Math.sin(pitch),vz=cp*Math.cos(yaw);
  return {id,fov,yaw,pitch,distance:1,target:[x-vx,y-vy,z-vz]};
}
export function applyCameraPose(camera,view) {
  camera.target.set(...view.target);camera.fov=view.fov;camera.yaw=view.yaw;camera.pitch=view.pitch;camera.distance=view.distance;
}
// Preserve the last good view when an animated transform becomes degenerate.
export function updateProjectCamera(camera,binding) {
  try {
    applyCameraPose(camera,cameraPoseFromMatrix(binding.entity.modelMatrix,binding.fov,binding.entity.projectId));
    binding.invalid=false;
    return true;
  } catch {
    binding.invalid=true;
    return false;
  }
}
