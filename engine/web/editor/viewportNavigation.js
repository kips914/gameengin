// Camera navigation belongs to the editor session, never to the scene.
const MOVEMENT=new Set(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ShiftLeft','ShiftRight']);
export class ViewportNavigation {
  constructor(){this.keys=new Set();}
  keydown(event){
    if(event.ctrlKey || event.metaKey || event.altKey || !MOVEMENT.has(event.code))return false;
    this.keys.add(event.code);return true;
  }
  keyup(event){if(!MOVEMENT.has(event.code))return false;this.keys.delete(event.code);return true;}
  clear(){this.keys.clear();}
  step(camera,dt){
    if(!camera?.target || !Number.isFinite(camera.yaw) || !Number.isFinite(dt) || dt<=0)return false;
    const forward=Number(this.keys.has('KeyW'))-Number(this.keys.has('KeyS'));
    const right=Number(this.keys.has('KeyD'))-Number(this.keys.has('KeyA'));
    const up=Number(this.keys.has('KeyE'))-Number(this.keys.has('KeyQ'));
    const magnitude=Math.hypot(forward,right,up);if(!magnitude)return false;
    const speed=(this.keys.has('ShiftLeft')||this.keys.has('ShiftRight'))?11.5:5.5;
    const distance=speed*Math.min(dt,0.05)/magnitude, sin=Math.sin(camera.yaw),cos=Math.cos(camera.yaw);
    const t=camera.target;if(![t.x,t.y,t.z].every(Number.isFinite))return false;
    const limit=x=>Math.max(-10000,Math.min(10000,x));
    t.x=limit(t.x+(-sin*forward+cos*right)*distance);
    t.y=limit(t.y+up*distance);
    t.z=limit(t.z+(-cos*forward-sin*right)*distance);
    return true;
  }
}
