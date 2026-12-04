/** Suspend preview rendering and simulation while the tab is hidden. */
export function createFrameLoop(doc, requestFrame, cancelFrame, tick, onError) {
  let running=false, pending=null, last=null;
  function schedule() { if(running && !doc.hidden && pending===null) pending=requestFrame(frame); }
  function frame(time) {
    pending=null;
    if(!running || doc.hidden) return;
    const dt=last===null ? 0 : Math.max(0,Math.min((time-last)/1000,0.05));
    last=time;
    try { tick(dt); schedule(); } catch(error) { running=false; doc.removeEventListener('visibilitychange',visibility); onError(error); }
  }
  function visibility() {
    if(doc.hidden) { if(pending!==null) cancelFrame(pending); pending=null; last=null; }
    else { last=null; schedule(); }
  }
  return {
    start() { if(running)return; running=true;doc.addEventListener('visibilitychange',visibility);schedule(); },
    stop() { running=false;if(pending!==null)cancelFrame(pending);pending=null;last=null;doc.removeEventListener('visibilitychange',visibility); }
  };
}
