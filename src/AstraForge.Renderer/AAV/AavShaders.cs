namespace AstraForge.Renderer
{
    /// <summary>
    /// GLSL 3.30 core shaders for the AAV (AstraForge Adaptive Vision) post chain.
    /// Desktop port of the reconstruction/anticheat technique described in the AAV TЗ.
    /// </summary>
    public static class AavShaders
    {
        // Fullscreen triangle vertex shader (no attributes; uses gl_VertexID).
        public const string FULLSCREEN_VERT = @"
#version 330 core
out vec2 v_UV;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  v_UV = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}";

        // --------------------------------------------------------------------
        // AAV Spatial Reconstruction v0.1
        // Edge-aware upscale + adaptive sharpening + contrast correction with
        // oversharpen protection. Works on the low-res scene color buffer.
        // --------------------------------------------------------------------
        public const string SPATIAL_FRAG = @"
#version 330 core
in vec2 v_UV;
out vec4 fragColor;

uniform sampler2D u_SceneTex;
uniform vec2  u_InputTexel;   // 1/tw, 1/th  (low-res source texel)
uniform float u_Sharpness;    // 0..1 adaptive sharpen amplitude
uniform float u_EdgeAware;    // 0..1 contour preservation strength
uniform float u_Contrast;     // contrast gain (~0.9 .. 1.1)
uniform float u_Deblur;       // 0..1 edge-aligned deblur strength

float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

void main() {
  vec2 uv = v_UV;
  vec3 c = texture(u_SceneTex, uv).rgb;

  // input-resolution neighbourhood for edge-aware reconstruction
  vec3 n = texture(u_SceneTex, uv + vec2(0.0,  u_InputTexel.y)).rgb;
  vec3 s = texture(u_SceneTex, uv + vec2(0.0, -u_InputTexel.y)).rgb;
  vec3 e = texture(u_SceneTex, uv + vec2( u_InputTexel.x, 0.0)).rgb;
  vec3 w = texture(u_SceneTex, uv + vec2(-u_InputTexel.x, 0.0)).rgb;

  // edge-aware weights: favour neighbours with similar luma => preserves contours, reduces bleed
  float lc = luma(c);
  float k = u_EdgeAware * 8.0;
  float wn = exp(-abs(luma(n) - lc) * k);
  float ws = exp(-abs(luma(s) - lc) * k);
  float we = exp(-abs(luma(e) - lc) * k);
  float ww = exp(-abs(luma(w) - lc) * k);
  float wsum = wn + ws + we + ww + 1e-3;

  // blend the most edge-aligned neighbours to sharpen contours (deblur)
  vec3 edgeMix = (n * wn + s * ws + e * we + w * ww) / wsum;
  vec3 recon = mix(c, edgeMix, u_Deblur * 0.5);

  // CAS-style adaptive sharpening with oversharpen protection
  vec3 mn = min(recon, min(min(n, s), min(e, w)));
  vec3 mx = max(recon, max(max(n, s), max(e, w)));
  vec3 amp = clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0);
  vec3 wgt = -mix(vec3(8.0), vec3(2.0), amp) * clamp(u_Sharpness, 0.0, 1.0);
  vec3 sharped = recon + (n + s + e + w) * wgt;
  sharped = sharped / (1.0 + 4.0 * wgt);
  sharped = clamp(sharped, mn, mx);             // never overshoot beyond local neighbourhood

  // gentle contrast correction
  sharped = clamp((sharped - 0.5) * u_Contrast + 0.5, 0.0, 1.0);

  fragColor = vec4(clamp(sharped, 0.0, 1.0), 1.0);
}";

        // --------------------------------------------------------------------
        // AAV Temporal Reconstruction v0.2
        // Reprojects the previous frame using depth + previous/current VP,
        // neighbourhood-clamps history (ghosting reduction) and adaptively
        // weights it against the current frame (disocclusion rejection).
        // --------------------------------------------------------------------
        public const string TEMPORAL_FRAG = @"
#version 330 core
in vec2 v_UV;
out vec4 fragColor;

uniform sampler2D u_Current;   // reconstructed current frame (output res)
uniform sampler2D u_History;   // previous accumulated frame (output res)
uniform sampler2D u_Depth;     // low-res depth (DEPTH_COMPONENT), sampled at uv
uniform mat4 u_InvVP;          // current inverse view-proj
uniform mat4 u_PrevVP;         // previous view-proj
uniform float u_Stability;     // base history weight
uniform vec2  u_Texel;         // output texel

float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

void main() {
  vec3 cur = texture(u_Current, v_UV).rgb;
  float depth = texture(u_Depth, v_UV).r;

  // reproject: current world position -> previous frame clip space
  vec4 clip = vec4(v_UV * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 world = u_InvVP * clip;
  world /= max(world.w, 1e-5);
  vec4 prevClip = u_PrevVP * vec4(world.xyz, 1.0);
  prevClip /= max(prevClip.w, 1e-5);
  vec2 prevUV = prevClip.xy * 0.5 + 0.5;

  // disocclusion / out-of-bounds detection
  float disocc = 0.0;
  if (prevUV.x < 0.0 || prevUV.x > 1.0 || prevUV.y < 0.0 || prevUV.y > 1.0) disocc = 1.0;

  vec3 hist = texture(u_History, clamp(prevUV, 0.0, 1.0)).rgb;

  // 3x3 neighbourhood of current frame for variance clipping (ghosting reduction)
  vec3 mn = cur, mx = cur;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec3 t = texture(u_Current, v_UV + vec2(float(i), float(j)) * u_Texel).rgb;
      mn = min(mn, t);
      mx = max(mx, t);
    }
  }
  hist = clamp(hist, mn, mx);

  // adaptive history weight
  float wHist = u_Stability;
  float lumDiff = abs(luma(cur) - luma(hist));
  wHist *= 1.0 - clamp(lumDiff * 3.0, 0.0, 1.0);   // reject on strong change
  wHist = mix(wHist, 0.0, disocc);                  // drop history on disocclusion
  wHist = clamp(wHist, 0.0, 0.95);

  fragColor = vec4(mix(cur, hist, wHist), 1.0);
}";

        // --------------------------------------------------------------------
        // AAV Sharpen (CAS) — separate optional stage after reconstruction (ТЗ §3)
        // --------------------------------------------------------------------
        public const string CAS_FRAG = @"
#version 330 core
in vec2 v_UV;
out vec4 fragColor;
uniform sampler2D u_SceneTex;
uniform vec2  u_Texel;
uniform float u_Sharpness;
void main() {
  vec3 c = texture(u_SceneTex, v_UV).rgb;
  vec3 n = texture(u_SceneTex, v_UV + vec2(0.0,  u_Texel.y)).rgb;
  vec3 s = texture(u_SceneTex, v_UV + vec2(0.0, -u_Texel.y)).rgb;
  vec3 e = texture(u_SceneTex, v_UV + vec2( u_Texel.x, 0.0)).rgb;
  vec3 w = texture(u_SceneTex, v_UV + vec2(-u_Texel.x, 0.0)).rgb;
  vec3 mn = min(c, min(min(n, s), min(e, w)));
  vec3 mx = max(c, max(max(n, s), max(e, w)));
  vec3 amp = clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0);
  vec3 wgt = -mix(vec3(8.0), vec3(2.0), amp) * clamp(u_Sharpness, 0.0, 1.0);
  vec3 r = c + (n + s + e + w) * wgt;
  r = r / (1.0 + 4.0 * wgt);
  r = clamp(r, mn, mx);
  fragColor = vec4(clamp(r, 0.0, 1.0), 1.0);
}";

        // --------------------------------------------------------------------
        // AAV Output — final tonemap / vignette / gamma (replaces legacy POST_FRAG tail)
        // --------------------------------------------------------------------
        public const string OUTPUT_FRAG = @"
#version 330 core
in vec2 v_UV;
out vec4 fragColor;
uniform sampler2D u_SceneTex;
vec3 acesFilm(vec3 x) {
  float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
void main() {
  vec3 c = texture(u_SceneTex, v_UV).rgb;
  vec3 mapped = acesFilm(c * 0.92);
  float vig = 1.0 - dot(v_UV - 0.5, v_UV - 0.5) * 0.28;
  mapped *= clamp(vig, 0.72, 1.0);
  mapped = pow(mapped, vec3(1.0 / 2.2));
  fragColor = vec4(mapped, 1.0);
}";
    }
}
