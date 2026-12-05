import {Ray} from '../core/math3d.js';

// Conservative sphere picking for editor-owned entities, not mesh or GPU ID
// picking. Built-in map objects and occlusion are deliberately not considered.
export function focusProjectObject(camera,entity) {
  if(!camera?.target || typeof camera.target.set!=='function' || !entity?.isProjectObject || !entity.position || typeof entity.getBoundingRadius!=='function')throw Error('Объект предпросмотра недоступен');
  const {x,y,z}=entity.position,radius=entity.getBoundingRadius();
  if(![x,y,z,radius].every(Number.isFinite) || radius<=0)throw Error('Некорректные границы объекта');
  camera.target.set(x,y,z);
  camera.distance=Math.min(28,Math.max(1.5,radius*3));
}

export function pickProjectObject(entities,invVP,x,y,width,height) {
  if(!Array.isArray(entities) || !invVP || !Number.isFinite(x) || !Number.isFinite(y) || !(width>0) || !(height>0) || x<0 || y<0 || x>width || y>height)return null;
  const ray=new Ray().setFromScreen(x,y,width,height,invVP);
  if(![ray.origin.x,ray.origin.y,ray.origin.z,ray.dir.x,ray.dir.y,ray.dir.z].every(Number.isFinite))return null;
  let nearest=null,distance=Infinity;
  for(const entity of entities) {
    if(!entity.isProjectObject || !entity.visible || typeof entity.projectId!=='string' || !entity.position || typeof entity.getBoundingRadius!=='function')continue;
    const radius=entity.getBoundingRadius(),center=entity.position;
    if(!Number.isFinite(radius) || radius<=0 || ![center.x,center.y,center.z].every(Number.isFinite))continue;
    const hit=ray.intersectSphere(center,radius);
    if(hit>=0 && hit<distance) {distance=hit;nearest=entity.projectId;}
  }
  return nearest;
}
