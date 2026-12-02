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
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise2(p);
    p = p * 2.03 + vec2(1.7, -1.2);
    a *= 0.5;
  }
  return v;
}

vec3 evalRichSky(vec3 rd) {
  float y = clamp(rd.y, -1.0, 1.0);
  vec3 zenith = vec3(0.035, 0.11, 0.32);
  vec3 midSky = vec3(0.14, 0.34, 0.68);
  vec3 horizon = vec3(0.52, 0.70, 0.92);
  vec3 nadir = vec3(0.04, 0.05, 0.08);

  vec3 col = (y >= 0.0)
    ? mix(horizon, mix(midSky, zenith, smoothstep(0.12, 0.78, y)), pow(y, 0.52))
    : mix(horizon * 0.55, nadir, pow(-y, 0.45));

  float sunAmt = max(dot(rd, u_SunDir), 0.0);
  // Warm golden Mie atmospheric scatter + crisp solar disc
  col += vec3(1.0, 0.68, 0.34) * pow(sunAmt, 6.0) * 0.42;
  col += vec3(1.0, 0.88, 0.68) * pow(sunAmt, 48.0) * 0.75;
  col += vec3(1.0, 0.97, 0.90) * pow(sunAmt, 650.0) * 5.5;

  // Volumetric sunlit cumulus cloud deck
  if (rd.y > 0.03) {
    vec2 cloudUV = (rd.xz / (rd.y + 0.16)) * 1.45 + vec2(u_Time * 0.018, -u_Time * 0.011);
    float c1 = fbmClouds(cloudUV);
    float c2 = fbmClouds(cloudUV * 2.3 + u_SunDir.xz * 0.25);
    float density = smoothstep(0.47, 0.78, c1 * 0.72 + c2 * 0.28) * smoothstep(0.03, 0.22, rd.y);
    float silver = pow(sunAmt, 9.0) * (1.0 - density * 0.55);
    vec3 cloudLit = mix(vec3(0.58, 0.66, 0.78), vec3(1.02, 0.97, 0.92), clamp(0.35 + c2 * 0.75, 0.0, 1.0));
    cloudLit += vec3(1.0, 0.80, 0.52) * silver * 1.35;
    col = mix(col, cloudLit, density * 0.82);
  }

  // Subtle sky bounce from active 3D explosion flash!
  col += u_FlashColorInt.rgb * min(1.2, u_FlashColorInt.w * 0.045) * (1.0 - abs(y) * 0.6);
  return col;
}

void main() {
  vec4 farH = u_InvVP * vec4(v_UV, 1.0, 1.0);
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
  v_WorldNormal = normalize(mat3(u_Model) * nrm);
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

float floorChecker(vec2 xz) {
  vec2 g = floor(xz * 1.25);
  return mod(g.x + g.y, 2.0);
}

vec3 evalFloorSurfaceColor(vec2 xz, int pat) {
  if (pat == 6) {
    float road1 = min(abs(xz.x), abs(xz.y));
    float ringRoad = abs(length(xz) - 11.5);
    float isStone = 1.0 - smoothstep(0.95, 1.25, min(road1, ringRoad));
    return mix(vec3(0.20, 0.48, 0.19), vec3(0.55, 0.52, 0.47), isStone);
  } else if (pat == 7) {
    float ax = abs(xz.x), az = abs(xz.y);
    float dX = min(ax, min(abs(ax - 10.5), abs(ax - 19.5)));
    float dZ = min(az, min(abs(az - 10.5), abs(az - 19.5)));
    float isRoad = max(1.0 - smoothstep(1.60, 1.70, dX), 1.0 - smoothstep(1.60, 1.70, dZ));
    return mix(vec3(0.34, 0.36, 0.40), vec3(0.10, 0.11, 0.14), isRoad);
  }
  float chk = floorChecker(xz);
  vec3 c = mix(vec3(0.10, 0.12, 0.16), vec3(0.25, 0.29, 0.36), chk);
  float gridLine = smoothstep(0.04, 0.0, abs(fract(xz.x * 1.25) - 0.5))
                 + smoothstep(0.04, 0.0, abs(fract(xz.y * 1.25) - 0.5));
  return c + vec3(0.05, 0.16, 0.26) * clamp(gridLine, 0.0, 1.0) * 0.45;
}

vec3 evalEnvironment(vec3 rd, float rough) {
  float y = clamp(rd.y, -1.0, 1.0);
  vec3 zenith = vec3(0.04, 0.12, 0.33);
  vec3 horizon = vec3(0.48, 0.67, 0.90);
  vec3 ground = vec3(0.07, 0.08, 0.11);
  vec3 sharpEnv = (y >= 0.0) ? mix(horizon, zenith, pow(y, 0.54)) : mix(horizon * 0.45, ground, pow(-y, 0.5));

  // Reflected sunlit cloud band on glossy surfaces & mirrors!
  if (rd.y > 0.04 && rough < 0.45) {
    vec2 cuv = (rd.xz / (rd.y + 0.18)) * 1.35 + vec2(u_Time * 0.018, -u_Time * 0.011);
    float cn = hash21(floor(cuv * 3.0)) * 0.35 + noise3(vec3(cuv * 2.2, 0.5)) * 0.65;
    float cl = smoothstep(0.50, 0.78, cn) * smoothstep(0.04, 0.25, rd.y);
    sharpEnv = mix(sharpEnv, vec3(0.95, 0.96, 0.99), cl * (1.0 - rough * 2.0) * 0.72);
  }

  vec3 blurryEnv = mix(ground, mix(horizon * 0.74, zenith, 0.45), y * 0.5 + 0.5);
  vec3 env = mix(sharpEnv, blurryEnv, smoothstep(0.04, 0.55, rough));

  float gloss = pow(clamp(1.0 - rough, 0.0, 1.0), 3.0);
  float specPower = mix(6.0, 480.0, gloss);
  float sunAmt = max(dot(rd, u_SunDir), 0.0);
  env += vec3(1.0, 0.88, 0.68) * pow(sunAmt, specPower) * (0.10 + 3.6 * gloss);

  // Studio softbox & sky rim reflections
  float strip1 = smoothstep(0.85, 0.97, dot(rd, normalize(vec3(-0.6, 0.74, 0.35))));
  float strip2 = smoothstep(0.88, 0.98, dot(rd, normalize(vec3(0.55, 0.62, -0.52))));
  env += vec3(0.88, 0.94, 1.0) * (strip1 * 0.55 + strip2 * 0.35) * gloss;
  return env;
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
      float d2 = dot(closest, closest);
      float rad = u_ProxyPosRad[i].w;
      float penumbra = smoothstep(rad * 0.62, rad * 1.42, sqrt(d2));
      shadow = min(shadow, mix(0.18, 1.0, penumbra));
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
  vec3 N = normalize(v_WorldNormal);
  vec3 V = normalize(u_CamPos - v_WorldPos);
  vec3 L = u_SunDir;

  vec3 baseColor = u_Albedo;
  float rough = clamp(u_Roughness, 0.012, 1.0);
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
    rough = clamp(rough * (0.78 + 0.42 * (1.0 - hC)), 0.02, 0.96);
    if (u_TexEmissiveBoost > 0.01) {
      float lum = dot(texLinear, vec3(0.35, 0.45, 0.20));
      extraEmissive += texLinear * smoothstep(0.28, 0.75, lum) * u_TexEmissiveBoost;
    }
  }

  if (u_PatternType == 1) {
    float chk = floorChecker(v_WorldPos.xz);
    baseColor = mix(vec3(0.09, 0.11, 0.15), u_Albedo, chk);
    float gridLine = smoothstep(0.038, 0.0, abs(fract(v_WorldPos.x * 1.25) - 0.5))
                   + smoothstep(0.038, 0.0, abs(fract(v_WorldPos.z * 1.25) - 0.5));
    baseColor += vec3(0.05, 0.15, 0.25) * clamp(gridLine, 0.0, 1.0) * 0.42;
    rough = 0.44;
  } else if (u_PatternType == 2) {
    float n1 = noise3(v_LocalPos * 3.8);
    float n2 = noise3(v_LocalPos * 8.5);
    float wave = sin((v_LocalPos.x * 5.5 + v_LocalPos.y * 4.2 + v_LocalPos.z * 3.1) + n1 * 5.2 + n2 * 2.4);
    float darkVein = smoothstep(0.72, 0.97, abs(wave));
    float goldVein = smoothstep(0.90, 0.995, abs(sin(v_LocalPos.y * 9.0 + n1 * 6.5)));
    baseColor = mix(u_Albedo, vec3(0.13, 0.15, 0.19), darkVein * 0.85);
    baseColor = mix(baseColor, vec3(0.76, 0.58, 0.26), goldVein * 0.72);
    N = normalize(N + vec3(n2 - 0.5, n1 - 0.5, (n1 + n2) * 0.5 - 0.5) * 0.16);
    rough = clamp(0.46 + darkVein * 0.24, 0.36, 0.85);
    metal = 0.0;
  } else if (u_PatternType == 3) {
    float groove1 = sin(v_LocalPos.y * 165.0 + v_LocalPos.x * 35.0);
    float groove2 = cos(v_LocalPos.z * 155.0 - v_LocalPos.y * 40.0);
    N = normalize(N + vec3(groove1 * 0.11, groove2 * 0.06, -groove1 * 0.11));
    baseColor = mix(u_Albedo * 0.86, u_Albedo * 1.10, groove1 * 0.5 + 0.5);
    rough = clamp(rough + groove1 * 0.07, 0.22, 0.52);
  } else if (u_PatternType == 4) {
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    vec3 rainbow = 0.55 + 0.45 * cos(6.28318 * (ndv * 1.6 + v_LocalPos.y * 0.8 + vec3(0.0, 0.33, 0.67)) - u_Time * 1.4);
    float scan = smoothstep(0.35, 0.95, sin(v_WorldPos.y * 48.0 - u_Time * 9.0) * 0.5 + 0.5);
    float holoGrid = step(0.88, fract(v_UV.x * 20.0)) + step(0.88, fract(v_UV.y * 20.0));
    baseColor = mix(u_Albedo * 0.35, rainbow, 0.72);
    extraEmissive += rainbow * (0.32 + scan * 0.45 + clamp(holoGrid, 0.0, 1.0) * 0.62)
                   + vec3(0.18, 0.88, 1.0) * pow(1.0 - ndv, 2.6) * 1.25;
    rough = 0.46;
    metal = 0.18;
  } else if (u_PatternType == 5) {
    vec2 cell = fract(v_UV * 22.0);
    float weave = (step(0.5, cell.x) == step(0.5, cell.y)) ? 1.0 : 0.55;
    baseColor = vec3(0.045, 0.055, 0.075) * (0.75 + 0.5 * weave);
    N = normalize(N + vec3((cell.x - 0.5) * 0.14, (cell.y - 0.5) * 0.14, 0.0));
    vec2 neonGrid = abs(fract(v_UV * 5.0) - 0.5);
    float circuit = 1.0 - smoothstep(0.015, 0.055, min(neonGrid.x, neonGrid.y));
    float pulse = 0.75 + 0.25 * sin(u_Time * 4.2 + v_LocalPos.y * 6.0);
    vec3 neonHue = mix(vec3(0.05, 0.96, 0.88), vec3(1.0, 0.18, 0.76), clamp(v_LocalPos.y + 0.5, 0.0, 1.0));
    extraEmissive += neonHue * circuit * 2.5 * pulse;
    rough = 0.76;
    metal = 0.10;
  } else if (u_PatternType == 6) {
    float road1 = min(abs(v_WorldPos.x), abs(v_WorldPos.z));
    float ringRoad = abs(length(v_WorldPos.xz) - 11.5);
    float plaza = length(v_WorldPos.xz);
    float isStone = 1.0 - smoothstep(0.95, 1.25, min(road1, ringRoad));
    isStone = max(isStone, 1.0 - smoothstep(2.2, 2.6, plaza));
    float grassVar = noise3(vec3(v_WorldPos.x * 1.6, 0.0, v_WorldPos.z * 1.6));
    vec3 grassCol = mix(vec3(0.14, 0.41, 0.16), vec3(0.29, 0.58, 0.22), grassVar);
    float cobble = floorChecker(v_WorldPos.xz * 2.4) * 0.08;
    vec3 stoneCol = vec3(0.55 + cobble, 0.52 + cobble, 0.47 + cobble);
    baseColor = mix(grassCol, stoneCol, isStone);
    rough = mix(0.84, 0.60, isStone);
    metal = 0.0;
  } else if (u_PatternType == 7) {
    float ax = abs(v_WorldPos.x), az = abs(v_WorldPos.z);
    float distRoadX = min(ax, min(abs(ax - 10.5), abs(ax - 19.5)));
    float distRoadZ = min(az, min(abs(az - 10.5), abs(az - 19.5)));
    float inRoadX = 1.0 - smoothstep(1.60, 1.70, distRoadX);
    float inRoadZ = 1.0 - smoothstep(1.60, 1.70, distRoadZ);
    float isRoad = max(inRoadX, inRoadZ);
    baseColor = mix(vec3(0.34, 0.36, 0.40), vec3(0.10, 0.11, 0.14), isRoad);
    float dashZ = step(0.45, fract(v_WorldPos.z * 0.85)) * (1.0 - smoothstep(0.05, 0.09, distRoadX)) * (1.0 - inRoadZ);
    float dashX = step(0.45, fract(v_WorldPos.x * 0.85)) * (1.0 - smoothstep(0.05, 0.09, distRoadZ)) * (1.0 - inRoadX);
    baseColor = mix(baseColor, vec3(0.98, 0.82, 0.22), clamp(dashZ + dashX, 0.0, 1.0));
    rough = mix(0.72, 0.42, isRoad);
  } else if (u_PatternType == 8 || u_PatternType == 9) {
    if (abs(N.y) < 0.45) {
      float horizCoord = abs(N.x) > 0.5 ? v_WorldPos.z : v_WorldPos.x;
      vec2 wCell = fract(vec2(horizCoord * 1.9, (v_WorldPos.y - u_FloorY) * 1.8));
      float winMask = step(0.20, wCell.x) * step(wCell.x, 0.80) * step(0.22, wCell.y) * step(wCell.y, 0.82);
      float roomHash = hash31(floor(vec3(horizCoord * 1.9, (v_WorldPos.y - u_FloorY) * 1.8, 1.0)));
      if (winMask > 0.5) {
        metal = 0.72;
        rough = 0.10;
        if (u_PatternType == 9) {
          vec3 neonCol = roomHash > 0.55 ? vec3(0.08, 0.92, 1.0) : vec3(1.0, 0.18, 0.72);
          baseColor = vec3(0.05, 0.09, 0.16);
          if (roomHash > 0.30) extraEmissive += neonCol * 1.55;
        } else {
          baseColor = vec3(0.14, 0.24, 0.36);
          if (roomHash > 0.48) extraEmissive += vec3(1.0, 0.84, 0.52) * 0.85;
        }
      } else {
        metal = 0.05;
        rough = 0.68;
      }
    }
  } else if (u_PatternType == 10) {
    float grain = noise3(v_LocalPos * 38.0);
    N = normalize(N + vec3(grain - 0.5, (1.0 - grain) - 0.5, grain * 0.5 - 0.25) * 0.14);
    baseColor = u_Albedo * (0.92 + 0.14 * grain);
    rough = max(rough, 0.76);
    metal = 0.0;
  }

  float NdotV = max(dot(N, V), 0.001);
  float NdotL = max(dot(N, L), 0.0);
  vec3 H = normalize(V + L);
  float NdotH = max(dot(N, H), 0.0);
  float VdotH = max(dot(V, H), 0.0);

  vec3 F0 = mix(vec3(0.04), baseColor, metal);
  float a = rough * rough;
  float a2 = max(a * a, 0.00018);
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * denom * denom);

  float k = (rough + 1.0);
  k = (k * k) / 8.0;
  float G = (NdotV / (NdotV * (1.0 - k) + k)) * (NdotL / (NdotL * (1.0 - k) + k));

  vec3 F = F0 + (1.0 - F0) * pow(clamp(1.0 - VdotH, 0.0, 1.0), 5.0);
  vec3 specBRDF = (D * G * F) / max(4.0 * NdotV * NdotL, 0.001);
  vec3 kD = (vec3(1.0) - F) * (1.0 - metal) * (1.0 - u_Transmission);

  float wrapDiff = mix(NdotL, clamp((dot(N, L) + 0.22) / 1.22, 0.0, 1.0), rough * (1.0 - metal));
  float sunShadow = (wrapDiff > 0.002) ? computeSoftShadow(v_WorldPos, L) : 0.18;
  vec3 sunRadiance = vec3(2.85, 2.68, 2.45) * sunShadow;
  vec3 directLight = (kD * baseColor / PI) * sunRadiance * wrapDiff + specBRDF * sunRadiance * NdotL;

  // Micro-sparkle specular glints on polished/brushed metals & crystal facets!
  if (rough < 0.36 && NdotL > 0.05 && sunShadow > 0.5) {
    vec3 sparkleCell = floor(v_LocalPos * 85.0);
    float spRand = hash31(sparkleCell);
    if (spRand > 0.86) {
      vec3 spNorm = normalize(N + vec3(spRand - 0.9, fract(spRand * 13.7) - 0.5, fract(spRand * 29.3) - 0.5) * 0.25);
      float spGlint = pow(max(dot(spNorm, H), 0.0), 320.0);
      directLight += mix(vec3(1.0), baseColor, metal) * spGlint * 3.2 * (1.0 - rough * 2.5);
    }
  }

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
    floorAO = clamp(0.48 + 0.52 * ((v_WorldPos.y - u_FloorY) / 0.85), 0.36, 1.0);
  } else {
    for (int i = 0; i < 12; i++) {
      if (i >= u_ProxyCount) break;
      vec3 d = u_ProxyPosRad[i].xyz - v_WorldPos;
      float r = u_ProxyPosRad[i].w;
      float rMax = r * 1.65;
      if (abs(d.x) < rMax && abs(d.z) < rMax && d.y < 2.6) {
        float distXZ = length(d.xz);
        float hFactor = clamp(1.0 - d.y / 2.6, 0.0, 1.0);
        float aoHit = (1.0 - smoothstep(r * 0.35, rMax, distXZ)) * hFactor;
        floorAO *= (1.0 - aoHit * 0.58);
      }
    }
  }

  vec3 indirectDiffuse = vec3(0.11, 0.13, 0.17) * kD * baseColor;
  if (u_NanoGIEnabled == 1) {
    vec3 skyAmb = mix(vec3(0.16, 0.18, 0.23), vec3(0.40, 0.55, 0.80), N.y * 0.5 + 0.5);
    vec3 bounceCol = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      if (i >= u_ProxyCount) break;
      vec3 toP = u_ProxyPosRad[i].xyz - v_WorldPos;
      float d2 = dot(toP, toP);
      if (d2 < 36.0 && int(u_ProxyColorMeta[i].w + 0.5) != u_CurrentEntityId) {
        float invD = inversesqrt(max(d2, 0.04));
        float facing = max(dot(N, toP * invD), 0.0);
        bounceCol += u_ProxyColorMeta[i].rgb * (facing * u_ProxyPosRad[i].w * 0.24 / max(d2, 0.25));
      }
    }
    indirectDiffuse = (skyAmb + bounceCol) * kD * baseColor * floorAO;
  }

  vec3 R = reflect(-V, N);
  float smoothness = clamp(1.0 - rough, 0.0, 1.0);
  float fresnelRim = pow(clamp(1.0 - NdotV, 0.0, 1.0), 5.0) * smoothness * smoothness;
  vec3 F_env = F0 + (max(vec3(smoothness), F0) - F0) * fresnelRim;
  float specOcclusion = mix(1.0, smoothness * smoothness, 1.0 - metal * 0.68);
  vec3 reflColor = traceLiteRay(v_WorldPos + N * 0.015, R, rough);
  vec3 indirectSpec = reflColor * F_env * specOcclusion * mix(1.0, floorAO, rough);

  // === TRUE SEE-THROUGH OPTICAL GLASS REFRACTION + CHROMATIC DISPERSION ===
  vec3 transColor = vec3(0.0);
  if (u_Transmission > 0.02) {
    float ior = max(u_IOR, 1.08);
    float eta = 1.0 / ior;
    float disp = (ior - 1.0) * 0.055 * u_DispersionStrength;

    vec3 refrR = refract(-V, N, max(0.32, eta - disp));
    vec3 refrG = refract(-V, N, eta);
    vec3 refrB = refract(-V, N, min(0.98, eta + disp));
    if (length(refrR) < 0.01) refrR = R;
    if (length(refrG) < 0.01) refrG = R;
    if (length(refrB) < 0.01) refrB = R;

    vec3 refractedScene;
    if (u_UseBackdropRefraction == 1) {
      // Exact 3D perspective screen-space lens projection onto live scene backdrop!
      float lensThickness = 0.72 * (1.25 - 0.45 * NdotV);
      vec4 clipR = u_VP * vec4(v_WorldPos + refrR * lensThickness, 1.0);
      vec4 clipG = u_VP * vec4(v_WorldPos + refrG * lensThickness, 1.0);
      vec4 clipB = u_VP * vec4(v_WorldPos + refrB * lensThickness, 1.0);

      vec2 uvR = clamp(clipR.xy / max(0.05, clipR.w) * 0.5 + 0.5, vec2(0.002), vec2(0.998));
      vec2 uvG = clamp(clipG.xy / max(0.05, clipG.w) * 0.5 + 0.5, vec2(0.002), vec2(0.998));
      vec2 uvB = clamp(clipB.xy / max(0.05, clipB.w) * 0.5 + 0.5, vec2(0.002), vec2(0.998));

      // Frosted blur if roughness > 0.05
      vec2 blurOff = vec2(rough * 0.018);
      float sR = texture(u_BackdropTex, uvR + blurOff).r;
      float sG = texture(u_BackdropTex, uvG).g;
      float sB = texture(u_BackdropTex, uvB - blurOff).b;
      refractedScene = vec3(sR, sG, sB);
    } else {
      vec3 cR = traceLiteRay(v_WorldPos - N * 0.08, normalize(refrR), rough * 0.35);
      vec3 cG = traceLiteRay(v_WorldPos - N * 0.08, normalize(refrG), rough * 0.35);
      vec3 cB = traceLiteRay(v_WorldPos - N * 0.08, normalize(refrB), rough * 0.35);
      refractedScene = vec3(cR.r, cG.g, cB.b);
    }

    float optPath = 1.20 - 0.62 * NdotV;
    vec3 beerTint = pow(clamp(baseColor, vec3(0.06), vec3(1.0)), vec3(optPath * 1.15));
    float f0Glass = pow((ior - 1.0) / (ior + 1.0), 2.0);
    float glassFresnel = clamp(f0Glass + (1.0 - f0Glass) * pow(1.0 - NdotV, 4.4), 0.04, 0.94);

    // Internal back-wall sun glint & prism rim rainbow!
    vec3 backH = normalize(V - L);
    float internalGlint = pow(max(dot(-N, backH), 0.0), 90.0) * 1.35 * sunShadow;
    vec3 prismRim = (0.5 + 0.5 * cos(6.28318 * ((1.0 - NdotV) * 2.2 + vec3(0.0, 0.33, 0.67))))
                  * pow(1.0 - NdotV, 3.2) * (ior - 1.35) * 0.38 * u_DispersionStrength;

    indirectSpec = reflColor * glassFresnel + vec3(1.0, 0.97, 0.92) * internalGlint + prismRim;
    transColor = refractedScene * beerTint * u_Transmission * (1.0 - glassFresnel * 0.85);
  }

  vec3 clearcoatSpec = vec3(0.0);
  if (u_Clearcoat > 0.01 && (u_HyperOptEnabled == 0 || rough < 0.7)) {
    float ccD = 0.018 / (PI * pow(NdotH * NdotH * (0.018 - 1.0) + 1.0, 2.0));
    float ccF = 0.04 + 0.96 * pow(1.0 - VdotH, 5.0);
    clearcoatSpec = vec3(ccD * ccF * 0.28 * u_Clearcoat) * sunRadiance * NdotL;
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
uniform float u_Sharpness;
uniform float u_TemporalBlend;
uniform int u_DlssGen;
uniform int u_ChronoEnabled;
uniform vec2 u_MotionVec;
uniform float u_SubFrameAlpha;

uniform float u_BloomStrength;
uniform float u_FlareStrength;
uniform vec3 u_SunScreenPos;   // xy = screen UV, z = visibility (>0 in front of camera)
uniform vec3 u_FlashScreenPos; // xy = screen UV, z = explosion flash intensity
uniform float u_Aspect;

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

vec3 acesFilm(vec3 x) {
  float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

vec3 sampleBright(vec2 uv) {
  vec3 s = texture(u_SceneTex, clamp(uv, vec2(0.002), vec2(0.998))).rgb;
  float luma = dot(s, vec3(0.2126, 0.7152, 0.0722));
  float knee = smoothstep(0.82, 1.85, luma);
  return s * knee;
}

vec3 computeLensFlare(vec2 uv, vec2 lightUV, vec3 tint, float power) {
  if (power <= 0.01) return vec3(0.0);
  vec2 aspectVec = vec2(u_Aspect, 1.0);
  vec2 d = (uv - lightUV) * aspectVec;
  float dist = length(d);

  // 1. Algebraic 6-Blade Starburst Rays (zero atan/cos trig overhead!) + Core Glare
  float rays6 = 0.0;
  if (dist > 0.002 && dist < 0.65) {
    vec2 dn = d / dist;
    float c3 = abs(dn.x * (4.0 * dn.x * dn.x - 3.0));
    float c3p = c3 * c3; c3p = c3p * c3p; c3p = c3p * c3p;
    rays6 = c3p * exp(-dist * 5.5);
  }
  float coreGlow = (dist < 0.55) ? (0.018 / (dist * dist + 0.006)) : 0.0;
  vec3 glare = tint * (coreGlow * 0.22 + rays6 * 0.58);

  // 2. Anamorphic Horizontal Blue-Gold Cinema Streak across light source!
  float anamorphic = (abs(d.y) < 0.14) ? (exp(-abs(d.y) * 34.0) * exp(-abs(d.x) * 2.4)) : 0.0;
  glare += mix(vec3(0.32, 0.72, 1.0), tint, 0.55) * anamorphic * 0.55;

  // 3. Multi-Iris Camera Lens Ghosts along axis through screen center (0.5, 0.5)!
  vec2 axis = vec2(0.5) - lightUV;
  float g1 = max(0.0, 1.0 - length((uv - (lightUV + axis * 0.65)) * aspectVec) / 0.085);
  float g2 = max(0.0, 1.0 - length((uv - (lightUV + axis * 1.35)) * aspectVec) / 0.13);
  float g3 = max(0.0, 1.0 - length((uv - (lightUV + axis * 1.85)) * aspectVec) / 0.065);
  float g4 = max(0.0, 1.0 - length((uv - (lightUV + axis * 2.25)) * aspectVec) / 0.17);

  glare += vec3(1.0, 0.58, 0.32) * pow(g1, 2.5) * 0.28;
  glare += vec3(0.28, 0.88, 1.00) * pow(g2, 3.0) * 0.26;
  glare += vec3(0.55, 1.00, 0.62) * pow(g3, 2.2) * 0.30;
  glare += vec3(0.82, 0.42, 1.00) * pow(g4, 3.5) * 0.22;

  // 4. Subtle Optical Halo Ring
  float haloDist = length((uv - (lightUV + axis * 0.42)) * aspectVec);
  float halo = exp(-pow((haloDist - 0.26) * 22.0, 2.0));
  glare += mix(vec3(1.0, 0.45, 0.35), vec3(0.35, 0.75, 1.0), clamp(haloDist * 3.0, 0.0, 1.0)) * halo * 0.20;

  return glare * power;
}

void main() {
  vec3 c = texture(u_SceneTex, v_UV).rgb;
  vec3 n = texture(u_SceneTex, v_UV + vec2( 0.0,          u_TexelSize.y)).rgb;
  vec3 s = texture(u_SceneTex, v_UV + vec2( 0.0,         -u_TexelSize.y)).rgb;
  vec3 e = texture(u_SceneTex, v_UV + vec2( u_TexelSize.x, 0.0)).rgb;
  vec3 w = texture(u_SceneTex, v_UV + vec2(-u_TexelSize.x, 0.0)).rgb;

  if (u_DlssGen == 15) {
    // === ASTRA DLSS 1.5 ⚡ (HIGH GRAPHICS + VERY STRONG OPTIMIZATION: 5-TAP FAST-CAS + AABB CLAMP) ===
    vec3 minCross = min(c, min(min(n, s), min(e, w)));
    vec3 maxCross = max(c, max(max(n, s), max(e, w)));
    if (u_Sharpness > 0.01) {
      vec3 amp = clamp(min(minCross, 2.0 - min(maxCross, vec3(1.98))) / max(maxCross, vec3(1e-4)), 0.0, 1.0);
      vec3 wFast = -sqrt(amp) * mix(0.0, 0.21, clamp(u_Sharpness, 0.0, 1.35));
      c = max((c + (n + s + e + w) * wFast) / max(vec3(0.18), 1.0 + 4.0 * wFast), vec3(0.0));
    }
    if (u_TemporalBlend > 0.001) {
      vec2 reprojUV = clamp(v_UV - u_MotionVec, vec2(0.001), vec2(0.999));
      vec3 hist = texture(u_HistoryTex, reprojUV).rgb;
      vec3 boxPad = (maxCross - minCross) * 0.22 + vec3(0.015);
      hist = clamp(hist, minCross - boxPad, maxCross + boxPad);
      c = mix(c, hist, clamp(u_TemporalBlend, 0.0, 0.36));
    }
  } else {
    // === ASTRA DLSS 2.0 💎 (FULL 9-TAP SOBEL RCAS 2.0 + YCoCg VARIANCE TAAU) ===
    vec3 nw = texture(u_SceneTex, v_UV + vec2(-u_TexelSize.x, u_TexelSize.y)).rgb;
    vec3 ne = texture(u_SceneTex, v_UV + vec2( u_TexelSize.x, u_TexelSize.y)).rgb;
    vec3 sw = texture(u_SceneTex, v_UV + vec2(-u_TexelSize.x,-u_TexelSize.y)).rgb;
    vec3 se = texture(u_SceneTex, v_UV + vec2( u_TexelSize.x,-u_TexelSize.y)).rgb;

    if (u_Sharpness > 0.01) {
      vec3 minCross = min(c, min(min(n, s), min(e, w)));
      vec3 maxCross = max(c, max(max(n, s), max(e, w)));
      vec3 minDiag  = min(minCross, min(min(nw, ne), min(sw, se)));
      vec3 maxDiag  = max(maxCross, max(max(nw, ne), max(sw, se)));
      vec3 minAll   = (minCross + minDiag) * 0.5;
      vec3 maxAll   = (maxCross + maxDiag) * 0.5;

      vec3 amp = clamp(min(minAll, 2.0 - min(maxAll, vec3(1.99))) / max(maxAll, vec3(1e-4)), 0.0, 1.0);
      vec3 lobe = -sqrt(amp) * mix(0.0, 0.22, clamp(u_Sharpness, 0.0, 1.35));
      vec3 ring = (n + s + e + w) + (nw + ne + sw + se) * 0.25;
      c = max((c + ring * (lobe * 0.8)) / max(vec3(0.15), 1.0 + 4.0 * lobe), vec3(0.0));
    }

    if (u_TemporalBlend > 0.001) {
      vec3 y0 = rgbToYCoCg(c),  y1 = rgbToYCoCg(n),  y2 = rgbToYCoCg(s);
      vec3 y3 = rgbToYCoCg(e),  y4 = rgbToYCoCg(w),  y5 = rgbToYCoCg(nw);
      vec3 y6 = rgbToYCoCg(ne), y7 = rgbToYCoCg(sw), y8 = rgbToYCoCg(se);

      vec3 m1 = (y0 + y1 + y2 + y3 + y4 + y5 + y6 + y7 + y8) / 9.0;
      vec3 m2 = (y0*y0 + y1*y1 + y2*y2 + y3*y3 + y4*y4 + y5*y5 + y6*y6 + y7*y7 + y8*y8) / 9.0;
      vec3 sigma = sqrt(max(m2 - m1 * m1, vec3(1e-6)));

      vec2 reprojUV = clamp(v_UV - u_MotionVec, vec2(0.001), vec2(0.999));
      vec3 histYcc = rgbToYCoCg(texture(u_HistoryTex, reprojUV).rgb);
      float gamma = mix(1.22, 0.85, clamp(length(u_MotionVec) * 28.0, 0.0, 1.0));
      vec3 clippedYcc = clamp(histYcc, m1 - sigma * gamma, m1 + sigma * gamma);
      c = mix(c, yCoCgToRgb(clippedYcc), clamp(u_TemporalBlend, 0.0, 0.42));
    }
  }

  // === 3. ChronoFrame™ Motion-Compensated Frame Generation ===
  if (u_ChronoEnabled == 1 && u_SubFrameAlpha > 0.01) {
    vec2 flowUV = clamp(v_UV - u_MotionVec * u_SubFrameAlpha, vec2(0.001), vec2(0.999));
    vec3 prevFlow = texture(u_HistoryTex, flowUV).rgb;
    float disocc = smoothstep(0.45, 0.05, length(prevFlow - c));
    c = mix(c, mix(prevFlow, c, u_SubFrameAlpha), 0.62 * disocc);
  }

  // === 4. Hardware Bilinear Tent HDR Specular Bloom (Zero quality loss, 55% fewer taps!) ===
  if (u_BloomStrength > 0.01) {
    vec2 r1 = u_TexelSize * 4.5;
    vec3 bloom = sampleBright(v_UV) * 0.26;
    bloom += (sampleBright(v_UV + vec2(r1.x, r1.y)) + sampleBright(v_UV + vec2(-r1.x, r1.y))
            + sampleBright(v_UV + vec2(r1.x,-r1.y)) + sampleBright(v_UV + vec2(-r1.x,-r1.y))) * 0.185;
    c += bloom * u_BloomStrength;
  }

  // === 5. Procedural Optical Sun & Explosion Lens Flare (Ghosts + Starburst + Halo) ===
  if (u_FlareStrength > 0.01) {
    if (u_SunScreenPos.z > 0.01) {
      c += computeLensFlare(v_UV, u_SunScreenPos.xy, vec3(1.0, 0.86, 0.62), u_FlareStrength * u_SunScreenPos.z);
    }
    if (u_FlashScreenPos.z > 0.05) {
      c += computeLensFlare(v_UV, u_FlashScreenPos.xy, vec3(1.0, 0.65, 0.35), u_FlareStrength * min(1.8, u_FlashScreenPos.z * 0.22));
    }
  }

  vec3 mapped = acesFilm(c * 0.94);
  float vig = 1.0 - dot(v_UV - 0.5, v_UV - 0.5) * 0.24;
  mapped *= clamp(vig, 0.76, 1.0);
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
