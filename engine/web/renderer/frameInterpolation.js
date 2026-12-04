// Experimental screen-space interpolation of two completed, tone-mapped images.
// It uses only a global camera shift, not per-object optical flow or depth.
export const FRAME_INTERPOLATION_VERT = `#version 300 es
precision highp float;
out vec2 uv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
export const FRAME_INTERPOLATION_FRAG = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 fragColor;
uniform sampler2D u_previous;
uniform sampler2D u_current;
uniform vec2 u_cameraMotion;
uniform float u_alpha;
void main() {
  vec2 prevUv = clamp(uv - u_cameraMotion * u_alpha, vec2(0.0), vec2(1.0));
  vec2 currUv = clamp(uv + u_cameraMotion * (1.0-u_alpha), vec2(0.0), vec2(1.0));
  vec3 a = texture(u_previous, prevUv).rgb;
  vec3 b = texture(u_current, currUv).rgb;
  // Hard disocclusions / moving objects have no reliable motion vector. Prefer
  // the nearer endpoint instead of a long, low-contrast ghost trail.
  float disagreement = max(max(abs(a.r-b.r),abs(a.g-b.g)),abs(a.b-b.b));
  vec3 mixed = mix(a,b,u_alpha);
  vec3 nearest = u_alpha < 0.5 ? a : b;
  fragColor = vec4(mix(mixed, nearest, smoothstep(0.12, 0.32, disagreement)),1.0);
}`;

export class FrameInterpolation {
  constructor(gl, shader, vao) {
    this.gl=gl;this.shader=shader;this.vao=vao;
    this.textures=[];this.width=0;this.height=0;this.current=0;this.count=0;this.ready=false;
    this.motionX=0;this.motionY=0;
  }
  reset() { this.count=0;this.ready=false; }
  destroy() {
    for(const texture of this.textures)this.gl.deleteTexture(texture);
    this.textures=[];this.width=0;this.height=0;this.reset();
  }
  ensure(w,h) {
    if(this.textures.length===2 && this.width===w && this.height===h)return;
    this.destroy();const gl=this.gl;this.width=w;this.height=h;
    for(let i=0;i<2;i++) {
      const tex=gl.createTexture();if(!tex){this.destroy();throw Error('Не удалось создать буфер кадров');}
      this.textures.push(tex);gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    }
  }
  capture(w,h,historyValid,dx,dy) {
    this.ensure(w,h);if(!historyValid)this.reset();
    const gl=this.gl;this.current=1-this.current;
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.textures[this.current]);
    gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,0,0,w,h);
    this.count=Math.min(2,this.count+1);
    this.motionX=dx;this.motionY=dy;
    // Large camera cuts are not safely interpolated.
    this.ready=this.count>=2 && Math.hypot(dx,dy)<0.055;
  }
  present(alpha) {
    if(!this.ready)return false;
    const gl=this.gl,s=this.shader;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,this.width,this.height);
    gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);
    s.use(gl);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.textures[1-this.current]);s.setInt(gl,'u_previous',0);
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,this.textures[this.current]);s.setInt(gl,'u_current',1);
    s.setVec2(gl,'u_cameraMotion',this.motionX,this.motionY);s.setFloat(gl,'u_alpha',Math.max(0,Math.min(1,alpha)));
    gl.bindVertexArray(this.vao);gl.drawArrays(gl.TRIANGLES,0,3);gl.bindVertexArray(null);
    return true;
  }
}
