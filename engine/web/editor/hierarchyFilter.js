// Return matching IDs and their ancestors without changing project order or data.
// Parents are retained so matching descendants remain understandable in a tree.
export function hierarchyFilter(objects,query) {
  const needle=String(query).trim().toLocaleLowerCase();
  if(!needle)return null;
  const lookup=new Map(objects.map(object=>[object.id,object]));
  const result=new Set();
  for(const object of objects) {
    if(!object.name.toLocaleLowerCase().includes(needle) && !object.id.toLocaleLowerCase().includes(needle))continue;
    let node=object;const visited=new Set();
    while(node && !visited.has(node.id)) {
      result.add(node.id);visited.add(node.id);
      node=node.parentId===null?null:lookup.get(node.parentId);
    }
  }
  return result;
}
