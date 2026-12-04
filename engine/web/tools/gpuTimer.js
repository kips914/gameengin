/** Non-blocking WebGL2 GPU timer. Null means unavailable or no valid result.
 * A disjoint event invalidates results filled since the previous check. */
export class GpuTimer {
  constructor(gl) {
    this.gl=gl;
    try { this.ext=gl.getExtension('EXT_disjoint_timer_query_webgl2'); }
    catch { this.ext=null; }
    this.pending=[];
    this.active=null;
    this.activeInvalid=false;
    this.lastMs=null;
  }
  _discard() {
    for(const q of this.pending)this.gl.deleteQuery(q);
    this.pending=[];this.lastMs=null;
    if(this.active)this.activeInvalid=true;
  }
  _disable() {
    const gl=this.gl;
    try {
      if(!gl.isContextLost()) {
        if(this.active) {
          if(gl.getQuery(this.ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)===this.active)gl.endQuery(this.ext.TIME_ELAPSED_EXT);
          gl.deleteQuery(this.active);
        }
        for(const q of this.pending)gl.deleteQuery(q);
      }
    } catch { /* profiling must not take down rendering */ }
    this.active=null;this.activeInvalid=false;this.pending=[];this.lastMs=null;this.ext=null;
  }
  poll() {
    const gl=this.gl,ext=this.ext;
    if(!ext)return null;
    try {
      if(gl.isContextLost()){this._disable();return null;}
      if(gl.getParameter(ext.GPU_DISJOINT_EXT)){this._discard();return null;}
      let candidate=this.lastMs;
      while(this.pending.length && gl.getQueryParameter(this.pending[0],gl.QUERY_RESULT_AVAILABLE)) {
        const q=this.pending[0], ns=gl.getQueryParameter(q,gl.QUERY_RESULT);
        gl.deleteQuery(q);this.pending.shift();
        candidate=Number.isFinite(ns)&&ns>=0?ns/1e6:null;
      }
      // Results can become available during the poll, after the first check.
      if(gl.getParameter(ext.GPU_DISJOINT_EXT)){this._discard();return null;}
      return this.lastMs=candidate;
    } catch { this._disable();return null; }
  }
  begin() {
    const gl=this.gl,ext=this.ext;
    if(!ext || this.active || this.pending.length>=4)return false;
    try {
      if(gl.isContextLost()){this._disable();return false;}
      // Avoid ending another component's TIME_ELAPSED query.
      if(gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY))return false;
      const q=gl.createQuery();if(!q)return false;
      this.active=q;this.activeInvalid=false;gl.beginQuery(ext.TIME_ELAPSED_EXT,q);
      if(gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)!==q){gl.deleteQuery(q);this.active=null;return false;}
      return true;
    } catch { this._disable();return false; }
  }
  end() {
    if(!this.active)return;
    try {
      if(this.gl.isContextLost()){this._disable();return;}
      if(this.gl.getQuery(this.ext.TIME_ELAPSED_EXT,this.gl.CURRENT_QUERY)!==this.active){this._disable();return;}
      this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
      if(this.gl.getQuery(this.ext.TIME_ELAPSED_EXT,this.gl.CURRENT_QUERY)) {this._disable();return;}
      if(this.activeInvalid)this.gl.deleteQuery(this.active);
      else this.pending.push(this.active);
      this.active=null;this.activeInvalid=false;
    } catch { this._disable(); }
  }
  dispose() { this._disable(); }
}
