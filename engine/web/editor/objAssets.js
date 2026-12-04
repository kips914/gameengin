import { parseObjModel } from '../models/modelLoader.js';

// Small, bounded CPU cache: edits to transforms should not reparse identical OBJ text.
export const MAX_ASSETS = 8;
export const MAX_ASSET_CHARS = 512 * 1024;
export const MAX_ASSET_TRIANGLES = 50000;
const cache = new Map();
export function parseProjectObj(source) {
  if (typeof source !== 'string' || source.length === 0 || source.length > MAX_ASSET_CHARS)
    throw new Error('OBJ пуст или превышает лимит 512 Ки символов');
  if (cache.has(source)) {
    const value = cache.get(source); cache.delete(source); cache.set(source, value); return value;
  }
  const mesh = parseObjModel(source);
  if (mesh.triangleCount > MAX_ASSET_TRIANGLES || mesh.vertexCount > 100000)
    throw new Error('OBJ превышает лимит геометрии: 50000 треугольников / 100000 вершин');
  cache.set(source, mesh);
  while (cache.size > MAX_ASSETS) cache.delete(cache.keys().next().value);
  return mesh;
}
