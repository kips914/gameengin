/** Build exact glTF URI mappings from explicitly selected files only; no network access. */
export async function selectedGltfResources(files, root) {
  const path = file => {
    const name=file.webkitRelativePath || file.name;
    const parts=name.split('/');
    if(parts.some(p=>!p||p==='.'||p==='..'||p.includes('\\')))throw Error('Некорректный путь выбранного файла');
    return parts;
  };
  const rootDir=path(root).slice(0,-1), resources=new Map();
  for(const file of files) if(file!==root) {
    const parts=path(file);let common=0;
    while(common<rootDir.length && common<parts.length && rootDir[common]===parts[common])common++;
    const prefix=Array(rootDir.length-common).fill('..');
    const relative=prefix.concat(parts.slice(common));
    const raw=relative.join('/'),encoded=relative.map(p=>p==='..'?p:encodeURIComponent(p)).join('/');
    if(resources.has(raw)||resources.has(encoded))throw Error('Неоднозначные пути внешних файлов');
    const data=new Uint8Array(await file.arrayBuffer());resources.set(raw,data);resources.set(encoded,data);
  }
  return resources;
}
