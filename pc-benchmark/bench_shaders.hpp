#pragma once

namespace AstraPCShaders {

static const char* SKY_VERT = R"GLSL(#version 330 core
out vec2 v_UV;
void main() {
  vec2 uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  v_UV = uv * 2.0 - 1.0;
  gl_Position = vec4(v_UV, 0.9999, 1.0);
}
)GLSL";

static const char* SKY_FRAG = R"GLSL(#version 330 core
in vec2 v_UV;
out vec4 fragColor;
uniform mat4 u_InvVP;
uniform vec3 u_CamPos;
uniform vec3 u_SunDir;
uniform float u_Time;
uniform vec2 u_JitterOffset;
uniform vec4 u_FlashColorInt;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbmClouds(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  for (int i = 0; i < 4; i++) {
    v += a * noise2(p);
    p = p * 2.05;
    a *= 0.5;
  }
  return v;
}

vec3 evalRichSky(vec3 rd) {
  vec3 L = normalize(u_SunDir);
  float y = clamp(rd.y, -1.0, 1.0);
  float nightFactor = clamp(-L.y * 3.5, 0.0, 1.0);
  float sunElev = clamp(L.y, 0.0, 1.0);
  float golden = pow(1.0 - clamp(L.y, 0.02, 1.0), 2.2) * (1.0 - nightFactor);

  vec3 dayZenith = mix(vec3(0.030, 0.098, 0.285), vec3(0.045, 0.075, 0.19), golden * 0.65);
  vec3 dayHoriz  = mix(vec3(0.40, 0.58, 0.80), vec3(0.85, 0.48, 0.24), golden * 0.85);
  vec3 nightZenith = vec3(0.005, 0.010, 0.028);
  vec3 nightHoriz  = vec3(0.022, 0.038, 0.078);

  vec3 zenith = mix(dayZenith, nightZenith, nightFactor);
  vec3 horizonBase = mix(dayHoriz, nightHoriz, nightFactor);
  vec3 nadir = mix(vec3(0.045, 0.052, 0.068), vec3(0.008, 0.012, 0.022), nightFactor);

  vec3 col = (y >= 0.0)
    ? mix(horizonBase, zenith, pow(max(y, 0.0), 0.46))
    : mix(horizonBase * 0.48, nadir, pow(-y, 0.45));

  // Crisp Night Stars + Nebula glow when sun sets!
  if (nightFactor > 0.05 && y > 0.02) {
    vec2 starUV = rd.xz / (y + 0.35) * 95.0;
    vec2 cell = floor(starUV);
    vec2 f = fract(starUV) - 0.5;
    float rnd = hash21(cell);
    if (rnd > 0.965) {
      float twinkle = 0.65 + 0.35 * sin(u_Time * 4.0 + rnd * 60.0);
      float star = exp(-dot(f, f) * 42.0) * twinkle * smoothstep(0.02, 0.25, y);
      vec3 starCol = mix(vec3(0.75, 0.88, 1.0), vec3(1.0, 0.88, 0.72), fract(rnd * 17.3));
      col += starCol * star * 2.2 * nightFactor;
    }
    // Subtle Aurora / Cyber Milky-Way ribbon
    float aurora = sin(rd.x * 4.5 + u_Time * 0.35 + noise2(rd.xz * 3.0) * 2.5) * 0.5 + 0.5;
    col += mix(vec3(0.02, 0.22, 0.18), vec3(0.14, 0.05, 0.26), rd.z * 0.5 + 0.5)
         * pow(aurora, 3.0) * y * 0.35 * nightFactor;
  }

  // Physical Henyey-Greenstein Mie Solar Aureole
  float cosTheta = dot(rd, L);
  float sunAmt = max(cosTheta, 0.0);
  float g = 0.76;
  float mie = (1.0 - g * g) / (12.56637 * pow(max(0.04, 1.0 + g * g - 2.0 * g * cosTheta), 1.5));
  vec3 sunTint = mix(vec3(1.0, 0.93, 0.84), vec3(1.0, 0.54, 0.22), golden);
  col += sunTint * min(mie, 3.2) * 0.42 * smoothstep(-0.08, 0.15, y) * (1.0 - nightFactor * 0.92);

  // Self-Shadowed Volumetric Cumulus Clouds (Beer-Powder Law)
  if (y > 0.025) {
    vec2 cUV = (rd.xz / (y + 0.17)) * 0.40 + vec2(u_Time * 0.010, -u_Time * 0.007);
    float cDensity = smoothstep(0.48, 0.80, fbmClouds(cUV));
    if (cDensity > 0.005) {
      float dSun = smoothstep(0.48, 0.80, fbmClouds(cUV + L.xz * 0.085));
      float shadowTrans = exp(-max(0.0, dSun - cDensity * 0.30) * 3.4);
      float powder = 1.0 - exp(-cDensity * 2.6) * 0.45;
      float forwardSilver = pow(sunAmt, 8.0) * 0.75 * shadowTrans * (1.0 - nightFactor);
      vec3 cloudShadowCol = mix(mix(vec3(0.32, 0.41, 0.54), vec3(0.48, 0.36, 0.34), golden * 0.7), vec3(0.03, 0.045, 0.08), nightFactor);
      vec3 cloudSunCol = mix(sunTint * 1.34, vec3(0.08, 0.14, 0.26), nightFactor);
      vec3 cloudLit = mix(cloudShadowCol, cloudSunCol, clamp(shadowTrans * powder * (0.35 + 0.65 * sunElev) + forwardSilver, 0.0, 1.15));
      col = mix(col, cloudLit, cDensity * smoothstep(0.025, 0.20, y) * 0.84);
    }
  }

  // Crisp Physical Solar Disc (or Cool Full Moon at night!)
  if (nightFactor < 0.85) {
    col += sunTint * pow(sunAmt, 1400.0) * 11.5 * smoothstep(-0.02, 0.04, y) * (1.0 - nightFactor);
  } else {
    float moonAmt = max(dot(rd, normalize(vec3(-L.x, abs(L.y) + 0.35, -L.z))), 0.0);
    col += vec3(0.75, 0.86, 1.0) * pow(moonAmt, 1800.0) * 4.5 * smoothstep(0.0, 0.06, y);
  }

  col += u_FlashColorInt.rgb * min(1.2, u_FlashColorInt.w * 0.042) * (1.0 - abs(y) * 0.5);
  return col;
}

void main() {
  vec2 ndc = v_UV - u_JitterOffset;
  vec4 farH = u_InvVP * vec4(ndc, 1.0, 1.0);
  vec3 worldP = farH.xyz / max(1e-5, farH.w);
  vec3 rd = normalize(worldP - u_CamPos);
  fragColor = vec4(evalRichSky(rd), 1.0);
}
)GLSL";

static const char* PBR_LITERAY_VERT = R"GLSL(#version 330 core
layout(location = 0) in vec3 a_Position;
layout(location = 1) in vec3 a_Normal;
layout(location = 2) in vec2 a_UV;

uniform mat4 u_Model;
uniform mat4 u_VP;
uniform vec2 u_JitterOffset;

out vec3 v_WorldPos;
out vec3 v_WorldNormal;
out vec3 v_LocalPos;
out vec2 v_UV;

void main() {
  vec4 wp = u_Model * vec4(a_Position, 1.0);
  v_WorldPos = wp.xyz;
  v_LocalPos = a_Position;
  v_WorldNormal = normalize(transpose(inverse(mat3(u_Model))) * a_Normal);
  v_UV = a_UV;
  vec4 clip = u_VP * wp;
  clip.xy += u_JitterOffset * clip.w;
  gl_Position = clip;
}
)GLSL";

static const char* PBR_LITERAY_FRAG = R"GLSL(#version 330 core
in vec3 v_WorldPos;
in vec3 v_WorldNormal;
in vec3 v_LocalPos;
in vec2 v_UV;
out vec4 fragColor;

uniform vec3 u_CamPos;
uniform vec3 u_SunDir;
uniform float u_Time;
uniform mat4 u_VP;

uniform vec3 u_Albedo;
uniform float u_Metallic;
uniform float u_Roughness;
uniform float u_Clearcoat;
uniform vec3 u_Emissive;
uniform float u_Transmission;
uniform float u_IOR;
uniform float u_DispersionStrength;
uniform int u_PatternType;
uniform int u_FloorPattern;
uniform int u_CurrentEntityId;
uniform int u_LiteRayEnabled;
uniform int u_NanoGIEnabled;

uniform int u_UseAlbedoMap;
uniform int u_ProjectGltfMaterial;
uniform sampler2D u_AlbedoMap;
uniform float u_TexDetailScale;
uniform float u_TexEmissiveBoost;

uniform int u_UseBackdropRefraction;
uniform sampler2D u_BackdropTex;

uniform vec4 u_FlashPosRad;
uniform vec4 u_FlashColorInt;

uniform int u_WaterEnabled;
uniform float u_WaterLevel;
uniform float u_FloorY;

uniform int u_ProxyCount;
uniform vec4 u_ProxyPosRad[12];
uniform vec4 u_ProxyColorMeta[12];

const float PI = 3.14159265359;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise2p(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x), mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x), mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}

vec3 evalFloorSurfaceColor(vec2 xz, int pat) {
  if (pat == 6) {
    float road1 = min(abs(xz.x), abs(xz.y));
    float ringRoad = abs(length(xz) - 11.5);
    float isStone = 1.0 - smoothstep(0.95, 1.25, min(road1, ringRoad));
    float gv = noise2p(xz * 1.6);
    return mix(mix(vec3(0.11, 0.36, 0.12), vec3(0.24, 0.49, 0.17), gv), vec3(0.52, 0.50, 0.46), isStone);
  } else if (pat == 7) {
    float ax = abs(xz.x), az = abs(xz.y);
    float dX = min(ax, min(abs(ax - 10.5), abs(ax - 19.5)));
    float dZ = min(az, min(abs(az - 10.5), abs(az - 19.5)));
    float isRoadX = 1.0 - smoothstep(1.60, 1.68, dX);
    float isRoadZ = 1.0 - smoothstep(1.60, 1.68, dZ);
    float isRoad = max(isRoadX, isRoadZ);
    float dashX = isRoadX * (1.0 - isRoadZ) * (1.0 - smoothstep(0.04, 0.07, dX)) * step(0.45, fract(xz.y * 0.45));
    float dashZ = isRoadZ * (1.0 - isRoadX) * (1.0 - smoothstep(0.04, 0.07, dZ)) * step(0.45, fract(xz.x * 0.45));
    vec3 col = mix(vec3(0.36, 0.37, 0.40), vec3(0.085, 0.092, 0.11), isRoad);
    return mix(col, vec3(0.86, 0.84, 0.76), clamp(dashX + dashZ, 0.0, 1.0));
  }
  vec2 tileUV = fract(xz * 0.5);
  float tileVar = hash21(floor(xz * 0.5));
  vec2 edgeDist = min(tileUV, 1.0 - tileUV);
  float groove = smoothstep(0.0, 0.022, min(edgeDist.x, edgeDist.y));
  return mix(vec3(0.24, 0.25, 0.27), vec3(0.35, 0.36, 0.38), tileVar) * mix(0.45, 1.0, groove);
}

vec3 evalEnvironment(vec3 rd, float rough) {
  vec3 L = normalize(u_SunDir);
  float y = clamp(rd.y, -1.0, 1.0);
  float nightF = clamp(-L.y * 3.5, 0.0, 1.0);
  float sunElev = clamp(L.y, 0.02, 1.0);
  float golden = pow(1.0 - sunElev, 2.2) * (1.0 - nightF);
  vec3 zenith = mix(mix(vec3(0.030, 0.098, 0.285), vec3(0.045, 0.075, 0.19), golden * 0.65), vec3(0.008, 0.016, 0.04), nightF);
  vec3 horizon = mix(mix(vec3(0.40, 0.58, 0.80), vec3(0.85, 0.48, 0.24), golden * 0.85), vec3(0.03, 0.05, 0.10), nightF);
  vec3 groundBounce = mix(mix(vec3(0.09, 0.095, 0.11), vec3(0.22, 0.19, 0.16), sunElev), vec3(0.02, 0.025, 0.04), nightF);
  vec3 blurryEnv = mix(groundBounce, mix(horizon * 0.76, zenith, 0.46), y * 0.5 + 0.5);
  if (rough > 0.62) return blurryEnv;

  vec3 sharpEnv = (y >= 0.0) ? mix(horizon, zenith, pow(max(y, 0.0), 0.46)) : mix(horizon * 0.46, groundBounce, pow(-y, 0.48));
  if (y > 0.035 && rough < 0.36) {
    vec2 cUV = (rd.xz / (y + 0.17)) * 0.40 + vec2(u_Time * 0.010, -u_Time * 0.007);
    float cN = noise2p(cUV * 2.4) * 0.65 + noise2p(cUV * 5.0 + vec2(1.7)) * 0.35;
    vec3 cCol = mix(vec3(1.05, 1.02, 0.98), vec3(0.08, 0.12, 0.22), nightF);
    sharpEnv = mix(sharpEnv, cCol, smoothstep(0.50, 0.79, cN) * (1.0 - rough * 2.4) * 0.72);
  }

  vec3 env = mix(sharpEnv, blurryEnv, smoothstep(0.04, 0.58, rough));
  float omr = clamp(1.0 - rough, 0.0, 1.0);
  float gloss = omr * omr * omr;
  float sunAmt = max(dot(rd, L), 0.0);
  if (sunAmt > 0.02 && nightF < 0.9) {
    vec3 sunTint = mix(vec3(1.25, 1.14, 0.98), vec3(1.35, 0.74, 0.34), golden);
    env += sunTint * pow(sunAmt, mix(5.0, 520.0, gloss)) * (0.12 + 3.6 * gloss) * (1.0 - nightF);
  }
  return env;
}

vec2 envBRDFApprox(float rough, float NdotV) {
  const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022);
  const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);
  vec4 r = rough * c0 + c1;
  float a004 = min(r.x * r.x, exp2(-9.28 * NdotV)) * r.x + r.y;
  return vec2(-1.04, 1.04) * a004 + r.zw;
}

float computeSoftShadow(vec3 worldPos, vec3 L) {
  float shadow = 1.0;
  for (int i = 0; i < 12; i++) {
    if (i >= u_ProxyCount) break;
    if (int(u_ProxyColorMeta[i].w + 0.5) == u_CurrentEntityId) continue;
    vec3 oc = u_ProxyPosRad[i].xyz - worldPos;
    float tProj = dot(oc, L);
    if (tProj > 0.0) {
      vec3 closest = oc - L * tProj;
      float rad = u_ProxyPosRad[i].w;
      float pSoft = rad * (0.50 + 0.14 * min(tProj, 6.0));
      float penumbra = smoothstep(rad * 0.60, rad + pSoft, length(closest));
      shadow = min(shadow, mix(0.10, 1.0, penumbra));
    }
  }
  return shadow;
}

vec3 traceLiteRay(vec3 ro, vec3 rd, float rough) {
  vec3 env = evalEnvironment(rd, rough);
  if (u_LiteRayEnabled == 0 || rough > 0.58) return env;
  float minT = 1e6;
  vec3 hitCol = env;
  bool hit = false;

  if (u_WaterEnabled == 1 && rd.y < -0.004 && ro.y > u_WaterLevel) {
    float tw = (u_WaterLevel - ro.y) / rd.y;
    if (tw > 0.02 && tw < 52.0) {
      vec2 wp = ro.xz + rd.xz * tw;
      if (max(abs(wp.x), abs(wp.y)) < 36.0) {
        minT = tw; hit = true;
        hitCol = mix(vec3(0.03, 0.24, 0.36), env, 0.62);
      }
    }
  }
  if (!hit && rd.y < -0.004 && u_CurrentEntityId != -100) {
    float tf = (u_FloorY - ro.y) / rd.y;
    if (tf > 0.02 && tf < 48.0) {
      vec2 fp = ro.xz + rd.xz * tf;
      if (max(abs(fp.x), abs(fp.y)) < 36.0) {
        minT = tf; hit = true;
        float distFade = exp(-tf * 0.048);
        hitCol = mix(env, evalFloorSurfaceColor(fp, u_FloorPattern) * 0.95, distFade * (1.0 - rough));
      }
    }
  }
  for (int i = 0; i < 12; i++) {
    if (i >= u_ProxyCount) break;
    if (int(u_ProxyColorMeta[i].w + 0.5) == u_CurrentEntityId) continue;
    vec3 oc = ro - u_ProxyPosRad[i].xyz;
    float rad = u_ProxyPosRad[i].w;
    float b = dot(oc, rd);
    float c = dot(oc, oc) - rad * rad;
    float disc = b * b - c;
    if (disc > 0.0) {
      float t = -b - sqrt(disc);
      if (t > 0.03 && t < minT) {
        minT = t; hit = true;
        vec3 hp = ro + rd * t;
        vec3 hn = normalize(hp - u_ProxyPosRad[i].xyz);
        float nl = max(dot(hn, normalize(u_SunDir)), 0.0);
        hitCol = u_ProxyColorMeta[i].rgb * (0.24 + 0.95 * nl) + evalEnvironment(reflect(rd, hn), 0.22) * 0.28;
      }
    }
  }
  return hit ? mix(hitCol, env, clamp(rough * 1.5, 0.0, 1.0)) : env;
}

void main() {
  vec3 geomN = normalize(v_WorldNormal);
  if (u_ProjectGltfMaterial == 1 && !gl_FrontFacing) geomN = -geomN;
  vec3 N = geomN;
  vec3 V = normalize(u_CamPos - v_WorldPos);
  vec3 L = normalize(u_SunDir);

  vec3 baseColor = u_Albedo;
  float rough = clamp(u_Roughness, 0.02, 1.0);
  float metal = clamp(u_Metallic, 0.0, 1.0);
  vec3 extraEmissive = vec3(0.0);

  if (u_UseAlbedoMap == 1 && u_CurrentEntityId > 0) {
    vec2 tuv = v_UV * max(1.0, u_TexDetailScale * 0.5);
    vec4 texTap = texture(u_AlbedoMap, tuv);
    vec3 texLinear = pow(texTap.rgb, vec3(2.2));
    float hC = texTap.a;
    float hX = texture(u_AlbedoMap, tuv + vec2(0.0022, 0.0)).a;
    float hY = texture(u_AlbedoMap, tuv + vec2(0.0, 0.0022)).a;
    N = normalize(N + vec3((hC - hX) * 2.1, (hC - hY) * 2.1, 0.0));
    baseColor = mix(baseColor, texLinear * (0.42 + 0.78 * baseColor), 0.88);
    rough = clamp(rough * (0.78 + 0.42 * (1.0 - hC)), 0.025, 0.96);
    if (u_TexEmissiveBoost > 0.01) {
      float lum = dot(texLinear, vec3(0.35, 0.45, 0.20));
      extraEmissive += texLinear * smoothstep(0.28, 0.75, lum) * u_TexEmissiveBoost;
    }
  }

  if (u_UseAlbedoMap == 2) {
    vec3 s = texture(u_AlbedoMap, v_UV).rgb;
    vec3 linear = mix(s / 12.92, pow((s + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), s));
    baseColor *= linear;
  }

  if (u_PatternType == 1) {
    float radial = length(v_WorldPos.xz);
    vec2 tileUV = fract(v_WorldPos.xz * 0.5);
    float tileVar = hash21(floor(v_WorldPos.xz * 0.5));
    float micro = noise2p(v_WorldPos.xz * 8.5) * 0.6 + noise2p(v_WorldPos.xz * 24.0) * 0.4;
    vec2 edgeDist = min(tileUV, 1.0 - tileUV);
    float groove = smoothstep(0.0, 0.022, min(edgeDist.x, edgeDist.y));
    baseColor = mix(vec3(0.24, 0.25, 0.27), vec3(0.35, 0.36, 0.38), tileVar * 0.55 + micro * 0.45);
    baseColor *= mix(0.45, 1.0, groove);
    vec2 bevel = (step(0.978, tileUV) - step(tileUV, vec2(0.022))) * 0.18;
    N = normalize(N + vec3(bevel.x, 0.0, bevel.y));
    rough = clamp(0.34 + (1.0 - micro) * 0.24 + (1.0 - groove) * 0.25, 0.26, 0.78);
    baseColor *= 1.0 - smoothstep(24.0, 38.0, radial) * 0.55;
  } else if (u_PatternType == 2) {
    float n1 = noise3(v_LocalPos * 3.8);
    float n2 = noise3(v_LocalPos * 8.5);
    float wave = sin((v_LocalPos.x * 5.5 + v_LocalPos.y * 4.2 + v_LocalPos.z * 3.1) + n1 * 5.2 + n2 * 2.4);
    float darkVein = smoothstep(0.72, 0.97, abs(wave));
    float goldVein = smoothstep(0.90, 0.995, abs(sin(v_LocalPos.y * 9.0 + n1 * 6.5)));
    baseColor = mix(u_Albedo, vec3(0.13, 0.15, 0.19), darkVein * 0.85);
    baseColor = mix(baseColor, vec3(0.76, 0.58, 0.26), goldVein * 0.72);
    N = normalize(N + vec3(n2 - 0.5, n1 - 0.5, (n1 + n2) * 0.5 - 0.5) * 0.14);
    rough = clamp(0.24 + darkVein * 0.28, 0.18, 0.75);
  } else if (u_PatternType == 3) {
    float groove1 = sin(v_LocalPos.y * 165.0 + v_LocalPos.x * 35.0);
    float groove2 = cos(v_LocalPos.z * 155.0 - v_LocalPos.y * 40.0);
    N = normalize(N + vec3(groove1 * 0.09, groove2 * 0.05, -groove1 * 0.09));
    baseColor = mix(u_Albedo * 0.88, u_Albedo * 1.08, groove1 * 0.5 + 0.5);
    rough = clamp(rough + groove1 * 0.06, 0.20, 0.48);
  } else if (u_PatternType == 4) {
    // Chameleon Thin-Film Iridescent Titanium
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    vec3 irid = 0.55 + 0.42 * cos(6.28318 * (ndv * 1.4 + v_LocalPos.y * 0.4 + vec3(0.0, 0.33, 0.67)));
    baseColor = mix(u_Albedo, irid, 0.75);
    extraEmissive += irid * pow(1.0 - ndv, 3.5) * 0.55;
  } else if (u_PatternType == 5) {
    // Cyber-Carbon Neon Circuit
    vec2 cell = fract(v_UV * 18.0);
    float weave = (step(0.5, cell.x) == step(0.5, cell.y)) ? 1.0 : 0.55;
    baseColor = vec3(0.05, 0.06, 0.085) * (0.75 + 0.5 * weave);
    vec2 ng = abs(fract(v_UV * 4.0) - 0.5);
    float circuit = 1.0 - smoothstep(0.015, 0.05, min(ng.x, ng.y));
    extraEmissive += vec3(0.08, 0.82, 1.0) * circuit * 1.8;
  } else if (u_PatternType == 6) {
    baseColor = evalFloorSurfaceColor(v_WorldPos.xz, 6);
    float gd = noise2p(v_WorldPos.xz * 14.0);
    N = normalize(N + vec3(gd - 0.5, 0.0, (1.0 - gd) - 0.5) * 0.08);
    rough = 0.72; metal = 0.0;
  } else if (u_PatternType == 7) {
    baseColor = evalFloorSurfaceColor(v_WorldPos.xz, 7);
    float aggr = noise2p(v_WorldPos.xz * 26.0);
    N = normalize(N + vec3(aggr - 0.5, 0.0, fract(aggr * 7.3) - 0.5) * 0.07);
    rough = clamp(0.44 + aggr * 0.18, 0.38, 0.66);
  } else if (u_PatternType == 8 || u_PatternType == 9) {
    if (abs(geomN.y) < 0.45) {
      float horizCoord = abs(geomN.x) > 0.5 ? v_WorldPos.z : v_WorldPos.x;
      vec2 wGrid = vec2(horizCoord * 1.85, (v_WorldPos.y - u_FloorY) * 1.75);
      vec2 wCell = fract(wGrid);
      float winMask = step(0.16, wCell.x) * step(wCell.x, 0.84) * step(0.18, wCell.y) * step(wCell.y, 0.86);
      float roomHash = hash31(floor(vec3(wGrid, 1.0)));
      if (winMask > 0.5) {
        metal = 0.0; rough = 0.035;
        vec2 mullionBevel = (smoothstep(0.78, 0.84, wCell) - (1.0 - smoothstep(0.16, 0.22, wCell))) * 0.14;
        N = normalize(geomN + vec3(mullionBevel.x * geomN.z, mullionBevel.y, -mullionBevel.x * geomN.x));
        if (u_PatternType == 9 || u_SunDir.y < 0.05) {
          vec3 neonCol = roomHash > 0.55 ? vec3(0.12, 0.82, 1.0) : vec3(1.0, 0.42, 0.68);
          baseColor = vec3(0.05, 0.08, 0.13);
          if (roomHash > 0.35) extraEmissive += neonCol * 1.45;
        } else {
          baseColor = mix(vec3(0.08, 0.13, 0.19), vec3(0.16, 0.22, 0.28), roomHash);
          if (roomHash > 0.62) extraEmissive += vec3(1.0, 0.82, 0.56) * 0.52;
        }
      } else {
        metal = 0.04; rough = 0.64; baseColor *= 0.94;
      }
    }
  } else if (u_PatternType == 10) {
    float grain = noise3(v_LocalPos * 38.0);
    N = normalize(N + vec3(grain - 0.5, (1.0 - grain) - 0.5, grain * 0.5 - 0.25) * 0.12);
    baseColor = u_Albedo * (0.93 + 0.12 * grain);
    rough = max(rough, 0.72);
    metal = 0.0;
  }

  float NdotV = max(dot(N, V), 0.001);
  float nightF = clamp(-L.y * 3.5, 0.0, 1.0);
  vec3 effL = (L.y >= -0.05) ? L : normalize(vec3(-L.x, abs(L.y) + 0.35, -L.z));
  float NdotL = max(dot(N, effL), 0.0);
  vec3 H = normalize(V + effL);
  float NdotH = max(dot(N, H), 0.0);
  float VdotH = max(dot(V, H), 0.0);

  float f0Dielectric = pow((max(u_IOR, 1.35) - 1.0) / (max(u_IOR, 1.35) + 1.0), 2.0);
  vec3 F0 = mix(vec3(clamp(f0Dielectric, 0.035, 0.18)), baseColor, metal);
  vec2 dfg = envBRDFApprox(rough, NdotV);
  vec3 multiScatterEnergy = vec3(1.0) + F0 * (1.0 / max(dfg.x + dfg.y, 0.06) - 1.0);

  float a = rough * rough;
  float a2 = max(a * a, 0.00015);
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * denom * denom);
  float gv = NdotL * sqrt(NdotV * NdotV * (1.0 - a2) + a2);
  float gl = NdotV * sqrt(NdotL * NdotL * (1.0 - a2) + a2);
  float Vis = 0.5 / max(gv + gl, 0.0005);
  vec3 F = F0 + (1.0 - F0) * pow(clamp(1.0 - VdotH, 0.0, 1.0), 5.0);
  vec3 specBRDF = (D * Vis * F) * multiScatterEnergy;

  float fd90 = 0.5 + 2.0 * rough * VdotH * VdotH;
  float nl5 = pow(clamp(1.0 - NdotL, 0.0, 1.0), 5.0);
  float nv5 = pow(clamp(1.0 - NdotV, 0.0, 1.0), 5.0);
  float burley = (1.0 + (fd90 - 1.0) * nl5) * (1.0 + (fd90 - 1.0) * nv5);
  vec3 kD = (vec3(1.0) - F) * (1.0 - metal) * (1.0 - u_Transmission);

  float sunElev = clamp(L.y, 0.0, 1.0);
  vec3 dayRad = mix(vec3(4.35, 2.35, 1.18), vec3(3.85, 3.65, 3.38), smoothstep(0.03, 0.46, sunElev));
  vec3 sunRadiance = mix(dayRad, vec3(0.45, 0.62, 0.95), nightF);
  float horizonShadow = smoothstep(-0.04, 0.08, dot(geomN, effL));
  float sunShadow = (NdotL > 0.001 && horizonShadow > 0.001) ? (computeSoftShadow(v_WorldPos, effL) * horizonShadow) : 0.0;
  vec3 directLight = ((kD * baseColor * (burley / PI)) + specBRDF) * sunRadiance * (NdotL * sunShadow);

  vec3 explosionLight = vec3(0.0);
  if (u_FlashColorInt.w > 0.02) {
    vec3 toFlash = u_FlashPosRad.xyz - v_WorldPos;
    float fRad = max(1.0, u_FlashPosRad.w);
    float fDistSq = dot(toFlash, toFlash);
    if (fDistSq < fRad * fRad) {
      float fDist = sqrt(fDistSq);
      vec3 fDir = toFlash / max(fDist, 0.05);
      float tFall = clamp(1.0 - fDist / fRad, 0.0, 1.0);
      float atten = (tFall * tFall) / (1.0 + fDistSq * 0.14);
      float fNdotL = max(dot(N, fDir), 0.0);
      vec3 fH = normalize(V + fDir);
      float fSpec = pow(max(dot(N, fH), 0.0), mix(12.0, 180.0, 1.0 - rough));
      explosionLight = (kD * baseColor * fNdotL + mix(vec3(0.15), F0, metal) * fSpec * 1.4) * (u_FlashColorInt.rgb * u_FlashColorInt.w * atten);
    }
  }

  float floorAO = 1.0;
  if (u_CurrentEntityId != -100) {
    float hAbove = max(0.0, v_WorldPos.y - u_FloorY);
    floorAO = clamp(0.42 + 0.58 * smoothstep(0.0, 1.05, hAbove), 0.34, 1.0);
    floorAO *= mix(0.72, 1.0, N.y * 0.5 + 0.5);
  } else {
    for (int i = 0; i < 12; i++) {
      if (i >= u_ProxyCount) break;
      vec3 d = u_ProxyPosRad[i].xyz - v_WorldPos;
      float r = u_ProxyPosRad[i].w;
      float rMax = r * 1.75;
      if (abs(d.x) < rMax && abs(d.z) < rMax && d.y < 2.8) {
        floorAO *= (1.0 - (1.0 - smoothstep(r * 0.30, rMax, length(d.xz))) * clamp(1.0 - d.y / 2.8, 0.0, 1.0) * 0.65);
      }
    }
  }

  vec3 skyZenithIrr = mix(mix(vec3(0.28, 0.39, 0.58), vec3(0.36, 0.32, 0.36), pow(1.0 - sunElev, 2.0)), vec3(0.06, 0.09, 0.16), nightF);
  vec3 skyHorizIrr  = mix(mix(vec3(0.26, 0.31, 0.38), vec3(0.45, 0.32, 0.22), pow(1.0 - sunElev, 2.0)), vec3(0.05, 0.07, 0.12), nightF);
  vec3 groundBounceIrr = sunRadiance * (0.068 * max(0.15, sunElev)) * vec3(0.88, 0.84, 0.78);
  vec3 hemiIrradiance = mix(groundBounceIrr + skyHorizIrr * 0.45, skyZenithIrr, clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
  vec3 bounceCol = vec3(0.0);
  if (u_NanoGIEnabled == 1) {
    for (int i = 0; i < 8; i++) {
      if (i >= u_ProxyCount) break;
      vec3 toP = u_ProxyPosRad[i].xyz - v_WorldPos;
      float d2 = dot(toP, toP);
      if (d2 < 36.0 && int(u_ProxyColorMeta[i].w + 0.5) != u_CurrentEntityId) {
        float invD = inversesqrt(max(d2, 0.04));
        bounceCol += u_ProxyColorMeta[i].rgb * (max(dot(N, toP * invD), 0.0) * u_ProxyPosRad[i].w * 0.22 / max(d2, 0.25));
      }
    }
  }
  vec3 indirectDiffuse = (hemiIrradiance + bounceCol) * kD * baseColor * floorAO;

  vec3 R = reflect(-V, N);
  float specAO = clamp(pow(NdotV + floorAO, exp2(-16.0 * rough - 1.0)) - 1.0 + floorAO, 0.0, 1.0);
  float rHoriz = clamp(1.0 + 1.2 * dot(R, geomN), 0.0, 1.0);
  specAO *= rHoriz * rHoriz;
  vec3 reflColor = traceLiteRay(v_WorldPos + geomN * 0.015, R, rough);
  vec3 indirectSpec = reflColor * (F0 * dfg.x + dfg.y) * multiScatterEnergy * mix(1.0, specAO, 1.0 - metal * 0.45);

  vec3 transColor = vec3(0.0);
  if (u_Transmission > 0.02) {
    float ior = max(u_IOR, 1.08);
    float eta = 1.0 / ior;
    float disp = (ior - 1.0) * 0.016 * u_DispersionStrength;
    vec3 refrR = refract(-V, N, max(0.32, eta - disp));
    vec3 refrG = refract(-V, N, eta);
    vec3 refrB = refract(-V, N, min(0.98, eta + disp));
    if (length(refrR) < 0.01) refrR = R;
    if (length(refrG) < 0.01) refrG = R;
    if (length(refrB) < 0.01) refrB = R;

    vec3 refractedScene;
    if (u_UseBackdropRefraction == 1) {
      float lensThickness = 0.65 * (1.20 - 0.45 * NdotV);
      vec4 clipR = u_VP * vec4(v_WorldPos + refrR * lensThickness, 1.0);
      vec4 clipG = u_VP * vec4(v_WorldPos + refrG * lensThickness, 1.0);
      vec4 clipB = u_VP * vec4(v_WorldPos + refrB * lensThickness, 1.0);
      vec2 uvR = clamp(clipR.xy / max(0.05, clipR.w) * 0.5 + 0.5, vec2(0.002), vec2(0.998));
      vec2 uvG = clamp(clipG.xy / max(0.05, clipG.w) * 0.5 + 0.5, vec2(0.002), vec2(0.998));
      vec2 uvB = clamp(clipB.xy / max(0.05, clipB.w) * 0.5 + 0.5, vec2(0.002), vec2(0.998));
      refractedScene = vec3(
        texture(u_BackdropTex, uvR).r,
        texture(u_BackdropTex, uvG).g,
        texture(u_BackdropTex, uvB).b
      );
    } else {
      refractedScene = traceLiteRay(v_WorldPos - N * 0.08, normalize(refrG), rough * 0.35);
    }
    vec3 beerTint = pow(clamp(baseColor, vec3(0.08), vec3(1.0)), vec3(1.15 - 0.58 * NdotV));
    float f0Glass = pow((ior - 1.0) / (ior + 1.0), 2.0);
    float glassFresnel = clamp(f0Glass + (1.0 - f0Glass) * pow(1.0 - NdotV, 5.0), 0.04, 0.96);
    float internalGlint = pow(max(dot(-N, normalize(V - effL)), 0.0), 120.0) * 1.25 * sunShadow;
    indirectSpec = reflColor * glassFresnel + sunRadiance * 0.32 * internalGlint;
    transColor = refractedScene * beerTint * u_Transmission * (1.0 - glassFresnel);
  }

  vec3 clearcoatSpec = vec3(0.0);
  if (u_Clearcoat > 0.01 && rough < 0.7) {
    float ccF = 0.04 + 0.96 * pow(clamp(1.0 - NdotV, 0.0, 1.0), 5.0);
    float ccSun = pow(max(dot(geomN, H), 0.0), 320.0) * 3.5 * sunShadow;
    clearcoatSpec = (evalEnvironment(reflect(-V, geomN), 0.025) * ccF + sunRadiance * 0.85 * ccSun) * u_Clearcoat * 0.45;
  }

  vec3 color = directLight + explosionLight + indirectDiffuse + indirectSpec + transColor + clearcoatSpec + u_Emissive + extraEmissive;

  float camDist = length(u_CamPos - v_WorldPos);
  float fogAmt = 1.0 - exp(-max(0.0, camDist - 20.0) * 0.010);
  vec3 fogCol = mix(mix(vec3(0.42, 0.58, 0.78), vec3(0.84, 0.50, 0.28), pow(1.0 - sunElev, 2.2) * 0.75), vec3(0.025, 0.04, 0.085), nightF);
  color = mix(color, fogCol, clamp(fogAmt, 0.0, 0.45));

  fragColor = vec4(max(color, vec3(0.0)), 1.0);
}
)GLSL";

static const char* WATER_VERT = R"GLSL(#version 330 core
layout(location = 0) in vec3 a_Position;
uniform mat4 u_VP;
uniform float u_Time;
uniform float u_WaterLevel;
uniform vec2 u_JitterOffset;
out vec3 v_WorldPos;
out vec3 v_WorldNormal;

void main() {
  vec3 p = vec3(a_Position.x, u_WaterLevel, a_Position.z);
  float w1 = sin(p.x * 0.85 + u_Time * 2.1) * 0.095;
  float w2 = cos(p.z * 1.15 - u_Time * 1.75) * 0.075;
  float w3 = sin((p.x + p.z) * 1.65 + u_Time * 2.6) * 0.045;
  p.y += w1 + w2 + w3;

  float dx = 0.85 * 0.095 * cos(p.x * 0.85 + u_Time * 2.1) + 1.65 * 0.045 * cos((p.x + p.z) * 1.65 + u_Time * 2.6);
  float dz = -1.15 * 0.075 * sin(p.z * 1.15 - u_Time * 1.75) + 1.65 * 0.045 * cos((p.x + p.z) * 1.65 + u_Time * 2.6);
  v_WorldPos = p;
  v_WorldNormal = normalize(vec3(-dx, 1.0, -dz));

  vec4 clip = u_VP * vec4(p, 1.0);
  clip.xy += u_JitterOffset * clip.w;
  gl_Position = clip;
}
)GLSL";

static const char* WATER_FRAG = R"GLSL(#version 330 core
in vec3 v_WorldPos;
in vec3 v_WorldNormal;
out vec4 fragColor;
uniform vec3 u_CamPos;
uniform vec3 u_SunDir;
uniform float u_Time;

void main() {
  vec3 N = normalize(v_WorldNormal);
  vec3 V = normalize(u_CamPos - v_WorldPos);
  vec3 L = normalize(u_SunDir);
  float nightF = clamp(-L.y * 3.5, 0.0, 1.0);
  vec3 R = reflect(-V, N);
  float NdotV = max(dot(N, V), 0.002);
  float fresnel = clamp(0.02 + 0.98 * pow(1.0 - NdotV, 5.0), 0.02, 0.96);

  vec3 skyRefl = mix(mix(vec3(0.38, 0.56, 0.78), vec3(0.035, 0.11, 0.30), pow(max(R.y, 0.0), 0.48)), vec3(0.02, 0.04, 0.09), nightF);
  float sunSpec = pow(max(dot(R, L), 0.0), 420.0) * 8.5 * (1.0 - nightF);
  vec3 deepWater = mix(vec3(0.018, 0.14, 0.22), vec3(0.008, 0.04, 0.08), nightF);
  vec3 sss = vec3(0.04, 0.42, 0.48) * pow(max(dot(V, -L + N * 0.45), 0.0), 3.0) * 0.45 * (1.0 - nightF);
  float foam = smoothstep(31.5, 35.5, max(abs(v_WorldPos.x), abs(v_WorldPos.z))) * 0.30;

  vec3 col = mix(deepWater + sss, skyRefl + vec3(1.0, 0.93, 0.80) * sunSpec, fresnel) + vec3(foam);
  fragColor = vec4(col, clamp(0.68 + fresnel * 0.28, 0.68, 0.96));
}
)GLSL";

static const char* VFX_VERT = R"GLSL(#version 330 core
layout(location = 0) in vec3 a_WorldPos;
layout(location = 1) in vec2 a_UV;
layout(location = 2) in vec4 a_ColorAlpha;
layout(location = 3) in vec2 a_KindPhase;

uniform mat4 u_VP;
uniform vec2 u_JitterOffset;

out vec2 v_UV;
out vec4 v_Col;
out vec2 v_KindPhase;

void main() {
  v_UV = a_UV;
  v_Col = a_ColorAlpha;
  v_KindPhase = a_KindPhase;
  vec4 clip = u_VP * vec4(a_WorldPos, 1.0);
  clip.xy += u_JitterOffset * clip.w;
  gl_Position = clip;
}
)GLSL";

static const char* VFX_FRAG = R"GLSL(#version 330 core
in vec2 v_UV;
in vec4 v_Col;
in vec2 v_KindPhase;
out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 d = v_UV * 2.0 - 1.0;
  float r = length(d);
  if (r > 1.0) discard;
  int kind = int(v_KindPhase.x + 0.5);
  float phase = v_KindPhase.y;

  if (kind == 0) {
    float n = hash21(floor(v_UV * 12.0 + phase * 3.0)) * 0.25 + 0.75;
    float a = pow(1.0 - r, 1.8) * v_Col.a * n;
    fragColor = vec4(v_Col.rgb, clamp(a, 0.0, 0.88));
  } else if (kind == 2) {
    float ring = exp(-pow((r - 0.78) * 9.5, 2.0));
    fragColor = vec4(v_Col.rgb * ring * 2.6, ring * v_Col.a);
  } else if (kind == 3) {
    // Black Hole Event Horizon + Glowing Accretion Ring!
    float eventHorizon = smoothstep(0.36, 0.42, r);
    float ring = exp(-pow((r - 0.52) * 7.5, 2.0)) * 3.8;
    float swirl = 0.75 + 0.25 * sin(atan(d.y, d.x) * 6.0 - phase * 8.0 + r * 12.0);
    vec3 col = v_Col.rgb * ring * swirl * eventHorizon;
    float alpha = (r < 0.39) ? 0.98 : clamp(ring * 0.85, 0.0, 0.95);
    fragColor = vec4(col, alpha);
  } else {
    float core = pow(max(0.0, 1.0 - r), 2.1);
    vec3 hot = mix(v_Col.rgb, vec3(1.4, 1.25, 0.95), core * 0.65);
    fragColor = vec4(hot * (core * 2.8) * v_Col.a, core * v_Col.a);
  }
}
)GLSL";

static const char* WIRE_VERT = R"GLSL(#version 330 core
layout(location = 0) in vec3 a_Position;
uniform mat4 u_MVP;
void main() {
  gl_Position = u_MVP * vec4(a_Position, 1.0);
}
)GLSL";

static const char* WIRE_FRAG = R"GLSL(#version 330 core
out vec4 fragColor;
uniform vec3 u_WireColor;
void main() {
  fragColor = vec4(u_WireColor, 0.85);
}
)GLSL";

static const char* POST_CAS_VERT = R"GLSL(#version 330 core
out vec2 v_UV;
void main() {
  vec2 uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  v_UV = uv;
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}
)GLSL";

static const char* POST_CAS_FRAG = R"GLSL(#version 330 core
in vec2 v_UV;
out vec4 fragColor;

uniform sampler2D u_SceneTex;
uniform sampler2D u_HistoryTex;
uniform vec2 u_TexelSize;
uniform vec2 u_RenderRes;
uniform vec4 u_JitterUV;
uniform float u_Sharpness;
uniform float u_TemporalBlend;
uniform int u_DlssGen;
uniform vec2 u_MotionVec;

uniform float u_BloomStrength;
uniform float u_FlareStrength;
uniform vec3 u_SunScreenPos;
uniform vec3 u_FlashScreenPos;
uniform float u_Aspect;

float getLuma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 hdrToPercep(vec3 c) { return c / (1.0 + getLuma(c)); }
vec3 percepToHdr(vec3 p) { return p / max(0.004, 1.0 - min(getLuma(p), 0.996)); }

vec3 rgbToYCoCg(vec3 c) {
  return vec3(
    0.25 * c.r + 0.5 * c.g + 0.25 * c.b,
    0.5 * c.r - 0.5 * c.b,
    -0.25 * c.r + 0.5 * c.g - 0.25 * c.b
  );
}

vec3 yCoCgToRgb(vec3 ycc) {
  float tmp = ycc.x - ycc.z;
  return max(vec3(tmp + ycc.y, ycc.x + ycc.z, tmp - ycc.y), vec3(0.0));
}

vec3 sampleCatmullRom5Tap(sampler2D tex, vec2 uv, vec2 res, vec2 invRes) {
  vec2 samplePos = uv * res;
  vec2 tc1 = floor(samplePos - 0.5) + 0.5;
  vec2 f = samplePos - tc1;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;
  vec2 w0 = f2 - 0.5 * (f3 + f);
  vec2 w1 = 1.5 * f3 - 2.5 * f2 + 1.0;
  vec2 w3 = 0.5 * (f3 - f2);
  vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 w12 = w1 + w2;
  vec2 tc0  = (tc1 - 1.0) * invRes;
  vec2 tc3  = (tc1 + 2.0) * invRes;
  vec2 tc12 = (tc1 + w2 / max(w12, vec2(1e-4))) * invRes;
  float s0 = w12.x * w0.y;
  float s1 = w0.x  * w12.y;
  float s2 = w12.x * w12.y;
  float s3 = w3.x  * w12.y;
  float s4 = w12.x * w3.y;
  float wSum = max(1e-4, s0 + s1 + s2 + s3 + s4);
  vec3 sum = texture(tex, vec2(tc12.x, tc0.y)).rgb * s0
           + texture(tex, vec2(tc0.x, tc12.y)).rgb * s1
           + texture(tex, vec2(tc12.x, tc12.y)).rgb * s2
           + texture(tex, vec2(tc3.x, tc12.y)).rgb * s3
           + texture(tex, vec2(tc12.x, tc3.y)).rgb * s4;
  return max(vec3(0.0), sum / wSum);
}

vec3 acesFitted(vec3 color) {
  const mat3 ACESInput = mat3(
    0.59719, 0.07600, 0.02840,
    0.35458, 0.90834, 0.13383,
    0.04823, 0.01566, 0.83777
  );
  const mat3 ACESOutput = mat3(
     1.60475, -0.10208, -0.00327,
    -0.53108,  1.10813, -0.07276,
    -0.07367, -0.00605,  1.07602
  );
  vec3 v = ACESInput * color;
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return clamp(ACESOutput * (a / b), 0.0, 1.0);
}

vec3 computeLensFlare(vec2 uv, vec2 lightUV, vec3 tint, float vis) {
  if (vis <= 0.01) return vec3(0.0);
  vec2 d = (uv - lightUV) * vec2(u_Aspect, 1.0);
  float dist = length(d);
  if (dist > 0.52) return vec3(0.0);
  float core = exp(-dist * 16.0) * 0.34;
  float rays = 0.0;
  if (dist > 0.002) {
    vec2 dn = d / dist;
    float c3 = dn.x * (4.0 * dn.x * dn.x - 3.0);
    float r6 = abs(2.0 * c3 * c3 - 1.0);
    float r6p = r6 * r6; r6p = r6p * r6p; r6p = r6p * r6p;
    rays = r6p * exp(-dist * 8.5) * 0.20;
  }
  return tint * (core + rays) * vis;
}

void main() {
  vec2 tx = u_TexelSize;
  vec2 uvCurr = clamp(v_UV + u_JitterUV.xy, vec2(0.001), vec2(0.999));
  vec3 n = texture(u_SceneTex, uvCurr + vec2( 0.0,  tx.y)).rgb;
  vec3 s = texture(u_SceneTex, uvCurr + vec2( 0.0, -tx.y)).rgb;
  vec3 e = texture(u_SceneTex, uvCurr + vec2( tx.x, 0.0)).rgb;
  vec3 w = texture(u_SceneTex, uvCurr + vec2(-tx.x, 0.0)).rgb;
  vec3 c;

  if (u_DlssGen == 15) {
    c = texture(u_SceneTex, uvCurr).rgb;
    vec3 pC = hdrToPercep(c);
    vec3 pN = hdrToPercep(n), pS = hdrToPercep(s), pE = hdrToPercep(e), pW = hdrToPercep(w);
    vec3 minCross = min(pC, min(min(pN, pS), min(pE, pW)));
    vec3 maxCross = max(pC, max(max(pN, pS), max(pE, pW)));

    if (u_TemporalBlend > 0.001) {
      vec2 uvHStatic = clamp(v_UV + u_JitterUV.zw, vec2(0.001), vec2(0.999));
      vec2 uvHMotion = clamp(v_UV + u_JitterUV.zw - u_MotionVec, vec2(0.001), vec2(0.999));
      vec3 h0 = hdrToPercep(texture(u_HistoryTex, uvHStatic).rgb);
      vec3 h1 = hdrToPercep(texture(u_HistoryTex, uvHMotion).rgb);
      vec3 pHist = (abs(getLuma(h1 - pC)) < abs(getLuma(h0 - pC))) ? h1 : h0;
      float conf = exp(-abs(getLuma(pHist) - getLuma(pC)) * 6.5);
      pHist = clamp(pHist, minCross, maxCross);
      pC = mix(pC, pHist, clamp(u_TemporalBlend * conf, 0.0, 0.24));
    }
    if (u_Sharpness > 0.01) {
      vec3 amp = clamp(min(minCross, 1.0 - maxCross) / max(maxCross, vec3(1e-4)), 0.0, 1.0);
      vec3 wFast = -sqrt(amp) * mix(0.0, 0.16, clamp(u_Sharpness, 0.0, 1.0));
      pC = clamp((pC + (pN + pS + pE + pW) * wFast) / max(vec3(0.25), 1.0 + 4.0 * wFast), vec3(0.0), vec3(0.995));
    }
    c = percepToHdr(pC);
  } else {
    c = sampleCatmullRom5Tap(u_SceneTex, uvCurr, u_RenderRes, tx);
    vec3 nw = texture(u_SceneTex, uvCurr + vec2(-tx.x, tx.y)).rgb;
    vec3 ne = texture(u_SceneTex, uvCurr + vec2( tx.x, tx.y)).rgb;
    vec3 sw = texture(u_SceneTex, uvCurr + vec2(-tx.x,-tx.y)).rgb;
    vec3 se = texture(u_SceneTex, uvCurr + vec2( tx.x,-tx.y)).rgb;

    vec3 pC  = hdrToPercep(c);
    vec3 pN  = hdrToPercep(n),  pS  = hdrToPercep(s),  pE  = hdrToPercep(e),  pW  = hdrToPercep(w);
    vec3 pNE = hdrToPercep(ne), pNW = hdrToPercep(nw), pSE = hdrToPercep(se), pSW = hdrToPercep(sw);

    if (u_TemporalBlend > 0.001) {
      vec3 yC  = rgbToYCoCg(pC);
      vec3 y1  = rgbToYCoCg(pN),  y2 = rgbToYCoCg(pS),  y3 = rgbToYCoCg(pE),  y4 = rgbToYCoCg(pW);
      vec3 y5  = rgbToYCoCg(pNE), y6 = rgbToYCoCg(pNW), y7 = rgbToYCoCg(pSE), y8 = rgbToYCoCg(pSW);

      vec3 mu = (yC + y1 + y2 + y3 + y4 + y5 + y6 + y7 + y8) / 9.0;
      vec3 m2 = (yC*yC + y1*y1 + y2*y2 + y3*y3 + y4*y4 + y5*y5 + y6*y6 + y7*y7 + y8*y8) / 9.0;
      vec3 sigma = sqrt(max(vec3(0.0), m2 - mu * mu));
      vec3 yMinCross = min(yC, min(min(y1, y2), min(y3, y4)));
      vec3 yMaxCross = max(yC, max(max(y1, y2), max(y3, y4)));

      vec2 uvHStatic = clamp(v_UV + u_JitterUV.zw, vec2(0.001), vec2(0.999));
      vec2 uvHMotion = clamp(v_UV + u_JitterUV.zw - u_MotionVec, vec2(0.001), vec2(0.999));
      vec3 yH0 = rgbToYCoCg(hdrToPercep(sampleCatmullRom5Tap(u_HistoryTex, uvHStatic, u_RenderRes, tx)));
      vec3 yH1 = rgbToYCoCg(hdrToPercep(sampleCatmullRom5Tap(u_HistoryTex, uvHMotion, u_RenderRes, tx)));
      vec3 yRawHist = (abs(yH1.x - yC.x) < abs(yH0.x - yC.x)) ? yH1 : yH0;

      vec3 extent = sigma * vec3(0.85, 0.35, 0.35);
      vec3 boxMin = max(yMinCross - vec3(0.01, 0.002, 0.002), mu - extent);
      vec3 boxMax = min(yMaxCross + vec3(0.01, 0.002, 0.002), mu + extent);
      vec3 yHist = clamp(yRawHist, boxMin, boxMax);

      float confidence = exp(-abs(yRawHist.x - yC.x) * 8.0);
      float blendW = clamp(u_TemporalBlend * (0.30 + 0.70 * confidence), 0.0, 0.24);
      pC = clamp(yCoCgToRgb(mix(yC, yHist, blendW)), vec3(0.0), vec3(0.995));
    }

    if (u_Sharpness > 0.01) {
      vec3 minCross = min(pC, min(min(pN, pS), min(pE, pW)));
      vec3 maxCross = max(pC, max(max(pN, pS), max(pE, pW)));
      float edgeGrad = abs(getLuma(pE - pW)) + abs(getLuma(pN - pS));
      float haloGuard = clamp(1.0 - edgeGrad * 1.15, 0.30, 1.0);
      vec3 amp = clamp(min(minCross, 1.0 - maxCross) / max(maxCross, vec3(1e-4)), 0.0, 1.0);
      vec3 wRcas = -sqrt(amp) * mix(0.0, 0.165, clamp(u_Sharpness, 0.0, 1.0)) * haloGuard;
      pC = clamp((pC + (pN + pS + pE + pW) * wRcas) / max(vec3(0.25), 1.0 + 4.0 * wRcas), vec3(0.0), vec3(0.995));
    }
    c = percepToHdr(pC);
  }

  if (u_BloomStrength > 0.01) {
    vec2 bOff = tx * 3.2;
    vec3 s1 = texture(u_SceneTex, uvCurr + vec2( bOff.x,  bOff.y)).rgb;
    vec3 s2 = texture(u_SceneTex, uvCurr + vec2(-bOff.x,  bOff.y)).rgb;
    vec3 s3 = texture(u_SceneTex, uvCurr + vec2( bOff.x, -bOff.y)).rgb;
    vec3 s4 = texture(u_SceneTex, uvCurr + vec2(-bOff.x, -bOff.y)).rgb;
    vec3 b0 = max(vec3(0.0), c  - vec3(1.45));
    vec3 b1 = max(vec3(0.0), s1 - vec3(1.45));
    vec3 b2 = max(vec3(0.0), s2 - vec3(1.45));
    vec3 b3 = max(vec3(0.0), s3 - vec3(1.45));
    vec3 b4 = max(vec3(0.0), s4 - vec3(1.45));
    vec3 bloom = (b0 * 0.24 + (b1 + b2 + b3 + b4) * 0.19);
    c += (bloom / (vec3(1.0) + bloom * 0.25)) * u_BloomStrength * 0.65;
  }

  if (u_FlareStrength > 0.01) {
    if (u_SunScreenPos.z > 0.01) {
      vec2 sunUV = clamp(u_SunScreenPos.xy, vec2(0.001), vec2(0.999));
      vec3 sunSample = texture(u_SceneTex, sunUV).rgb;
      float sunVisibility = smoothstep(0.55, 1.10, max(sunSample.r, max(sunSample.g, sunSample.b))) * step(0.0, u_SunScreenPos.x) * step(u_SunScreenPos.x, 1.0) * step(0.0, u_SunScreenPos.y) * step(u_SunScreenPos.y, 1.0);
      c += computeLensFlare(v_UV, u_SunScreenPos.xy, vec3(1.0, 0.90, 0.72), u_FlareStrength * u_SunScreenPos.z * sunVisibility * 0.55);
    }
    if (u_FlashScreenPos.z > 0.05) {
      c += computeLensFlare(v_UV, u_FlashScreenPos.xy, vec3(1.0, 0.74, 0.40), u_FlareStrength * min(1.4, u_FlashScreenPos.z * 0.14));
    }
  }

  vec3 mapped = acesFitted(c * 1.02);
  float vig = 1.0 - dot(v_UV - 0.5, v_UV - 0.5) * 0.06;
  mapped *= clamp(vig, 0.92, 1.0);
  mapped = pow(mapped, vec3(1.0 / 2.2));
  fragColor = vec4(mapped, 1.0);
}
)GLSL";

static const char* HUD_VERT = R"GLSL(#version 330 core
out vec2 v_UV;
void main() {
  vec2 uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vec2 ndc = uv * 2.0 - 1.0;
  v_UV = vec2(uv.x, 1.0 - uv.y);
  gl_Position = vec4(ndc, 0.0, 1.0);
}
)GLSL";

static const char* HUD_FRAG = R"GLSL(#version 330 core
in vec2 v_UV;
out vec4 fragColor;
uniform sampler2D u_HudTex;
void main() {
  fragColor = texture(u_HudTex, v_UV);
}
)GLSL";

} // namespace AstraPCShaders
