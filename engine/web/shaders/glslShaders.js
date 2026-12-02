/**
 * AstraForge 3D Mobile Engine — GLSL ES 3.00 Shaders (WebGL2 & OpenGL ES 3.0 compatible)
 */

export const SKY_VERT = `#version 300 es
precision highp float;
out vec2 v_UV;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  v_UV = pos;
  gl_Position = vec4(pos, 0.9999, 1.0);
}`;

export const SKY_FRAG = `#version 300 es
precision highp float;
in vec2 v_UV;
out vec4 fragColor;
uniform mat4 u_InvVP;
uniform vec3 u_CamPos;
uniform vec3 u_SunDir;

vec3 evalSky(vec3 rd) {
  float y = clamp(rd.y, -1.0, 1.0);
  vec3 zenith = vec3(0.055, 0.135, 0.34);
  vec3 horizon = vec3(0.42, 0.62, 0.86);
  vec3 nadir = vec3(0.05, 0.06, 0.09);
  vec3 col = (y >= 0.0) ? mix(horizon, zenith, pow(y, 0.55)) : mix(horizon * 0.55, nadir, pow(-y, 0.45));
  float sunAmt = max(dot(rd, u_SunDir), 0.0);
  col += vec3(1.0, 0.72, 0.38) * pow(sunAmt, 8.0) * 0.38;
  col += vec3(1.0, 0.94, 0.82) * pow(sunAmt, 380.0) * 3.2;
  return col;
}

void main() {
  vec4 farH = u_InvVP * vec4(v_UV, 1.0, 1.0);
  vec3 worldP = farH.xyz / max(1e-5, farH.w);
  vec3 rd = normalize(worldP - u_CamPos);
  fragColor = vec4(evalSky(rd), 1.0);
}`;

export const PBR_LITERAY_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_Position;
layout(location = 1) in vec3 a_Normal;
layout(location = 2) in vec2 a_TexCoord;

uniform mat4 u_MVP;
uniform mat4 u_Model;

out vec3 v_WorldPos;
out vec3 v_LocalPos;
out vec3 v_WorldNormal;
out vec2 v_UV;

void main() {
  vec4 wp = u_Model * vec4(a_Position, 1.0);
  v_WorldPos = wp.xyz;
  v_LocalPos = a_Position;
  v_WorldNormal = normalize(mat3(u_Model) * a_Normal);
  v_UV = a_TexCoord;
  gl_Position = u_MVP * vec4(a_Position, 1.0);
}`;

export const PBR_LITERAY_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec3 v_WorldPos;
in vec3 v_LocalPos;
in vec3 v_WorldNormal;
in vec2 v_UV;
out vec4 fragColor;

uniform vec3 u_CamPos;
uniform vec3 u_SunDir;
uniform float u_FloorY;
uniform float u_Time;

uniform vec3 u_Albedo;
uniform float u_Metallic;
uniform float u_Roughness;
uniform float u_Transmission;
uniform float u_IOR;
uniform float u_Clearcoat;
uniform vec3 u_Emissive;
uniform int u_PatternType;
uniform int u_CurrentEntityId;

uniform int u_LiteRayEnabled;
uniform int u_HyperOptEnabled;
uniform int u_NanoGIEnabled;
uniform int u_MicroShadowEnabled;
uniform int u_ProxyCount;
uniform vec4 u_ProxyPosRad[16];
uniform vec4 u_ProxyColorMeta[16];

const float PI = 3.14159265359;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3D(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i + vec3(0,0,0));
  float n100 = hash31(i + vec3(1,0,0));
  float n010 = hash31(i + vec3(0,1,0));
  float n110 = hash31(i + vec3(1,1,0));
  float n001 = hash31(i + vec3(0,0,1));
  float n101 = hash31(i + vec3(1,0,1));
  float n011 = hash31(i + vec3(0,1,1));
  float n111 = hash31(i + vec3(1,1,1));
  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
             mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}

vec3 evalSkyEnv(vec3 rd) {
  float y = clamp(rd.y, -1.0, 1.0);
  vec3 zenith = vec3(0.055, 0.14, 0.36);
  vec3 horizon = vec3(0.45, 0.65, 0.88);
  vec3 ground = vec3(0.09, 0.10, 0.13);
  vec3 c = (y >= 0.0) ? mix(horizon, zenith, pow(y, 0.55)) : mix(horizon * 0.45, ground, pow(-y, 0.5));
  float sunAmt = max(dot(rd, u_SunDir), 0.0);
  c += vec3(1.0, 0.74, 0.40) * pow(sunAmt, 10.0) * 0.42;
  c += vec3(1.0, 0.95, 0.84) * pow(sunAmt, 320.0) * 2.8;
  return c;
}

float traceSoftShadow(vec3 ro, vec3 rd, int ignoreId) {
  if (u_MicroShadowEnabled == 0) return 1.0;
  float shadow = 1.0;
  for (int i = 0; i < 16; i++) {
    if (i >= u_ProxyCount) break;
    int pid = int(u_ProxyColorMeta[i].w + 0.5);
    if (pid == ignoreId) continue;
    vec3 oc = u_ProxyPosRad[i].xyz - ro;
    float r = u_ProxyPosRad[i].w;
    float proj = dot(oc, rd);
    if (proj <= 0.0) continue;
    float d2 = dot(oc, oc) - proj * proj;
    float r2 = r * r;
    if (d2 < r2) {
      shadow = min(shadow, 0.12);
    } else {
      float penumbra = clamp((sqrt(d2) - r) * 5.5 / max(0.35, proj), 0.0, 1.0);
      shadow = min(shadow, mix(0.16, 1.0, penumbra));
    }
  }
  return shadow;
}

vec3 evalStudioFloorColor(vec3 p) {
  vec2 g = floor(p.xz * 1.5);
  float chk = mod(g.x + g.y, 2.0);
  vec3 base = mix(vec3(0.16, 0.18, 0.23), vec3(0.30, 0.34, 0.41), chk);
  vec2 gridLine = abs(fract(p.xz * 1.5 - 0.5) - 0.5) / 0.03;
  float line = 1.0 - clamp(min(gridLine.x, gridLine.y), 0.0, 1.0);
  base = mix(base, vec3(0.28, 0.58, 0.92), line * 0.28);
  float radialFade = clamp(1.0 - length(p.xz) / 8.5, 0.0, 1.0);
  float sh = traceSoftShadow(p + vec3(0.0, 0.015, 0.0), u_SunDir, -999);
  vec3 lit = base * (0.35 + 0.75 * max(u_SunDir.y, 0.15) * sh);
  return mix(vec3(0.12, 0.16, 0.24), lit, radialFade);
}

vec3 traceLiteRay(vec3 ro, vec3 rd, float rough) {
  vec3 skyCol = evalSkyEnv(rd);
  if (u_LiteRayEnabled == 0) {
    return mix(skyCol, vec3(0.22, 0.28, 0.38), rough * 0.65);
  }
  if (u_HyperOptEnabled == 1 && rough > 0.58) {
    return mix(skyCol, vec3(0.22, 0.28, 0.38), 0.55);
  }

  float bestT = 1e20;
  vec3 hitColor = skyCol;

  for (int i = 0; i < 16; i++) {
    if (i >= u_ProxyCount) break;
    int pid = int(u_ProxyColorMeta[i].w + 0.5);
    if (pid == u_CurrentEntityId) continue;
    vec3 center = u_ProxyPosRad[i].xyz;
    float rad = u_ProxyPosRad[i].w;
    vec3 oc = ro - center;
    float b = dot(oc, rd);
    float c = dot(oc, oc) - rad * rad;
    float disc = b * b - c;
    if (disc > 0.0) {
      float t = -b - sqrt(disc);
      if (t > 0.015 && t < bestT) {
        bestT = t;
        vec3 hp = ro + rd * t;
        vec3 hn = normalize(hp - center);
        vec3 pAlbedo = u_ProxyColorMeta[i].rgb;
        float ndl = max(dot(hn, u_SunDir), 0.0);
        vec3 hVec = normalize(u_SunDir - rd);
        float spec = pow(max(dot(hn, hVec), 0.0), 48.0);
        hitColor = pAlbedo * (0.28 + 0.85 * ndl) + vec3(1.0, 0.96, 0.9) * spec * 0.55;
      }
    }
  }

  if (rd.y < -0.002 && u_CurrentEntityId != -100) {
    float tFloor = (u_FloorY - ro.y) / rd.y;
    if (tFloor > 0.015 && tFloor < bestT && tFloor < 20.0) {
      bestT = tFloor;
      hitColor = evalStudioFloorColor(ro + rd * tFloor);
    }
  }

  vec3 blurredEnv = evalSkyEnv(normalize(mix(rd, vec3(0.0, 1.0, 0.0), rough * 0.5))) * 0.78;
  return mix(hitColor, blurredEnv, clamp(rough * 1.25, 0.0, 0.92));
}

float distGGX(vec3 N, vec3 H, float rough) {
  float a = rough * rough;
  float a2 = a * a;
  float NdotH = max(dot(N, H), 0.0);
  float denom = (NdotH * NdotH * (a2 - 1.0) + 1.0);
  return a2 / max(PI * denom * denom, 1e-5);
}

float geomSchlickGGX(float NdotV, float rough) {
  float r = rough + 1.0;
  float k = (r * r) / 8.0;
  return NdotV / max(NdotV * (1.0 - k) + k, 1e-5);
}

vec3 fresnelSchlickRoughness(float cosTheta, vec3 F0, float rough) {
  return F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

void main() {
  vec3 N = normalize(v_WorldNormal);
  vec3 V = normalize(u_CamPos - v_WorldPos);
  float NdotV = max(dot(N, V), 0.001);

  vec3 baseColor = u_Albedo;
  float rough = clamp(u_Roughness, 0.02, 1.0);
  float metal = clamp(u_Metallic, 0.0, 1.0);

  if (u_PatternType == 1) {
    vec2 g = floor(v_WorldPos.xz * 1.5);
    float chk = mod(g.x + g.y, 2.0);
    baseColor = mix(vec3(0.15, 0.17, 0.22), vec3(0.28, 0.32, 0.39), chk);
    vec2 gridLine = abs(fract(v_WorldPos.xz * 1.5 - 0.5) - 0.5) / 0.028;
    float line = 1.0 - clamp(min(gridLine.x, gridLine.y), 0.0, 1.0);
    baseColor = mix(baseColor, vec3(0.24, 0.56, 0.95), line * 0.34);
    float edgeFade = clamp(1.0 - length(v_WorldPos.xz) / 8.2, 0.0, 1.0);
    rough = mix(0.65, rough, edgeFade);
  } else if (u_PatternType == 2) {
    float n = noise3D(v_LocalPos * 4.2) + 0.5 * noise3D(v_LocalPos * 8.6);
    float vein = pow(1.0 - abs(sin((v_LocalPos.x + v_LocalPos.y * 0.7) * 7.5 + n * 4.5)), 5.0);
    baseColor = mix(baseColor, vec3(0.18, 0.22, 0.29), clamp(vein, 0.0, 0.85));
  } else if (u_PatternType == 3) {
    float groove = sin(v_LocalPos.y * 95.0 + noise3D(v_LocalPos * 18.0) * 2.0) * 0.03;
    rough = clamp(rough + groove, 0.03, 0.45);
  } else if (u_PatternType == 4) {
    float phase = NdotV * 6.2831 + u_Time * 1.2;
    vec3 irid = 0.55 + 0.45 * cos(phase + vec3(0.0, 2.094, 4.188));
    baseColor = mix(baseColor, irid, 0.78);
  } else if (u_PatternType == 5) {
    vec2 cg = abs(fract(v_UV * 12.0 - 0.5) - 0.5) / 0.06;
    float gl = 1.0 - clamp(min(cg.x, cg.y), 0.0, 1.0);
    baseColor = mix(vec3(0.05, 0.08, 0.12), u_Albedo, gl);
  } else if (u_PatternType == 6) {
    float w1 = sin(v_WorldPos.x * 4.5 + u_Time * 2.6) * cos(v_WorldPos.z * 4.2 - u_Time * 2.1);
    N = normalize(N + vec3(w1 * 0.09, 0.0, -w1 * 0.09));
  }

  vec3 L = normalize(u_SunDir);
  vec3 H = normalize(V + L);
  float NdotL = max(dot(N, L), 0.0);

  vec3 F0 = mix(vec3(0.04), baseColor, metal);
  float ndf = distGGX(N, H, rough);
  float g = geomSchlickGGX(NdotV, rough) * geomSchlickGGX(NdotL, rough);
  vec3 F = fresnelSchlickRoughness(max(dot(H, V), 0.0), F0, rough);

  vec3 specDirect = (ndf * g * F) / max(4.0 * NdotV * NdotL, 0.001);
  vec3 kD = (vec3(1.0) - F) * (1.0 - metal) * (1.0 - u_Transmission);

  float shadow = traceSoftShadow(v_WorldPos + N * 0.025, L, u_CurrentEntityId);
  vec3 sunRadiance = vec3(2.55, 2.42, 2.25) * shadow;
  vec3 directLo = (kD * baseColor / PI + specDirect) * sunRadiance * NdotL;

  vec3 R = reflect(-V, N);
  vec3 F_env = fresnelSchlickRoughness(NdotV, F0, rough);
  vec3 reflCol = traceLiteRay(v_WorldPos + N * 0.025, R, rough);

  vec3 ambientGI;
  if (u_NanoGIEnabled == 1) {
    float hemi = N.y * 0.5 + 0.5;
    vec3 skyIrr = mix(vec3(0.16, 0.19, 0.25), vec3(0.38, 0.52, 0.78), hemi);
    float floorProx = clamp(1.0 - (v_WorldPos.y - u_FloorY) * 0.55, 0.0, 1.0);
    skyIrr += vec3(0.08, 0.12, 0.18) * floorProx * max(-N.y, 0.0);
    ambientGI = kD * baseColor * skyIrr;
  } else {
    ambientGI = kD * baseColor * vec3(0.20);
  }

  float contactAO = 1.0;
  if (u_CurrentEntityId != -100) {
    float hAbove = max(0.0, v_WorldPos.y - u_FloorY);
    contactAO = mix(0.55, 1.0, clamp(hAbove * 1.8 + N.y * 0.35 + 0.35, 0.0, 1.0));
  }

  vec3 color;
  if (u_Transmission > 0.05) {
    float eta = 1.0 / max(1.05, u_IOR);
    vec3 T_g = refract(-V, N, eta);
    if (length(T_g) < 0.01) T_g = R;
    vec3 refrCol = traceLiteRay(v_WorldPos - N * 0.03, normalize(T_g), rough * 0.5);
    if (u_HyperOptEnabled == 0 && u_LiteRayEnabled == 1) {
      vec3 T_r = refract(-V, N, eta * 0.985);
      vec3 T_b = refract(-V, N, eta * 1.015);
      refrCol.r = traceLiteRay(v_WorldPos - N * 0.03, normalize(T_r), rough * 0.5).r;
      refrCol.b = traceLiteRay(v_WorldPos - N * 0.03, normalize(T_b), rough * 0.5).b;
    }
    vec3 glassFresnel = vec3(0.05) + 0.95 * pow(clamp(1.0 - NdotV, 0.0, 1.0), 4.2);
    color = mix(refrCol * baseColor, reflCol, glassFresnel) + specDirect * sunRadiance * NdotL;
  } else {
    vec3 specIBL = reflCol * F_env;
    if (u_Clearcoat > 0.01 && (u_HyperOptEnabled == 0 || NdotV > 0.25)) {
      float ccF = 0.04 + 0.96 * pow(1.0 - NdotV, 5.0);
      specIBL += reflCol * ccF * u_Clearcoat * 0.28;
    }
    color = (ambientGI + specIBL) * contactAO + directLo;
  }

  color += u_Emissive;
  float camDist = length(v_WorldPos - u_CamPos);
  float fog = clamp((camDist - 7.5) / 9.0, 0.0, 1.0);
  color = mix(color, evalSkyEnv(normalize(v_WorldPos - u_CamPos)), fog * 0.65);

  float alpha = (u_PatternType == 6) ? 0.58 : 1.0;
  fragColor = vec4(max(color, vec3(0.0)), alpha);
}`;

export const POST_CAS_VERT = `#version 300 es
precision highp float;
out vec2 v_UV;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  v_UV = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}`;

export const POST_CAS_FRAG = `#version 300 es
precision highp float;
in vec2 v_UV;
out vec4 fragColor;
uniform sampler2D u_SceneTex;
uniform vec2 u_TexelSize;
uniform float u_Sharpness;

vec3 acesFilmic(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec3 c = texture(u_SceneTex, v_UV).rgb;
  if (u_Sharpness > 0.01) {
    vec3 n = texture(u_SceneTex, v_UV + vec2(0.0, u_TexelSize.y)).rgb;
    vec3 s = texture(u_SceneTex, v_UV - vec2(0.0, u_TexelSize.y)).rgb;
    vec3 e = texture(u_SceneTex, v_UV + vec2(u_TexelSize.x, 0.0)).rgb;
    vec3 w = texture(u_SceneTex, v_UV - vec2(u_TexelSize.x, 0.0)).rgb;
    vec3 mn = min(c, min(min(n, s), min(e, w)));
    vec3 mx = max(c, max(max(n, s), max(e, w)));
    vec3 amp = clamp(min(mn, 1.0 - mx) / max(mx, 1e-4), 0.0, 1.0);
    vec3 weight = -amp * (0.125 + 0.12 * u_Sharpness);
    c = clamp((c + (n + s + e + w) * weight) / (1.0 + 4.0 * weight), 0.0, 4.0);
  }
  vec2 d = v_UV - 0.5;
  c *= 1.0 - dot(d, d) * 0.22;
  c = pow(acesFilmic(c), vec3(1.0 / 2.2));
  fragColor = vec4(c, 1.0);
}`;

export const WIRE_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_Position;
uniform mat4 u_MVP;
void main() {
  gl_Position = u_MVP * vec4(a_Position, 1.0);
}`;

export const WIRE_FRAG = `#version 300 es
precision highp float;
uniform vec3 u_WireColor;
out vec4 fragColor;
void main() {
  fragColor = vec4(u_WireColor, 0.85);
}`;
