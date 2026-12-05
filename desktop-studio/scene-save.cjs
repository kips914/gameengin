'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');

// The path is chosen in the trusted main process by a native save dialog.
// A temporary sibling keeps a failed write from truncating an existing file.
async function saveSceneFile(filename,text,io=fs) {
  const output=path.resolve(filename),parent=path.dirname(output);
  let staging=null;
  try {
    staging=await io.mkdtemp(path.join(parent,'.astraforge-save-'));
    const temp=path.join(staging,'scene.json');
    const handle=await io.open(temp,'wx',0o600);
    try {await handle.writeFile(text,{encoding:'utf8'});await handle.sync();} finally {await handle.close();}
    await io.rename(temp,output);
  } finally {
    if(staging) await io.rm(staging,{recursive:true,force:true}).catch(()=>{});
  }
}
module.exports={saveSceneFile};
