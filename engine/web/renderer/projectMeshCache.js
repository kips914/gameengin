import { parseProjectObj } from '../editor/objAssets.js';

/** Keeps one GPU mesh per project asset; replacements are committed only after all are created. */
export class ProjectMeshCache {
  constructor(createMesh, destroyMesh) {
    this.createMesh=createMesh; this.destroyMesh=destroyMesh; this.entries=new Map();
  }
  // Prepare without releasing current entries so another cache can be prepared
  // before either is committed. Transactions are synchronous and single-use.
  prepare(assets) {
    const current=this.entries, next=new Map(), created=[];
    try {
      for (const asset of assets) {
        const old=current.get(asset.id);
        const entry=old && old.source===asset.source ? old : {source:asset.source,mesh:this.createMesh(parseProjectObj(asset.source))};
        if (entry !== old) created.push(entry);
        next.set(asset.id,entry);
      }
    } catch (error) {
      for (const entry of created) this.destroyMesh(entry.mesh);
      throw error;
    }
    let done=false;
    return {
      commit:()=>{
        if(done || this.entries!==current) throw Error('Устаревшее обновление ресурсов моделей');
        done=true;this.entries=next;
        for (const [id,entry] of current) if (next.get(id)!==entry) this.destroyMesh(entry.mesh);
      },
      rollback:()=>{if(done)return;done=true;for(const entry of created)this.destroyMesh(entry.mesh);}
    };
  }
  sync(assets) {const update=this.prepare(assets);try {update.commit();} catch(error) {update.rollback();throw error;}}
  get(id) { return this.entries.get(id)?.mesh || null; }
  clear() { this.sync([]); }
}
