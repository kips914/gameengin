import { Mat4, Quat, Vec3 } from '../core/math3d.js';

const lerp = (a,b,t) => a+(b-a)*t;

/** Local offset tracks, preallocated per animated branch. Keys have been validated. */
export class SceneAnimator {
  constructor(project, entities) {
    this.time=0;
    const byId=new Map(project.objects.map(o=>[o.id,o]));
    const byEntity=new Map(entities.map(e=>[e.projectId,e]));
    const entries=new Map();
    const make=o=>{
      if(entries.has(o.id))return entries.get(o.id);
      const parent=o.parentId ? make(byId.get(o.parentId)) : null;
      const animation=o.components.find(c=>c.type==='TransformAnimation');
      const affected=!!animation || !!parent?.affected;
      const e=byEntity.get(o.id);
      const entry={object:o,parent,animation,affected,entity:e,local:new Mat4(),q:new Quat(),axisQ:new Quat(),pos:new Vec3(),scale:new Vec3()};
      entries.set(o.id,entry);
      if(affected && !animation) {
        entry.local.setTRS(new Vec3(...o.position),e.rotation,new Vec3(...o.scale));
      }
      return entry;
    };
    for(const o of project.objects)make(o);
    this.entries=[...entries.values()].filter(e=>e.affected);
  }
  update(dt) {
    if(!Number.isFinite(dt) || dt<0)return;
    this.time+=dt;
    for(const entry of this.entries) {
      const {object:o,animation:a,entity:e,parent}=entry;
      if(a) {
        const t=a.loop ? this.time % a.duration : Math.min(this.time,a.duration);
        let index=0; while(index<a.keys.length-2 && t>a.keys[index+1].time) index++;
        const k0=a.keys[index],k1=a.keys[index+1],alpha=Math.max(0,Math.min(1,(t-k0.time)/(k1.time-k0.time)));
        entry.pos.set(o.position[0]+lerp(k0.position[0],k1.position[0],alpha),o.position[1]+lerp(k0.position[1],k1.position[1],alpha),o.position[2]+lerp(k0.position[2],k1.position[2],alpha));
        entry.scale.set(o.scale[0]*lerp(k0.scale[0],k1.scale[0],alpha),o.scale[1]*lerp(k0.scale[1],k1.scale[1],alpha),o.scale[2]*lerp(k0.scale[2],k1.scale[2],alpha));
        entry.q.identity();
        for(let i=0;i<3;i++) entry.q.mulLeft(entry.axisQ.setAxisAngle(i===0?1:0,i===1?1:0,i===2?1:0,(o.rotation[i]+lerp(k0.rotation[i],k1.rotation[i],alpha))*Math.PI/180));
        entry.local.setTRS(entry.pos,entry.q,entry.scale);
      }
      if(parent) Mat4.multiply(parent.entity.modelMatrix,entry.local,e.modelMatrix);
      else e.modelMatrix.m.set(entry.local.m);
      const m=e.modelMatrix.m;e.position.set(m[12],m[13],m[14]);
      e.projectRadius=1.1*Math.hypot(m[0],m[1],m[2],m[4],m[5],m[6],m[8],m[9],m[10]);
    }
  }
}
