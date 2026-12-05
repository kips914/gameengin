// Unapplied editor text is kept outside authoring data and is never exported.
// A draft remembers its original component so undo/redo cannot silently
// overwrite a newer committed value when the draft is eventually applied.
export class EditorDrafts {
  constructor() {this.items=new Map();this.revision=0;}
  key(id,type) {return JSON.stringify([id,type]);}
  get(id,type) {return this.items.get(this.key(id,type)) || null;}
  update(id,type,base,value) {
    const key=this.key(id,type),previous=this.items.get(key);
    if(typeof base!=='string' || typeof value!=='string')throw Error('Некорректный черновик');
    const origin=previous?.base ?? base;
    if(value===base) {if(this.items.delete(key))this.revision++;}
    else if(!previous || previous.value!==value) {this.items.set(key,{id,type,base:origin,value});this.revision++;}
  }
  discard(id,type) {if(this.items.delete(this.key(id,type)))this.revision++;}
  clear() {if(this.items.size){this.items.clear();this.revision++;}}
  get size() {return this.items.size;}
  conflict(id,type,current) {const draft=this.get(id,type);return !!draft && draft.base!==current;}
}
