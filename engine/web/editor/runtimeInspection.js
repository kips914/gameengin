// Read-only snapshot of supported Web preview values. No scene changes.
const vector=value=>value && [value.x,value.y,value.z].every(Number.isFinite) ? [value.x,value.y,value.z] : null;
export function inspectRuntimeEntity(entity) {
  if(!entity?.isProjectObject || typeof entity.projectId!=='string')return null;
  const body=entity.rigidBody;
  return {id:entity.projectId,worldPosition:vector(entity.position),
    linearVelocity:body?vector(body.linearVelocity):null,
    physics:body?(body.isKinematic?'static':'dynamic'):null};
}
export function formatRuntimeInspection(snapshot) {
  if(!snapshot)return 'Объект предпросмотра недоступен';
  const format=values=>values?values.map(value=>value.toFixed(3)).join(' / '):'н/д';
  return `Мировая позиция XYZ: ${format(snapshot.worldPosition)}\nТело: ${snapshot.physics || 'нет'}\nСкорость XYZ: ${format(snapshot.linearVelocity)}`;
}
