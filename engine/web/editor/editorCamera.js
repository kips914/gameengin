// Preview camera only: not serialized into the authoring scene or exports.
export const EDITOR_CAMERA_DEFAULTS=Object.freeze({fov:48,yaw:0.48,pitch:0.35,distance:8,target:Object.freeze([0,-0.05,0])});
export function setEditorFov(camera,value) {
  if(!camera || !Number.isFinite(value) || value<25 || value>100)throw Error('Угол обзора должен быть от 25 до 100 градусов');
  camera.fov=value;
}
export function resetEditorCamera(camera) {
  if(!camera || typeof camera.target?.set!=='function')throw Error('Камера предпросмотра недоступна');
  camera.target.set(...EDITOR_CAMERA_DEFAULTS.target);
  camera.fov=EDITOR_CAMERA_DEFAULTS.fov;camera.yaw=EDITOR_CAMERA_DEFAULTS.yaw;
  camera.pitch=EDITOR_CAMERA_DEFAULTS.pitch;camera.distance=EDITOR_CAMERA_DEFAULTS.distance;
}
