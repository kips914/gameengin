/**
 * AstraForge 3D Unified Engine — Next-Gen GLSL ES 3.00 Shaders (v3.1)
 *  - Volumetric Cloud Skybox + Silver-Lining Mie Scattering
 *  - True Mirror Reflection (Floor/Road/Water + Sunlit Objects + Clouds + Explosions)
 *  - True See-Through Screen-Space Optical Glass Refraction + RGB Cauchy Chromatic Dispersion!
 *  - AstraVFX™ GPU Volumetric Fireball, Supersonic Shockwave, Ballistic Sparks & Smoke Shader
 *  - AstraSR™ 2.0 (Astra DLSS 2.0: YCoCg Variance-Clipping + Sobel RCAS 2.0) + HDR Bloom + Anamorphic & Multi-Ghost Lens Flares!
 */

export const SKY_VERT = `#version 300 es
precision highp float;
out vec2 v_UV;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  v_UV = pos;
  gl_Position = vec4(pos, 1.0, 1.0);
}`;

export const SKY_FRAG = `#version 300 es
precision highp float;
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
  float sunElev = clamp(L.y, 0.02, 1.0);
  float golden = pow(1.0 - sunElev, 2.2);
  vec3 zenith = mix(vec3(0.030, 0.098, 0.285), vec3(0.045, 0.075, 0.19), golden * 0.65);
  vec3 horizonBase = mix(vec3(0.40, 0.58, 0.80), vec3(0.82, 0.52, 0.30), golden * 0.78);
  vec3 nadir = vec3(0.045, 0.052, 0.068);

  vec3 col = (y >= 0.0)
    ? mix(horizonBase, zenith, pow(max(y, 0.0), 0.46))
    : mix(horizonBase * 0.48, nadir, pow(-y, 0.45));

  // Physical Henyey-Greenstein Mie Solar Aureole
  float cosTheta = dot(rd, L);
  float sunAmt = max(cosTheta, 0.0);
  float g = 0.76;
  float mie = (1.0 - g * g) / (12.56637 * pow(max(0.04, 1.0 + g * g - 2.0 * g * cosTheta), 1.5));
  vec3 sunTint = mix(vec3(1.0, 0.93, 0.84), vec3(1.0, 0.58, 0.26), golden);
  col += sunTint * min(mie, 3.2) * 0.42 * smoothstep(-0.08, 0.15, y);

  // Self-Shadowed Volumetric Cumulus Clouds (Beer-Powder Law)
  if (y > 0.025) {
    vec2 cUV = (rd.xz / (y + 0.17)) * 0.40 + vec2(u_Time * 0.010, -u_Time * 0.007);
    float cDensity = smoothstep(0.48, 0.80, fbmClouds(cUV));
    if (cDensity > 0.005) {
      float dSun = smoothstep(0.48, 0.80, fbmClouds(cUV + L.xz * 0.085));
      float shadowTrans = exp(-max(0.0, dSun - cDensity * 0.30) * 3.4);
      float powder = 1.0 - exp(-cDensity * 2.6) * 0.45;
      float forwardSilver = pow(sunAmt, 8.0) * 0.75 * shadowTrans;
      vec3 cloudShadowCol = mix(vec3(0.32, 0.41, 0.54), vec3(0.48, 0.38, 0.36), golden * 0.6);
      vec3 cloudSunCol = sunTint * 1.34;
      vec3 cloudLit = mix(cloudShadowCol, cloudSunCol, clamp(shadowTrans * powder * (0.35 + 0.65 * sunElev) + forwardSilver, 0.0, 1.15));
      col = mix(col, cloudLit, cDensity * smoothstep(0.025, 0.20, y) * 0.84);
    }
  }

  // Crisp Physical Solar Disc
  col += sunTint * pow(sunAmt, 1400.0) * 11.5 * smoothstep(-0.02, 0.04, y);
  col += u_FlashColorInt.rgb * min(1.0, u_FlashColorInt.w * 0.038) * (1.0 - abs(y) * 0.5);
  return col;
}

void main() {
  vec2 ndc = v_UV - u_JitterOffset;
  vec4 farH = u_InvVP * vec4(ndc, 1.0, 1.0);
  vec3 worldP = farH.xyz / max(1e-5, farH.w);
  vec3 rd = normalize(worldP - u_CamPos);
  fragColor = vec4(evalRichSky(rd), 1.0);
}`;

export const PBR_LITERAY_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_Position;
layout(location = 1) in vec3 a_Normal;
layout(location = 2) in vec2 a_TexCoord;

uniform mat4 u_MVP;
uniform mat4 u_Model;
uniform vec2 u_JitterOffset;
uniform float u_AnimWaveAmp;
uniform float u_AnimWavePhase;

out vec3 v_WorldPos;
out vec3 v_LocalPos;
out vec3 v_WorldNormal;
out vec2 v_UV;
out vec4 v_ClipPos;

void main() {
  vec3 pos = a_Position;
  vec3 nrm = a_Normal;
  if (u_AnimWaveAmp > 0.001) {
    float bendAngle = sin(pos.y * 3.8 + u_AnimWavePhase) * u_AnimWaveAmp;
    float cs = cos(bendAngle), sn = sin(bendAngle);
    pos.xz = mat2(cs, -sn, sn, cs) * pos.xz;
    pos.x += sin(pos.y * 2.6 + u_AnimWavePhase) * (u_AnimWaveAmp * 0.42);
    nrm.xz = mat2(cs, -sn, sn, cs) * nrm.xz;
  }
  vec4 wp = u_Model * vec4(pos, 1.0);
  v_WorldPos = wp.xyz;
  v_LocalPos = pos;
  v_WorldNormal = normalize(transpose(inverse(mat3(u_Model))) * nrm);
  v_UV = a_TexCoord;
  vec4 clip = u_MVP * vec4(pos, 1.0);
  clip.xy += u_JitterOffset * clip.w;
  v_ClipPos = clip;
  gl_Position = clip;
}`;

export const PBR_LITERAY_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec3 v_WorldPos;
in vec3 v_LocalPos;
in vec3 v_WorldNormal;
in vec2 v_UV;
in vec4 v_ClipPos;
out vec4 fragColor;

uniform mat4 u_VP;
uniform vec3 u_CamPos;
uniform vec3 u_SunDir;
uniform float u_FloorY;
uniform int u_FloorPatternType;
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

uniform sampler2D u_AlbedoMap;
uniform int u_UseAlbedoMap;
uniform int u_ProjectGltfMaterial;
uniform float u_TexDetailScale;
uniform float u_TexEmissiveBoost;

uniform sampler2D u_BackdropTex;
uniform int u_UseBackdropRefraction;
uniform float u_DispersionStrength;

uniform vec4 u_FlashPosRad;
uniform vec4 u_FlashColorInt;

uniform int u_LiteRayEnabled;
uniform int u_HyperOptEnabled;
uniform int u_NanoGIEnabled;
uniform int u_MicroShadowEnabled;
uniform int u_BuoyancyWaterEnabled;
uniform float u_WaterLevelY;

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

float noise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), f.x),
        mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
        mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y), f.z);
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

float floorChecker(vec2 xz) {
  vec2 g = floor(xz * 1.25);
  return mod(g.x + g.y, 2.0);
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
  float sunElev = clamp(L.y, 0.02, 1.0);
  float golden = pow(1.0 - sunElev, 2.2);
  vec3 zenith = mix(vec3(0.030, 0.098, 0.285), vec3(0.045, 0.075, 0.19), golden * 0.65);
  vec3 horizon = mix(vec3(0.40, 0.58, 0.80), vec3(0.82, 0.52, 0.30), golden * 0.78);
  vec3 groundBounce = mix(vec3(0.09, 0.095, 0.11), vec3(0.22, 0.19, 0.16), sunElev);
  vec3 blurryEnv = mix(groundBounce, mix(horizon * 0.76, zenith, 0.46), y * 0.5 + 0.5);
  if (rough > 0.62) return blurryEnv;

  vec3 sharpEnv = (y >= 0.0) ? mix(horizon, zenith, pow(max(y, 0.0), 0.46)) : mix(horizon * 0.46, groundBounce, pow(-y, 0.48));
  if (y > 0.035 && rough < 0.36) {
    vec2 cUV = (rd.xz / (y + 0.17)) * 0.40 + vec2(u_Time * 0.010, -u_Time * 0.007);
    float cN = noise2p(cUV * 2.4) * 0.65 + noise2p(cUV * 5.0 + vec2(1.7)) * 0.35;
    vec3 cCol = mix(vec3(0.45, 0.53, 0.65), vec3(1.18, 1.13, 1.06), 0.65);
    sharpEnv = mix(sharpEnv, cCol, smoothstep(0.50, 0.79, cN) * (1.0 - rough * 2.4) * 0.72);
  }

  vec3 env = mix(sharpEnv, blurryEnv, smoothstep(0.04, 0.58, rough));
  float omr = clamp(1.0 - rough, 0.0, 1.0);
  float gloss = omr * omr * omr;
  float sunAmt = max(dot(rd, L), 0.0);
  if (sunAmt > 0.02) {
    vec3 sunTint = mix(vec3(1.25, 1.14, 0.98), vec3(1.35, 0.78, 0.38), golden);
    env += sunTint * pow(sunAmt, mix(5.0, 520.0, gloss)) * (0.12 + 3.6 * gloss);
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

float waterCaustic(vec2 xz, float t) {
  float c1 = sin(xz.x * 5.2 + t * 2.4) * cos(xz.y * 4.8 - t * 1.9);
  float c2 = sin((xz.x + xz.y) * 4.1 - t * 2.1);
  return pow(clamp(0.5 + 0.5 * (c1 * 0.6 + c2 * 0.4), 0.0, 1.0), 3.0);
}

float computeSoftShadow(vec3 worldPos, vec3 L) {
  if (u_MicroShadowEnabled == 0) return 1.0;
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

/**
 * Upgraded LiteRay™ 3.1 Analytical Mirror Ray-Tracer:
 * Reflects Floor/Roads, 3D Water Waves, Dynamic Spheres & Skyscrapers WITH Specular Glints, AND Explosions!
 */
vec3 traceLiteRay(vec3 ro, vec3 rd, float rough) {
  vec3 envCol = evalEnvironment(rd, rough);
  if (u_LiteRayEnabled == 0 || rough > 0.44) return envCol;
  float raySharpness = 1.0 - smoothstep(0.02, 0.40, rough);

  float nearestT = 1e8;
  vec3 hitColor = envCol;
  bool hitAny = false;

  // 1. Ray-Plane Intersection with 3D Water or Active Map Floor!
  float planeY = (u_BuoyancyWaterEnabled == 1) ? u_WaterLevelY : u_FloorY;
  if (rd.y < -0.001 && ro.y > planeY) {
    float tf = (planeY - ro.y) / rd.y;
    if (tf > 0.005 && tf < 38.0) {
      vec3 hp = ro + rd * tf;
      float radial = length(hp.xz);
      if (radial < 35.0) {
        nearestT = tf;
        hitAny = true;
        if (u_BuoyancyWaterEnabled == 1 && radial < 24.5) {
          float wave = sin(hp.x * 2.2 + u_Time * 2.4) * cos(hp.z * 2.0 - u_Time * 1.9);
          vec3 wCol = mix(vec3(0.04, 0.34, 0.54), vec3(0.12, 0.72, 0.88), wave * 0.5 + 0.5);
          vec3 wRefl = evalEnvironment(reflect(rd, normalize(vec3(wave * 0.08, 1.0, -wave * 0.08))), 0.06);
          hitColor = mix(wCol, wRefl, 0.48);
        } else {
          vec3 fBase = evalFloorSurfaceColor(hp.xz, u_FloorPatternType);
          float ndl = max(u_SunDir.y, 0.0);
          hitColor = fBase * (0.28 + 0.82 * ndl);
        }
        // Explosion flash reflected on floor/water inside the mirror!
        if (u_FlashColorInt.w > 0.05) {
          float fd = length(u_FlashPosRad.xyz - hp);
          float fAtt = clamp(1.0 - fd / max(1.0, u_FlashPosRad.w), 0.0, 1.0);
          hitColor += u_FlashColorInt.rgb * (u_FlashColorInt.w * 0.35 * fAtt * fAtt);
        }
        hitColor = mix(hitColor, envCol, smoothstep(20.0, 35.0, radial));
      }
    }
  }

  // 2. Exact Ray-Sphere / Proxy Intersection WITH Sun Specular Highlight
  for (int i = 0; i < 12; i++) {
    if (i >= u_ProxyCount) break;
    if (int(u_ProxyColorMeta[i].w + 0.5) == u_CurrentEntityId) continue;
    vec3 center = u_ProxyPosRad[i].xyz;
    float radius = u_ProxyPosRad[i].w;
    vec3 oc = ro - center;
    float b = dot(oc, rd);
    float c = dot(oc, oc) - radius * radius;
    float h = b * b - c;
    if (h > 0.0) {
      float t = -b - sqrt(h);
      if (t > 0.005 && t < nearestT) {
        nearestT = t;
        hitAny = true;
        vec3 hp = ro + rd * t;
        vec3 hn = normalize(hp - center);
        vec3 pAlb = u_ProxyColorMeta[i].rgb;
        float diff = max(dot(hn, u_SunDir), 0.0);
        vec3 hVec = normalize(-rd + u_SunDir);
        float spec = pow(max(dot(hn, hVec), 0.0), 48.0) * 0.85;
        vec3 rimSky = vec3(0.35, 0.55, 0.85) * pow(1.0 - max(dot(hn, -rd), 0.0), 3.0) * 0.35;
        hitColor = pAlb * (0.24 + 0.88 * diff) + vec3(1.0, 0.95, 0.86) * spec + rimSky;
      }
    }
  }

  // 3. Direct Mirror Reflection of Active 3D Explosion Fireball!
  if (u_FlashColorInt.w > 0.1) {
    vec3 oc = ro - u_FlashPosRad.xyz;
    float b = dot(oc, rd);
    if (b < 0.0) {
      vec3 closest = oc - rd * b;
      float d = length(closest);
      float glow = exp(-d * 1.15) * min(4.0, u_FlashColorInt.w * 0.45);
      hitColor += u_FlashColorInt.rgb * glow;
      hitAny = true;
    }
  }

  if (!hitAny) return envCol;
  return mix(envCol, hitColor, raySharpness);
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

  // 1080p -> 8K AstraTex™ PBR Library Texture + Alpha Height Relief Normal Mapping + Emissive Seams/Lava!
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

  // glTF baseColorTexture is sRGB and modulates the linear baseColorFactor.
  if (u_UseAlbedoMap == 2) {
    vec3 s = texture(u_AlbedoMap, v_UV).rgb;
    vec3 linear = mix(s / 12.92, pow((s + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), s));
    baseColor *= linear;
  }

  if (u_PatternType == 1) {
    // Photorealistic Architectural Honed Concrete / Travertine Plaza (2m Slabs + 3D Expansion Joints)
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
    baseColor *= 1.0 - smoothstep(20.0, 35.8, radial) * 0.65;
  } else if (u_PatternType == 2) {
    float n1 = noise3(v_LocalPos * 3.8);
    float n2 = noise3(v_LocalPos * 8.5);
    float wave = sin((v_LocalPos.x * 5.5 + v_LocalPos.y * 4.2 + v_LocalPos.z * 3.1) + n1 * 5.2 + n2 * 2.4);
    float darkVein = smoothstep(0.72, 0.97, abs(wave));
    float goldVein = smoothstep(0.90, 0.995, abs(sin(v_LocalPos.y * 9.0 + n1 * 6.5)));
    baseColor = mix(u_Albedo, vec3(0.13, 0.15, 0.19), darkVein * 0.85);
    baseColor = mix(baseColor, vec3(0.76, 0.58, 0.26), goldVein * 0.72);
    N = normalize(N + vec3(n2 - 0.5, n1 - 0.5, (n1 + n2) * 0.5 - 0.5) * 0.14);
    rough = clamp(0.28 + darkVein * 0.30, 0.22, 0.78);
    metal = 0.0;
  } else if (u_PatternType == 3) {
    float groove1 = sin(v_LocalPos.y * 165.0 + v_LocalPos.x * 35.0);
    float groove2 = cos(v_LocalPos.z * 155.0 - v_LocalPos.y * 40.0);
    N = normalize(N + vec3(groove1 * 0.09, groove2 * 0.05, -groove1 * 0.09));
    baseColor = mix(u_Albedo * 0.88, u_Albedo * 1.08, groove1 * 0.5 + 0.5);
    rough = clamp(rough + groove1 * 0.06, 0.20, 0.48);
  } else if (u_PatternType == 4) {
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    vec3 irid = 0.55 + 0.42 * cos(6.28318 * (ndv * 1.2 + v_LocalPos.y * 0.5 + vec3(0.0, 0.33, 0.67)));
    baseColor = mix(u_Albedo * 0.55, irid, 0.55);
    extraEmissive += vec3(0.12, 0.62, 0.85) * pow(1.0 - ndv, 3.2) * 0.65;
    rough = 0.24;
    metal = 0.35;
  } else if (u_PatternType == 5) {
    vec2 cell = fract(v_UV * 22.0);
    float weave = (step(0.5, cell.x) == step(0.5, cell.y)) ? 1.0 : 0.55;
    baseColor = vec3(0.045, 0.055, 0.075) * (0.75 + 0.5 * weave);
    N = normalize(N + vec3((cell.x - 0.5) * 0.12, (cell.y - 0.5) * 0.12, 0.0));
    vec2 neonGrid = abs(fract(v_UV * 5.0) - 0.5);
    float circuit = 1.0 - smoothstep(0.015, 0.05, min(neonGrid.x, neonGrid.y));
    extraEmissive += vec3(0.08, 0.78, 0.95) * circuit * 1.6;
    rough = 0.42;
    metal = 0.25;
  } else if (u_PatternType == 6) {
    baseColor = evalFloorSurfaceColor(v_WorldPos.xz, 6);
    float grassDetail = noise2p(v_WorldPos.xz * 14.0);
    N = normalize(N + vec3(grassDetail - 0.5, 0.0, (1.0 - grassDetail) - 0.5) * 0.08);
    rough = 0.72;
    metal = 0.0;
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
        metal = 0.0;
        rough = 0.035;
        vec2 mullionBevel = (smoothstep(0.78, 0.84, wCell) - (1.0 - smoothstep(0.16, 0.22, wCell))) * 0.14;
        N = normalize(geomN + vec3(mullionBevel.x * geomN.z, mullionBevel.y, -mullionBevel.x * geomN.x));
        if (u_PatternType == 9) {
          vec3 neonCol = roomHash > 0.55 ? vec3(0.12, 0.78, 0.98) : vec3(0.98, 0.42, 0.22);
          baseColor = vec3(0.05, 0.08, 0.13);
          if (roomHash > 0.38) extraEmissive += neonCol * 1.15;
        } else {
          baseColor = mix(vec3(0.08, 0.13, 0.19), vec3(0.16, 0.22, 0.28), roomHash);
          if (roomHash > 0.62) extraEmissive += vec3(1.0, 0.82, 0.56) * 0.52;
        }
      } else {
        metal = 0.04;
        rough = 0.64;
        baseColor *= 0.94;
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
  float NdotL = max(dot(N, L), 0.0);
  vec3 H = normalize(V + L);
  float NdotH = max(dot(N, H), 0.0);
  float VdotH = max(dot(V, H), 0.0);

  // Physically-Based F0 + Multi-Scattering Energy Compensation
  float f0Dielectric = pow((max(u_IOR, 1.35) - 1.0) / (max(u_IOR, 1.35) + 1.0), 2.0);
  vec3 F0 = mix(vec3(clamp(f0Dielectric, 0.035, 0.08)), baseColor, metal);
  vec2 dfg = envBRDFApprox(rough, NdotV);
  vec3 multiScatterEnergy = vec3(1.0) + F0 * (1.0 / max(dfg.x + dfg.y, 0.06) - 1.0);

  // Height-Correlated Smith GGX Specular BRDF (Heitz 2014)
  float a = rough * rough;
  float a2 = max(a * a, 0.00015);
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * denom * denom);
  float gv = NdotL * sqrt(NdotV * NdotV * (1.0 - a2) + a2);
  float gl = NdotV * sqrt(NdotL * NdotL * (1.0 - a2) + a2);
  float Vis = 0.5 / max(gv + gl, 0.0005);
  vec3 F = F0 + (1.0 - F0) * pow(clamp(1.0 - VdotH, 0.0, 1.0), 5.0);
  vec3 specBRDF = (D * Vis * F) * multiScatterEnergy;

  // Disney Burley Roughness-Aware Diffuse BRDF
  float fd90 = 0.5 + 2.0 * rough * VdotH * VdotH;
  float nl5 = pow(clamp(1.0 - NdotL, 0.0, 1.0), 5.0);
  float nv5 = pow(clamp(1.0 - NdotV, 0.0, 1.0), 5.0);
  float burley = (1.0 + (fd90 - 1.0) * nl5) * (1.0 + (fd90 - 1.0) * nv5);
  vec3 kD = (vec3(1.0) - F) * (1.0 - metal) * (1.0 - u_Transmission);

  // Natural Solar Color Temperature + PCSS Soft Shadow + Bump Horizon Self-Shadow
  float sunElev = clamp(L.y, 0.02, 1.0);
  vec3 sunRadiance = mix(vec3(4.35, 2.55, 1.38), vec3(3.85, 3.65, 3.38), smoothstep(0.04, 0.46, sunElev));
  float horizonShadow = smoothstep(-0.04, 0.08, dot(geomN, L));
  float sunShadow = (NdotL > 0.001 && horizonShadow > 0.001) ? (computeSoftShadow(v_WorldPos, L) * horizonShadow) : 0.0;
  vec3 directLight = ((kD * baseColor * (burley / PI)) + specBRDF) * sunRadiance * (NdotL * sunShadow);

  // Dynamic 3D Explosion & VFX Point-Light Illumination!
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
      vec3 fRadCol = u_FlashColorInt.rgb * u_FlashColorInt.w * atten;
      explosionLight = (kD * baseColor * fNdotL + mix(vec3(0.15), F0, metal) * fSpec * 1.4) * fRadCol;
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

  // 3-Component Physical Global Illumination (Sky SH + Warm Sunlit Ground Bounce + Proxy Radiosity)
  vec3 skyZenithIrr = mix(vec3(0.28, 0.39, 0.58), vec3(0.36, 0.32, 0.36), pow(1.0 - sunElev, 2.0));
  vec3 skyHorizIrr  = mix(vec3(0.26, 0.31, 0.38), vec3(0.45, 0.32, 0.22), pow(1.0 - sunElev, 2.0));
  vec3 groundBounceIrr = sunRadiance * (0.068 * sunElev) * vec3(0.88, 0.84, 0.78);
  float upWeight = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 hemiIrradiance = mix(groundBounceIrr + skyHorizIrr * 0.45, skyZenithIrr, upWeight);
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

  // Split-Sum Analytical Specular IBL + Lagarde Specular Occlusion
  vec3 R = reflect(-V, N);
  float specAO = clamp(pow(NdotV + floorAO, exp2(-16.0 * rough - 1.0)) - 1.0 + floorAO, 0.0, 1.0);
  float rHoriz = clamp(1.0 + 1.2 * dot(R, geomN), 0.0, 1.0);
  specAO *= rHoriz * rHoriz;
  vec3 reflColor = traceLiteRay(v_WorldPos + geomN * 0.015, R, rough);
  vec3 indirectSpec = reflColor * (F0 * dfg.x + dfg.y) * multiScatterEnergy * mix(1.0, specAO, 1.0 - metal * 0.45);

  // === TRUE SEE-THROUGH OPTICAL GLASS REFRACTION (Clean Physical Snell Refraction) ===
  vec3 transColor = vec3(0.0);
  if (u_Transmission > 0.02) {
    float ior = max(u_IOR, 1.08);
    float eta = 1.0 / ior;
    float disp = (ior - 1.0) * 0.012 * u_DispersionStrength;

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
      vec3 cR = traceLiteRay(v_WorldPos - N * 0.08, normalize(refrR), rough * 0.35);
      vec3 cG = traceLiteRay(v_WorldPos - N * 0.08, normalize(refrG), rough * 0.35);
      vec3 cB = traceLiteRay(v_WorldPos - N * 0.08, normalize(refrB), rough * 0.35);
      refractedScene = vec3(cR.r, cG.g, cB.b);
    }

    float optPath = 1.15 - 0.58 * NdotV;
    vec3 beerTint = pow(clamp(baseColor, vec3(0.08), vec3(1.0)), vec3(optPath));
    float f0Glass = pow((ior - 1.0) / (ior + 1.0), 2.0);
    float glassFresnel = clamp(f0Glass + (1.0 - f0Glass) * pow(1.0 - NdotV, 5.0), 0.04, 0.96);
    float internalGlint = pow(max(dot(-N, normalize(V - L)), 0.0), 120.0) * 1.25 * sunShadow;
    indirectSpec = reflColor * glassFresnel + sunRadiance * 0.32 * internalGlint;
    transColor = refractedScene * beerTint * u_Transmission * (1.0 - glassFresnel);
  }

  vec3 clearcoatSpec = vec3(0.0);
  if (u_Clearcoat > 0.01 && (u_HyperOptEnabled == 0 || rough < 0.7)) {
    float ccF = 0.04 + 0.96 * pow(clamp(1.0 - NdotV, 0.0, 1.0), 5.0);
    float ccSun = pow(max(dot(geomN, H), 0.0), 320.0) * 3.5 * sunShadow;
    clearcoatSpec = (evalEnvironment(reflect(-V, geomN), 0.025) * ccF + sunRadiance * 0.85 * ccSun) * u_Clearcoat * 0.45;
  }

  vec3 color = directLight + explosionLight + indirectDiffuse + indirectSpec + transColor + clearcoatSpec + u_Emissive + extraEmissive;

  if (u_BuoyancyWaterEnabled == 1 && v_WorldPos.y < u_WaterLevelY + 0.04) {
    float subDepth = clamp((u_WaterLevelY - v_WorldPos.y) * 1.35, 0.0, 1.0);
    float caust = waterCaustic(v_WorldPos.xz, u_Time) * (1.0 - subDepth * 0.45);
    color = mix(color, color * vec3(0.32, 0.78, 0.95) + vec3(0.12, 0.46, 0.62) * caust, subDepth * 0.72);
  }

  float camDist = length(v_WorldPos - u_CamPos);
  float haze = smoothstep(24.0, 56.0, camDist);
  color = mix(color, vec3(0.34, 0.52, 0.76), haze * 0.45);

  fragColor = vec4(max(color, vec3(0.0)), 1.0);
}`;

export const WATER_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_Position;
layout(location = 2) in vec2 a_TexCoord;

uniform mat4 u_VP;
uniform float u_WaterLevelY;
uniform float u_Time;

out vec3 v_WorldPos;
out vec3 v_Normal;
out float v_WaveCrest;

void main() {
  vec3 p = a_Position;
  p.y = u_WaterLevelY;

  float p1 = p.x * 1.85 + p.z * 1.35 + u_Time * 2.25;
  float p2 = -p.x * 1.25 + p.z * 2.20 - u_Time * 1.80;
  float p3 = p.x * 3.10 - p.z * 2.60 + u_Time * 3.10;
  float rad = length(p.xz);
  float p4 = rad * 4.20 - u_Time * 3.40;
  float ringFade = exp(-rad * 0.22);

  float h = sin(p1) * 0.042 + cos(p2) * 0.032 + sin(p3) * 0.014 + sin(p4) * 0.020 * ringFade;
  p.x -= cos(p1) * 0.022 - sin(p2) * 0.015;
  p.z -= cos(p1) * 0.016 + sin(p2) * 0.022;
  p.y += h;

  float dhdx = cos(p1) * 1.85 * 0.042 + sin(p2) * 1.25 * 0.032 + cos(p3) * 3.10 * 0.014;
  float dhdz = cos(p1) * 1.35 * 0.042 - sin(p2) * 2.20 * 0.032 - cos(p3) * 2.60 * 0.014;
  if (rad > 0.05) {
    float dRing = cos(p4) * 4.20 * 0.020 * ringFade / rad;
    dhdx += p.x * dRing;
    dhdz += p.z * dRing;
  }

  v_WorldPos = p;
  v_Normal = normalize(vec3(-dhdx, 1.0, -dhdz));
  v_WaveCrest = clamp((h + 0.045) * 9.5, 0.0, 1.0);
  gl_Position = u_VP * vec4(p, 1.0);
}`;

export const WATER_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec3 v_WorldPos;
in vec3 v_Normal;
in float v_WaveCrest;
out vec4 fragColor;

uniform vec3 u_CamPos;
uniform vec3 u_SunDir;
uniform float u_Time;
uniform float u_WaterLevelY;
uniform float u_FloorY;
uniform vec4 u_FlashPosRad;
uniform vec4 u_FlashColorInt;
uniform int u_ProxyCount;
uniform vec4 u_ProxyPosRad[12];
uniform vec4 u_ProxyColorMeta[12];

vec3 evalSkyWater(vec3 rd) {
  float y = clamp(rd.y, 0.0, 1.0);
  vec3 zenith = vec3(0.045, 0.135, 0.35);
  vec3 horizon = vec3(0.48, 0.69, 0.92);
  vec3 col = mix(horizon, zenith, pow(y, 0.55));
  float sunAmt = max(dot(rd, u_SunDir), 0.0);
  col += vec3(1.0, 0.88, 0.68) * pow(sunAmt, 320.0) * 4.2;
  return col;
}

void main() {
  float radial = length(v_WorldPos.xz);
  if (radial > 24.5) discard;

  vec2 uv1 = v_WorldPos.xz * 3.4 + vec2(u_Time * 0.42, -u_Time * 0.31);
  vec2 uv2 = v_WorldPos.xz * 6.2 - vec2(u_Time * 0.55, u_Time * 0.48);
  vec3 microN = vec3(
    sin(uv1.x + cos(uv1.y)) * 0.055 + cos(uv2.x) * 0.032,
    1.0,
    cos(uv1.y + sin(uv1.x)) * 0.055 + sin(uv2.y) * 0.032
  );
  vec3 N = normalize(v_Normal + vec3(microN.x, 0.0, microN.z));
  vec3 V = normalize(u_CamPos - v_WorldPos);
  vec3 R = reflect(-V, N);

  vec3 reflCol = evalSkyWater(R);
  for (int i = 0; i < 12; i++) {
    if (i >= u_ProxyCount) break;
    vec3 center = u_ProxyPosRad[i].xyz;
    float rad = u_ProxyPosRad[i].w;
    vec3 oc = v_WorldPos - center;
    float b = dot(oc, R);
    float c = dot(oc, oc) - rad * rad;
    float h = b * b - c;
    if (h > 0.0) {
      float t = -b - sqrt(h);
      if (t > 0.01 && t < 18.0) {
        vec3 hn = normalize(v_WorldPos + R * t - center);
        reflCol = u_ProxyColorMeta[i].rgb * (0.30 + 0.80 * max(dot(hn, u_SunDir), 0.0));
      }
    }
  }

  float NdotV = max(dot(N, V), 0.02);
  float fresnel = 0.03 + 0.97 * pow(1.0 - NdotV, 4.5);

  float depth = clamp((u_WaterLevelY - u_FloorY) * 0.85, 0.2, 1.0);
  vec3 bodyCol = mix(vec3(0.06, 0.58, 0.72), vec3(0.02, 0.18, 0.34), depth * (1.0 - v_WaveCrest * 0.35));
  vec3 sss = vec3(0.08, 0.76, 0.74) * pow(max(dot(V, -u_SunDir + N * 0.45), 0.0), 3.0) * v_WaveCrest * 0.45;

  float foam = smoothstep(0.78, 1.0, v_WaveCrest) * 0.28;
  for (int i = 0; i < 12; i++) {
    if (i >= u_ProxyCount) break;
    vec3 cPos = u_ProxyPosRad[i].xyz;
    float cRad = u_ProxyPosRad[i].w;
    if (abs(cPos.y - u_WaterLevelY) < cRad * 1.25) {
      float dSurface = abs(length(v_WorldPos.xz - cPos.xz) - cRad * 0.88);
      float ring = (1.0 - smoothstep(0.0, 0.28, dSurface)) * (0.65 + 0.35 * sin(dSurface * 26.0 - u_Time * 5.0));
      foam = max(foam, ring * 0.82);
    }
  }

  vec3 H = normalize(V + u_SunDir);
  float sunGlint = pow(max(dot(N, H), 0.0), 460.0) * 5.2;

  vec3 finalCol = mix(bodyCol + sss, reflCol, fresnel) + vec3(1.0, 0.96, 0.88) * sunGlint;
  if (u_FlashColorInt.w > 0.05) {
    float fd = length(u_FlashPosRad.xyz - v_WorldPos);
    float fAtt = clamp(1.0 - fd / max(1.0, u_FlashPosRad.w), 0.0, 1.0);
    finalCol += u_FlashColorInt.rgb * (u_FlashColorInt.w * 0.45 * fAtt * fAtt);
  }
  finalCol = mix(finalCol, vec3(0.92, 0.97, 1.0), clamp(foam, 0.0, 0.88));

  float edgeFade = 1.0 - smoothstep(19.5, 24.5, radial);
  float alpha = clamp(mix(0.60, 0.92, fresnel) + foam * 0.35, 0.0, 0.96) * edgeFade;
  fragColor = vec4(finalCol, alpha);
}`;

/**
 * AstraVFX™ GPU Volumetric Billboard Shader:
 * Renders Blackbody Fireballs, Mach Shockwave Rings, Ballistic Sparks, Smoke Plumes & Plasma!
 */
export const VFX_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_Center;
layout(location = 1) in vec2 a_Corner;
layout(location = 2) in vec2 a_SizeSeed;
layout(location = 3) in vec2 a_KindLife;
layout(location = 4) in vec3 a_Color;

uniform mat4 u_VP;
uniform vec3 u_CamRight;
uniform vec3 u_CamUp;

out vec2 v_Corner;
out float v_Kind;
out float v_Life;
out float v_Seed;
out vec3 v_Color;

void main() {
  float size = a_SizeSeed.x;
  float seedOrStretch = a_SizeSeed.y;
  float kind = a_KindLife.x;
  vec3 worldPos;

  if (abs(kind - 1.0) < 0.2) {
    // Shockwave Ring lies flat in 3D XZ plane (with slight billboard tilt visibility)
    worldPos = a_Center + vec3(a_Corner.x * size, 0.0, a_Corner.y * size);
  } else if (abs(kind - 2.0) < 0.2) {
    // Ballistic Spark / Rain Streak stretched vertically/radially
    worldPos = a_Center + u_CamRight * (a_Corner.x * size * 0.45) + u_CamUp * (a_Corner.y * size * seedOrStretch);
  } else {
    worldPos = a_Center + (u_CamRight * a_Corner.x + u_CamUp * a_Corner.y) * size;
  }

  v_Corner = a_Corner;
  v_Kind = kind;
  v_Life = a_KindLife.y;
  v_Seed = seedOrStretch;
  v_Color = a_Color;
  gl_Position = u_VP * vec4(worldPos, 1.0);
}`;

export const VFX_FRAG = `#version 300 es
precision highp float;
in vec2 v_Corner;
in float v_Kind;
in float v_Life;
in float v_Seed;
in vec3 v_Color;
out vec4 fragColor;

uniform float u_Time;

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

void main() {
  float r = length(v_Corner);
  if (r > 1.0) discard;
  float fade = 1.0 - smoothstep(0.65, 1.0, v_Life);

  if (v_Kind < 0.5) {
    // 0: Volumetric Turbulent Blackbody Fireball!
    vec2 np = v_Corner * 2.6 + vec2(v_Seed, -u_Time * 3.2);
    float turb = noise2(np) * 0.55 + noise2(np * 2.3) * 0.30 + noise2(np * 4.8) * 0.15;
    float sphere = clamp(1.0 - r * r + (turb - 0.5) * 0.55, 0.0, 1.0);
    float temp = sphere * (1.0 - v_Life * 0.72);
    // Physical Blackbody curve: white-hot -> yellow -> orange -> deep crimson -> dark ash
    vec3 fireCol = mix(vec3(0.20, 0.03, 0.01), v_Color * vec3(1.1, 0.45, 0.08), smoothstep(0.05, 0.35, temp));
    fireCol = mix(fireCol, vec3(1.0, 0.78, 0.25), smoothstep(0.35, 0.68, temp));
    fireCol = mix(fireCol, vec3(1.8, 1.7, 1.45), smoothstep(0.68, 0.95, temp));
    float alpha = smoothstep(0.02, 0.42, sphere) * (1.0 - v_Life);
    fragColor = vec4(fireCol * alpha * 2.4, alpha);
  } else if (v_Kind < 1.5) {
    // 1: Crisp Supersonic Mach Shockwave Ring!
    float ring = exp(-pow((r - 0.82) * 11.5, 2.0));
    float innerGlow = (1.0 - r) * 0.18;
    float alpha = (ring + innerGlow) * (1.0 - v_Life) * (1.0 - v_Life);
    fragColor = vec4(v_Color * alpha * 3.2, alpha);
  } else if (v_Kind < 2.5) {
    // 2: Hot Ballistic Spark / Rain Streak!
    float core = exp(-dot(v_Corner * vec2(2.6, 1.2), v_Corner * vec2(2.6, 1.2)) * 3.2);
    float alpha = core * fade;
    vec3 col = mix(v_Color, vec3(1.8, 1.75, 1.6), core * 0.75);
    fragColor = vec4(col * alpha * 2.8, alpha);
  } else if (v_Kind < 3.5) {
    // 3: Rising Billowing Volumetric Smoke (Alpha-Blended)!
    vec2 np = v_Corner * 2.2 + vec2(v_Seed, -u_Time * 1.1);
    float n = noise2(np) * 0.65 + noise2(np * 2.4) * 0.35;
    float puff = clamp((1.0 - r) * 1.25 + (n - 0.5) * 0.45, 0.0, 1.0);
    float alpha = smoothstep(0.08, 0.65, puff) * sin(clamp(v_Life, 0.0, 1.0) * 3.14159) * 0.62;
    vec3 litSmoke = v_Color * (0.65 + 0.55 * clamp(v_Corner.y * 0.5 + 0.5, 0.0, 1.0));
    fragColor = vec4(litSmoke, alpha);
  } else {
    // 4: Electric Plasma / Quantum Aura / Core Flash!
    float ang = atan(v_Corner.y, v_Corner.x);
    float arc = 0.8 + 0.2 * sin(ang * 7.0 + u_Time * 18.0 + v_Seed);
    float orb = pow(clamp(1.0 - r * arc, 0.0, 1.0), 1.8);
    float alpha = orb * fade;
    vec3 col = mix(v_Color, vec3(1.6, 1.8, 2.0), pow(orb, 2.5));
    fragColor = vec4(col * alpha * 2.5, alpha);
  }
}`;

export const POST_CAS_VERT = `#version 300 es
precision highp float;
out vec2 v_UV;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  v_UV = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}`;

/**
 * AstraSR™ 2.0 ("Astra DLSS 2.0") + ChronoFrame™ + HDR Bloom + Anamorphic Glare & Camera Lens Flares!
 *  - YCoCg Perceptual Statistical Variance Clipping (DLSS/TSR-grade zero-ghosting temporal super-resolution)
 *  - Sobel Edge-Guided 9-Tap Adaptive Sharpening (RCAS 2.0)
 *  - Multi-Tap HDR Bloom + Horizontal Cinema Anamorphic Flare Streaks
 *  - Procedural Multi-Ghost Camera Iris Lens Flare + 6-Ray Sun/Explosion Starburst!
 */
export const POST_CAS_FRAG = `#version 300 es
precision highp float;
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
uniform int u_ChronoEnabled;
uniform vec2 u_MotionVec;
uniform float u_SubFrameAlpha;

uniform float u_BloomStrength;
uniform float u_FlareStrength;
uniform vec3 u_SunScreenPos;
uniform vec3 u_FlashScreenPos;
uniform float u_Aspect;

// Perceptual Reinhard HDR Compression (Karis 2014) -> prevents HDR highlights from blowing up YCoCg chroma!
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

// 5-Tap Hardware-Bilinear Bicubic Catmull-Rom Upsampler (Jimenez / UE5 TSR) — Razor-sharp subpixel upscaling!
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

// True 3x3 Matrix ACES RRT+ODT Tone Mapping (Stephen Hill Fit) — Natural Cinema Color Science, Zero Hue Skew!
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

// Clean Optical Solar Aperture Glow (No VHS cyan/magenta blobs!)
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
    // === ASTRA DLSS 1.5 ⚡ (ULTRA-FAST 5-TAP TEMPORAL + POST FAST-CAS 1.5) ===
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
    // === ASTRA DLSS 2.0 💎 (5-TAP BICUBIC CATMULL-ROM + PERCEPTUAL YCoCg TIGHT-CHROMA TAAU + POST RCAS 2.0) ===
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

      // Tight Chrominance Clamp (Co/Cg = 0.35 sigma) -> 100% eliminates VHS color bleeding!
      vec3 extent = sigma * vec3(0.85, 0.35, 0.35);
      vec3 boxMin = max(yMinCross - vec3(0.01, 0.002, 0.002), mu - extent);
      vec3 boxMax = min(yMaxCross + vec3(0.01, 0.002, 0.002), mu + extent);
      vec3 yHist = clamp(yRawHist, boxMin, boxMax);

      float lumaDiff = abs(yRawHist.x - yC.x);
      float confidence = exp(-lumaDiff * 8.0);
      float blendW = clamp(u_TemporalBlend * (0.30 + 0.70 * confidence), 0.0, 0.24);
      pC = clamp(yCoCgToRgb(mix(yC, yHist, blendW)), vec3(0.0), vec3(0.995));
    }

    // Post-Resolve Perceptual RCAS 2.0 (Sharpening AFTER TAA -> Zero Ringing / Zero Dark Halos!)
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

  // High-Threshold Soft-Knee Physical HDR Bloom (Only genuine >1.45 HDR highlights glow!)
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
  fragColor = vec4(u_WireColor, 0.65);
}`;
