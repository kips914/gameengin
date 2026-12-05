// Scripts are components embedded in this scene, not external project files.
export function sceneScripts(objects) {
  return objects.flatMap(object=>object.components.some(component=>component.type==='Script')
    ? [{id:object.id,name:object.name}] : []);
}
