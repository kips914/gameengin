import { parseProjectObj } from '../editor/objAssets.js';

/** Keeps one GPU mesh per project asset; replacements are committed only after all are created. */
export class ProjectMeshCache {
  constructor(createMesh, destroyMesh) {
    this.createMesh=createMesh; this.destroyMesh=destroyMesh; this.entries=new Map();
  }
  sync(assets) {
    const next=new Map(), created=[];
    try {
      for (const asset of assets) {
        const old=this.entries.get(asset.id);
        const entry=old && old.source===asset.source ? old : {source:asset.source,mesh:this.createMesh(parseProjectObj(asset.source))};
        if (entry !== old) created.push(entry);
        next.set(asset.id,entry);
      }
    } catch (error) {
      for (const entry of created) this.destroyMesh(entry.mesh);
      throw error;
    }
    for (const [id,entry] of this.entries) if (next.get(id)!==entry) this.destroyMesh(entry.mesh);
    this.entries=next;
  }
  get(id) { return this.entries.get(id)?.mesh || null; }
  clear() { this.sync([]); }
}
