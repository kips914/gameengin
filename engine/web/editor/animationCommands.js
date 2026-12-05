// Authoring helpers for TransformAnimation v4–v6. They return new plain data;
// SceneProject.updateComponent performs the authoritative whole-scene validation.
const copy = component => ({...component,keys:component.keys.map(key=>({
  ...key,position:[...key.position],rotation:[...key.rotation],scale:[...key.scale]
}))});
function keyAt(component,index) {
  if(!Number.isInteger(index) || index<0 || index>=component.keys.length)throw Error('Ключ анимации не найден');
  return component.keys[index];
}
export function setAnimationDuration(component,duration) {
  if(!Number.isFinite(duration) || duration<0.05 || duration>600)throw Error('Длительность должна быть от 0.05 до 600 секунд');
  const result=copy(component),previous=component.duration;
  result.duration=duration;
  result.keys.forEach((key,index)=>{key.time=index===0?0:index===result.keys.length-1?duration:component.keys[index].time/previous*duration;});
  return result;
}
export function setAnimationLoop(component,loop) {
  if(typeof loop!=='boolean')throw Error('Некорректное значение повтора');
  const result=copy(component);result.loop=loop;return result;
}
export function setAnimationKeyValue(component,index,field,axis,value) {
  keyAt(component,index);
  if(!['position','rotation','scale'].includes(field) || !Number.isInteger(axis) || axis<0 || axis>2 || !Number.isFinite(value))throw Error('Некорректное значение ключа');
  const result=copy(component);result.keys[index][field][axis]=value;return result;
}
export function setAnimationKeyTime(component,index,time) {
  keyAt(component,index);
  if(index===0 || index===component.keys.length-1)throw Error('Время первого и последнего ключа задаётся длительностью');
  if(!Number.isFinite(time) || time<=component.keys[index-1].time || time>=component.keys[index+1].time)throw Error('Время ключа должно быть между соседними ключами');
  const result=copy(component);result.keys[index].time=time;return result;
}
export function insertAnimationKey(component,index) {
  const left=keyAt(component,index),right=keyAt(component,index+1);
  if(component.keys.length>=64)throw Error('Максимум 64 ключа');
  const time=left.time+(right.time-left.time)/2;
  if(!(time>left.time && time<right.time))throw Error('Между ключами недостаточно места');
  const key={time};
  for(const field of ['position','rotation','scale'])key[field]=left[field].map((value,i)=>value+(right[field][i]-value)/2);
  const result=copy(component);result.keys.splice(index+1,0,key);return result;
}
export function removeAnimationKey(component,index) {
  keyAt(component,index);
  if(index===0 || index===component.keys.length-1)throw Error('Первый и последний ключ обязательны');
  const result=copy(component);result.keys.splice(index,1);return result;
}
