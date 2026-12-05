// Bounded, in-memory diagnostic messages. Build output and errors may contain
// paths, project data, or source text; exports must be reviewed before sharing.
export class EditorLog {
  constructor(limit=200) {
    if(!Number.isInteger(limit) || limit<1 || limit>2000)throw Error('Invalid log limit');
    this.limit=limit;this.items=[];this.dropped=0;
  }
  add(level,message,now=Date.now()) {
    if(!['info','warning','error'].includes(level))throw Error('Invalid log level');
    const text=String(message).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,'?').slice(0,600);
    const timestamp=Number.isFinite(now) && Math.abs(now)<=8640000000000000 ? new Date(now).toISOString() : new Date().toISOString();
    if(this.items.length===this.limit){this.items.shift();this.dropped++;}
    this.items.push({timestamp,level,message:text});
  }
  clear(){this.items=[];this.dropped=0;}
  snapshot(){return {format:'AstraForgeEditorLog',version:1,dropped:this.dropped,entries:this.items.map(item=>({...item}))};}
}
