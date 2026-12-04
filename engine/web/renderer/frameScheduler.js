/** Schedules one full frame followed by up to two actual presentation draws. */
export class FrameScheduler {
  constructor() {this.phase=0;this.mult=1;this.accum=0;this.last=null;this.presented=0;this.native=0;this.synthetic=0;this.sampleElapsed=0;this.outputFps=0;this.nativeFps=0;this.syntheticFps=0;}
  reset() {this.phase=0;this.accum=0;this.last=null;this.presented=0;this.native=0;this.synthetic=0;this.sampleElapsed=0;this.outputFps=0;this.nativeFps=0;this.syntheticFps=0;}
  tick(now,mult,canPresent,render,present) {
    mult=Math.max(1,Math.min(3,mult|0));
    if(mult!==this.mult){this.mult=mult;this.reset();}
    const elapsed=this.last===null?0:Math.max(0,(now-this.last)/1000);this.last=now;
    this.accum+=Math.min(elapsed,0.1);this.sampleElapsed+=elapsed;
    let generated=false;
    if(mult===1 || this.phase===0 || !canPresent()) {
      const result=render(Math.min(this.accum,0.1),mult>1?1/mult:1);
      this.accum=0;this.native++;
      generated=!!result;
      this.phase=mult>1 && canPresent()?1:0;
    } else {
      generated=!!present((this.phase+1)/mult);
      this.phase=(this.phase+1)%mult;
    }
    this.presented++; if(generated)this.synthetic++;
    if(this.sampleElapsed>=0.5){
      this.outputFps=this.presented/this.sampleElapsed;this.nativeFps=this.native/this.sampleElapsed;this.syntheticFps=this.synthetic/this.sampleElapsed;
      this.sampleElapsed=0;this.presented=0;this.native=0;this.synthetic=0;
    }
  }
}
