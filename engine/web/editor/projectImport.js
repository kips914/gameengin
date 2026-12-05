import {SceneProject, PROJECT_VERSION} from './sceneProject.js';
import {parseProjectJson} from './projectJson.js';

// Review data that validation would add, change or discard. Never include field
// values (which may contain scripts or assets) in the report. Keep it bounded.
const MAX_REPORT_PATHS = 128;
const pointer = (path,key) => `${path}/${String(key).replace(/~/g,'~0').replace(/\//g,'~1')}`;
function displayPath(path) {
  // Control characters and very long user-supplied keys must not obscure UI.
  const safe=path.replace(/[\x00-\x1f\x7f]/g,'?');
  return safe.length>180 ? safe.slice(0,177)+'...' : safe;
}

/** Parse and validate without changing the input or an existing editor scene. */
export function inspectProjectImport(text) {
  const source=parseProjectJson(text);
  const project=new SceneProject(source);
  const report={sourceVersion:source.version,targetVersion:PROJECT_VERSION,
    addedCount:0,addedPaths:[],changedCount:0,changedPaths:[],discardedCount:0,discardedPaths:[]};
  const add=(kind,path)=>{
    report[kind+'Count']++;
    if(report[kind+'Paths'].length<MAX_REPORT_PATHS)report[kind+'Paths'].push(displayPath(path));
  };
  const stack=[{source,target:project.data,path:''}];
  while(stack.length) {
    const {source:a,target:b,path}=stack.pop();
    // The version change is represented explicitly in the report header.
    if(path==='/version')continue;
    if(a===null || b===null || typeof a!=='object' || typeof b!=='object') {
      if(a!==b)add('changed',path);continue;
    }
    if(Array.isArray(a)!==Array.isArray(b)) {add('changed',path);continue;}
    const akeys=Object.keys(a), bkeys=Object.keys(b);
    for(const key of akeys) {
      const child=pointer(path,key);
      if(!Object.prototype.hasOwnProperty.call(b,key))add('discarded',child);
      else stack.push({source:a[key],target:b[key],path:child});
    }
    for(const key of bkeys)if(!Object.prototype.hasOwnProperty.call(a,key))add('added',pointer(path,key));
  }
  return {project,report,requiresReview:source.version!==PROJECT_VERSION || report.changedCount>0 || report.discardedCount>0};
}
