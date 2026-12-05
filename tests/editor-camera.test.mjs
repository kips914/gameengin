import assert from 'node:assert/strict';
import {EDITOR_CAMERA_DEFAULTS,setEditorFov,resetEditorCamera} from '../engine/web/editor/editorCamera.js';
const camera={fov:48,yaw:4,pitch:-1,distance:20,target:{set(x,y,z){Object.assign(this,{x,y,z});}}};
for(const value of [25,60,100]){setEditorFov(camera,value);assert.equal(camera.fov,value);}
for(const value of [24.9,100.1,NaN,Infinity,'48',null]) {assert.throws(()=>setEditorFov(camera,value));assert.equal(camera.fov,100);}
resetEditorCamera(camera);
assert.equal(camera.fov,48);assert.equal(camera.yaw,0.48);assert.equal(camera.pitch,0.35);assert.equal(camera.distance,8);
assert.deepEqual([camera.target.x,camera.target.y,camera.target.z],EDITOR_CAMERA_DEFAULTS.target);
assert.throws(()=>resetEditorCamera(null));assert.throws(()=>resetEditorCamera({}));
console.log('Editor camera settings OK');
