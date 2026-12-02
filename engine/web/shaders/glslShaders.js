/**
 * AstraForge 3D Mobile Engine — GLSL ES 3.00 Shaders (v2.1)
 *  - Energy-Conserving Roughness Specular Model (prevents non-mirror materials from looking like mirrors!)
 *  - Procedural 3D Micro-Bump Normal Perturbation (Brushed Gold, Veined Marble, Matte Ceramic, Carbon-Neon)
 *  - Large-Scale 72m Metropolis Multi-Block Road Grid & Atmospheric Horizon Perspective
 *  - Realistic 3D Gerstner Wave Water Shader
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
  vec3 zenith = vec3(0.05, 0.13, 0.33);
  vec3 horizon = vec3(0.44, 0.64, 0.88);
  vec3 nadir = vec3(0.05, 0.06, 0.09);
  vec3 col = (y >= 0.0) ? mix(horizon, zenith, pow(y, 0.55)) : mix(horizon * 0.55, nadir, pow(-y, 0.45));
  float sunAmt = max(dot(rd, u_SunDir), 0.0);
  col += vec3(1.0, 0.72, 0.38) * pow(sunAmt, 8.0) * 0.36;
  col += vec3(1.0, 0.94, 0.82) * pow(sunAmt, 380.0) * 3.0;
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
uniform vec2 u_JitterOffset;
uniform float u_AnimWaveAmp;
uniform float u_AnimWavePhase;

out vec3 v_WorldPos;
out vec3 v_LocalPos;
out vec3 v_WorldNormal;
out vec2 v_UV;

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
  gl_Position = clip;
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
uniform sampler2D u_AlbedoMap;
uniform int u_UseAlbedoMap;
uniform float u_TexDetailScale;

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

vec3 evalEnvironment(vec3 rd, float rough) {
  float y = clamp(rd.y, -1.0, 1.0);
  vec3 zenith = vec3(0.055, 0.135, 0.34);
  vec3 horizon = vec3(0.42, 0.60, 0.82);
  vec3 ground = vec3(0.08, 0.09, 0.12);
  vec3 sharpEnv = (y >= 0.0) ? mix(horizon, zenith, pow(y, 0.55)) : mix(horizon * 0.45, ground, pow(-y, 0.5));
  vec3 blurryEnv = mix(ground, mix(horizon * 0.72, zenith, 0.45), y * 0.5 + 0.5);
  vec3 env = mix(sharpEnv, blurryEnv, smoothstep(0.05, 0.55, rough));

  float gloss = pow(clamp(1.0 - rough, 0.0, 1.0), 3.0);
  float specPower = mix(6.0, 340.0, gloss);
  float sunAmt = max(dot(rd, u_SunDir), 0.0);
  env += vec3(1.0, 0.86, 0.68) * pow(sunAmt, specPower) * (0.08 + 2.5 * gloss);

  float strip1 = smoothstep(0.84, 0.96, dot(rd, normalize(vec3(-0.6, 0.72, 0.35))));
  env += vec3(0.85, 0.92, 1.0) * strip1 * 0.45 * gloss;
  return env;
}

float floorChecker(vec2 xz) {
  vec2 g = floor(xz * 1.25);
  return mod(g.x + g.y, 2.0);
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
      shadow = min(shadow, mix(0.20, 1.0, penumbra));
    }
  }
  return shadow;
}

vec3 traceLiteRay(vec3 ro, vec3 rd, float rough) {
  vec3 envCol = evalEnvironment(rd, rough);
  if (u_LiteRayEnabled == 0 || rough > 0.42) return envCol;
  float raySharpness = 1.0 - smoothstep(0.03, 0.38, rough);

  float nearestT = 1e8;
  vec3 hitColor = envCol;
  bool hitAny = false;

  if (rd.y < -0.001) {
    float tf = (u_FloorY - ro.y) / rd.y;
    if (tf > 0.005 && tf < 35.0) {
      vec3 hp = ro + rd * tf;
      float radial = length(hp.xz);
      if (radial < 34.0) {
        nearestT = tf;
        hitAny = true;
        float chk = floorChecker(hp.xz);
        vec3 fBase = mix(vec3(0.11, 0.13, 0.17), vec3(0.24, 0.27, 0.33), chk);
        float ndl = max(u_SunDir.y, 0.0);
        hitColor = fBase * (0.25 + 0.80 * ndl);
        hitColor = mix(hitColor, envCol, smoothstep(18.0, 34.0, radial));
      }
    }
  }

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
        hitColor = pAlb * (0.25 + 0.85 * diff);
      }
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
  float rough = clamp(u_Roughness, 0.015, 1.0);
  float metal = clamp(u_Metallic, 0.0, 1.0);
  vec3 extraEmissive = vec3(0.0);

  // 1080p -> 8K High-Resolution PBR Texture Map + Luminance Derivative Micro-Normal
  if (u_UseAlbedoMap == 1 && u_CurrentEntityId > 0) {
    vec2 tuv = v_UV * max(1.0, u_TexDetailScale * 0.5);
    vec3 texSample = pow(texture(u_AlbedoMap, tuv).rgb, vec3(2.2));
    float lumaC = dot(texSample, vec3(0.299, 0.587, 0.114));
    float lumaX = dot(pow(texture(u_AlbedoMap, tuv + vec2(0.002, 0.0)).rgb, vec3(2.2)), vec3(0.299, 0.587, 0.114));
    float lumaY = dot(pow(texture(u_AlbedoMap, tuv + vec2(0.0, 0.002)).rgb, vec3(2.2)), vec3(0.299, 0.587, 0.114));
    N = normalize(N + vec3((lumaC - lumaX) * 1.4, (lumaC - lumaY) * 1.4, 0.0));
    baseColor = mix(baseColor, texSample * (0.45 + 0.75 * baseColor), 0.85);
    rough = clamp(rough * (0.82 + 0.36 * (1.0 - lumaC)), 0.03, 0.96);
  }

  if (u_PatternType == 1) {
    float chk = floorChecker(v_WorldPos.xz);
    baseColor = mix(vec3(0.10, 0.12, 0.16), u_Albedo, chk);
    float gridLine = smoothstep(0.04, 0.0, abs(fract(v_WorldPos.x * 1.25) - 0.5))
                   + smoothstep(0.04, 0.0, abs(fract(v_WorldPos.z * 1.25) - 0.5));
    baseColor += vec3(0.04, 0.12, 0.20) * clamp(gridLine, 0.0, 1.0) * 0.35;
    rough = 0.52;
  } else if (u_PatternType == 2) {
    // Carved Natural Marble: charcoal & gold mineral veins + stone micro-bump!
    float n1 = noise3(v_LocalPos * 3.8);
    float n2 = noise3(v_LocalPos * 8.5);
    float wave = sin((v_LocalPos.x * 5.5 + v_LocalPos.y * 4.2 + v_LocalPos.z * 3.1) + n1 * 5.2 + n2 * 2.4);
    float darkVein = smoothstep(0.72, 0.97, abs(wave));
    float goldVein = smoothstep(0.90, 0.995, abs(sin(v_LocalPos.y * 9.0 + n1 * 6.5)));
    baseColor = mix(u_Albedo, vec3(0.13, 0.15, 0.19), darkVein * 0.85);
    baseColor = mix(baseColor, vec3(0.74, 0.56, 0.26), goldVein * 0.70);
    vec3 stoneBump = vec3(n2 - 0.5, n1 - 0.5, (n1 + n2) * 0.5 - 0.5) * 0.16;
    N = normalize(N + stoneBump);
    rough = clamp(0.48 + darkVein * 0.24, 0.38, 0.85);
    metal = 0.0;
  } else if (u_PatternType == 3) {
    // Brushed Satin Gold: micro-grooves stretch reflection into anisotropic bands!
    float groove1 = sin(v_LocalPos.y * 165.0 + v_LocalPos.x * 35.0);
    float groove2 = cos(v_LocalPos.z * 155.0 - v_LocalPos.y * 40.0);
    N = normalize(N + vec3(groove1 * 0.11, groove2 * 0.06, -groove1 * 0.11));
    baseColor = mix(u_Albedo * 0.86, u_Albedo * 1.08, groove1 * 0.5 + 0.5);
    rough = clamp(rough + groove1 * 0.07, 0.24, 0.55);
  } else if (u_PatternType == 4) {
    // Sci-Fi Scanline Hologram
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    vec3 rainbow = 0.55 + 0.45 * cos(6.28318 * (ndv * 1.6 + v_LocalPos.y * 0.8 + vec3(0.0, 0.33, 0.67)) - u_Time * 1.4);
    float scan = smoothstep(0.35, 0.95, sin(v_WorldPos.y * 48.0 - u_Time * 9.0) * 0.5 + 0.5);
    float holoGrid = step(0.88, fract(v_UV.x * 20.0)) + step(0.88, fract(v_UV.y * 20.0));
    baseColor = mix(u_Albedo * 0.35, rainbow, 0.72);
    extraEmissive = rainbow * (0.28 + scan * 0.42 + clamp(holoGrid, 0.0, 1.0) * 0.55)
                  + vec3(0.18, 0.88, 1.0) * pow(1.0 - ndv, 2.6) * 1.15;
    rough = 0.48;
    metal = 0.18;
  } else if (u_PatternType == 5) {
    // Matte Carbon Fiber + Glowing Cyber-Neon Circuits!
    vec2 cell = fract(v_UV * 22.0);
    float weave = (step(0.5, cell.x) == step(0.5, cell.y)) ? 1.0 : 0.55;
    baseColor = vec3(0.045, 0.055, 0.075) * (0.75 + 0.5 * weave);
    N = normalize(N + vec3((cell.x - 0.5) * 0.14, (cell.y - 0.5) * 0.14, 0.0));
    vec2 neonGrid = abs(fract(v_UV * 5.0) - 0.5);
    float circuit = 1.0 - smoothstep(0.015, 0.055, min(neonGrid.x, neonGrid.y));
    float pulse = 0.75 + 0.25 * sin(u_Time * 4.2 + v_LocalPos.y * 6.0);
    vec3 neonHue = mix(vec3(0.05, 0.96, 0.88), vec3(1.0, 0.18, 0.76), clamp(v_LocalPos.y + 0.5, 0.0, 1.0));
    extraEmissive = neonHue * circuit * 2.2 * pulse;
    rough = 0.78;
    metal = 0.10;
  } else if (u_PatternType == 6) {
    float road1 = min(abs(v_WorldPos.x), abs(v_WorldPos.z));
    float ringRoad = abs(length(v_WorldPos.xz) - 11.5);
    float plaza = length(v_WorldPos.xz);
    float isStone = 1.0 - smoothstep(0.95, 1.25, min(road1, ringRoad));
    isStone = max(isStone, 1.0 - smoothstep(2.2, 2.6, plaza));
    float grassVar = noise3(vec3(v_WorldPos.x * 1.6, 0.0, v_WorldPos.z * 1.6));
    vec3 grassCol = mix(vec3(0.14, 0.39, 0.16), vec3(0.28, 0.56, 0.22), grassVar);
    float cobble = floorChecker(v_WorldPos.xz * 2.4) * 0.08;
    vec3 stoneCol = vec3(0.55 + cobble, 0.52 + cobble, 0.47 + cobble);
    baseColor = mix(grassCol, stoneCol, isStone);
    rough = mix(0.84, 0.62, isStone);
    metal = 0.0;
  } else if (u_PatternType == 7) {
    float ax = abs(v_WorldPos.x);
    float az = abs(v_WorldPos.z);
    float distRoadX = min(ax, min(abs(ax - 10.5), abs(ax - 19.5)));
    float distRoadZ = min(az, min(abs(az - 10.5), abs(az - 19.5)));
    float inRoadX = 1.0 - smoothstep(1.60, 1.70, distRoadX);
    float inRoadZ = 1.0 - smoothstep(1.60, 1.70, distRoadZ);
    float isRoad = max(inRoadX, inRoadZ);
    vec3 asphalt = vec3(0.10, 0.11, 0.14);
    vec3 sidewalk = vec3(0.34, 0.36, 0.40);
    baseColor = mix(sidewalk, asphalt, isRoad);
    float dashZ = step(0.45, fract(v_WorldPos.z * 0.85)) * (1.0 - smoothstep(0.05, 0.09, distRoadX)) * (1.0 - inRoadZ);
    float dashX = step(0.45, fract(v_WorldPos.x * 0.85)) * (1.0 - smoothstep(0.05, 0.09, distRoadZ)) * (1.0 - inRoadX);
    baseColor = mix(baseColor, vec3(0.96, 0.80, 0.22), clamp(dashZ + dashX, 0.0, 1.0));
    rough = mix(0.72, 0.46, isRoad);
  } else if (u_PatternType == 8 || u_PatternType == 9) {
    bool isWall = abs(N.y) < 0.45;
    if (isWall) {
      float horizCoord = abs(N.x) > 0.5 ? v_WorldPos.z : v_WorldPos.x;
      vec2 wCell = fract(vec2(horizCoord * 1.9, (v_WorldPos.y - u_FloorY) * 1.8));
      float winMask = step(0.20, wCell.x) * step(wCell.x, 0.80) * step(0.22, wCell.y) * step(wCell.y, 0.82);
      float roomHash = hash31(floor(vec3(horizCoord * 1.9, (v_WorldPos.y - u_FloorY) * 1.8, 1.0)));
      if (winMask > 0.5) {
        metal = 0.65;
        rough = 0.12;
        if (u_PatternType == 9) {
          vec3 neonCol = roomHash > 0.55 ? vec3(0.08, 0.92, 1.0) : vec3(1.0, 0.18, 0.72);
          baseColor = vec3(0.05, 0.09, 0.16);
          if (roomHash > 0.30) extraEmissive = neonCol * 1.35;
        } else {
          baseColor = vec3(0.14, 0.24, 0.36);
          if (roomHash > 0.48) extraEmissive = vec3(1.0, 0.84, 0.52) * 0.70;
        }
      } else {
        metal = 0.05;
        rough = 0.68;
      }
    }
  } else if (u_PatternType == 10) {
    // Tactile Matte Clay / Ceramic: micro-porous normal grain, zero mirror gloss!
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
  float a2 = max(a * a, 0.0002);
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * denom * denom);

  float k = (rough + 1.0);
  k = (k * k) / 8.0;
  float Gv = NdotV / (NdotV * (1.0 - k) + k);
  float Gl = NdotL / (NdotL * (1.0 - k) + k);
  float G = Gv * Gl;

  vec3 F = F0 + (1.0 - F0) * pow(clamp(1.0 - VdotH, 0.0, 1.0), 5.0);
  vec3 specBRDF = (D * G * F) / max(4.0 * NdotV * NdotL, 0.001);
  vec3 kD = (vec3(1.0) - F) * (1.0 - metal) * (1.0 - u_Transmission);

  float wrapDiff = mix(NdotL, clamp((dot(N, L) + 0.22) / 1.22, 0.0, 1.0), rough * (1.0 - metal));
  float sunShadow = computeSoftShadow(v_WorldPos, L);
  vec3 sunRadiance = vec3(2.55, 2.42, 2.25) * sunShadow;
  vec3 directLight = (kD * baseColor / PI) * sunRadiance * wrapDiff + specBRDF * sunRadiance * NdotL;

  float floorAO = 1.0;
  if (u_CurrentEntityId != -100) {
    floorAO = clamp(0.45 + 0.55 * ((v_WorldPos.y - u_FloorY) / 0.85), 0.35, 1.0);
  } else {
    for (int i = 0; i < 12; i++) {
      if (i >= u_ProxyCount) break;
      vec3 d = u_ProxyPosRad[i].xyz - v_WorldPos;
      float r = u_ProxyPosRad[i].w;
      float distXZ = length(d.xz);
      float hFactor = clamp(1.0 - d.y / 2.6, 0.0, 1.0);
      float aoHit = (1.0 - smoothstep(r * 0.35, r * 1.65, distXZ)) * hFactor;
      floorAO *= (1.0 - aoHit * 0.58);
    }
  }

  vec3 indirectDiffuse = vec3(0.11, 0.13, 0.17) * kD * baseColor;
  if (u_NanoGIEnabled == 1) {
    vec3 skyAmb = mix(vec3(0.16, 0.18, 0.22), vec3(0.38, 0.52, 0.76), N.y * 0.5 + 0.5);
    vec3 bounceCol = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      if (i >= u_ProxyCount) break;
      if (int(u_ProxyColorMeta[i].w + 0.5) == u_CurrentEntityId) continue;
      vec3 toP = u_ProxyPosRad[i].xyz - v_WorldPos;
      float d2 = max(dot(toP, toP), 0.25);
      float facing = max(dot(N, normalize(toP)), 0.0);
      bounceCol += u_ProxyColorMeta[i].rgb * (facing * u_ProxyPosRad[i].w * 0.22 / d2);
    }
    indirectDiffuse = (skyAmb + bounceCol) * kD * baseColor * floorAO;
  }

  vec3 R = reflect(-V, N);
  float smoothness = clamp(1.0 - rough, 0.0, 1.0);
  float fresnelRim = pow(clamp(1.0 - NdotV, 0.0, 1.0), 5.0) * smoothness * smoothness;
  vec3 F_env = F0 + (max(vec3(smoothness), F0) - F0) * fresnelRim;
  float specOcclusion = mix(1.0, smoothness * smoothness, 1.0 - metal * 0.65);
  vec3 reflColor = traceLiteRay(v_WorldPos + N * 0.015, R, rough);
  vec3 indirectSpec = reflColor * F_env * specOcclusion * mix(1.0, floorAO, rough);

  vec3 transColor = vec3(0.0);
  if (u_Transmission > 0.01) {
    float eta = 1.0 / max(u_IOR, 1.05);
    vec3 refrR = refract(-V, N, eta * 0.96);
    vec3 refrG = refract(-V, N, eta);
    vec3 refrB = refract(-V, N, eta * 1.04);
    vec3 cR = traceLiteRay(v_WorldPos - N * 0.08, normalize(refrR), rough * 0.4);
    vec3 cG = traceLiteRay(v_WorldPos - N * 0.08, normalize(refrG), rough * 0.4);
    vec3 cB = traceLiteRay(v_WorldPos - N * 0.08, normalize(refrB), rough * 0.4);
    float thickness = 1.35 - 0.65 * NdotV;
    vec3 beerTint = pow(clamp(baseColor, vec3(0.05), vec3(1.0)), vec3(thickness * 1.4));
    vec3 refracted = vec3(cR.r, cG.g, cB.b) * beerTint;
    float glassFresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 4.2);
    indirectSpec = reflColor * glassFresnel;
    transColor = refracted * u_Transmission * (1.0 - glassFresnel);
  }

  vec3 clearcoatSpec = vec3(0.0);
  if (u_Clearcoat > 0.01 && (u_HyperOptEnabled == 0 || rough < 0.7)) {
    float ccD = 0.025 / (PI * pow(NdotH * NdotH * (0.025 - 1.0) + 1.0, 2.0));
    float ccF = 0.04 + 0.96 * pow(1.0 - VdotH, 5.0);
    clearcoatSpec = vec3(ccD * ccF * 0.22 * u_Clearcoat) * sunRadiance * NdotL;
  }

  vec3 color = directLight + indirectDiffuse + indirectSpec + transColor + clearcoatSpec + u_Emissive + extraEmissive;

  if (u_BuoyancyWaterEnabled == 1 && v_WorldPos.y < u_WaterLevelY + 0.04) {
    float subDepth = clamp((u_WaterLevelY - v_WorldPos.y) * 1.35, 0.0, 1.0);
    float caust = waterCaustic(v_WorldPos.xz, u_Time) * (1.0 - subDepth * 0.45);
    color = mix(color, color * vec3(0.32, 0.78, 0.95) + vec3(0.12, 0.46, 0.62) * caust, subDepth * 0.72);
  }

  float camDist = length(v_WorldPos - u_CamPos);
  float haze = smoothstep(22.0, 52.0, camDist);
  color = mix(color, vec3(0.32, 0.48, 0.70), haze * 0.48);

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
uniform int u_ProxyCount;
uniform vec4 u_ProxyPosRad[12];
uniform vec4 u_ProxyColorMeta[12];

vec3 evalSkyWater(vec3 rd) {
  float y = clamp(rd.y, 0.0, 1.0);
  vec3 zenith = vec3(0.055, 0.145, 0.36);
  vec3 horizon = vec3(0.46, 0.68, 0.92);
  vec3 col = mix(horizon, zenith, pow(y, 0.55));
  float sunAmt = max(dot(rd, u_SunDir), 0.0);
  col += vec3(1.0, 0.88, 0.68) * pow(sunAmt, 260.0) * 3.4;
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
  vec3 shallowCol = vec3(0.06, 0.58, 0.72);
  vec3 deepCol = vec3(0.02, 0.18, 0.34);
  vec3 bodyCol = mix(shallowCol, deepCol, depth * (1.0 - v_WaveCrest * 0.35));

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
  float sunGlint = pow(max(dot(N, H), 0.0), 420.0) * 4.2;

  vec3 finalCol = mix(bodyCol + sss, reflCol, fresnel) + vec3(1.0, 0.96, 0.88) * sunGlint;
  finalCol = mix(finalCol, vec3(0.92, 0.97, 1.0), clamp(foam, 0.0, 0.88));

  float edgeFade = 1.0 - smoothstep(19.5, 24.5, radial);
  float alpha = clamp(mix(0.60, 0.92, fresnel) + foam * 0.35, 0.0, 0.96) * edgeFade;
  fragColor = vec4(finalCol, alpha);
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
uniform sampler2D u_HistoryTex;
uniform vec2 u_TexelSize;
uniform float u_Sharpness;
uniform float u_TemporalBlend;
uniform int u_ChronoEnabled;
uniform vec2 u_MotionVec;
uniform float u_SubFrameAlpha;

vec3 acesFilm(vec3 x) {
  float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  // 1. AstraSR™ Edge-Directed Spatial Reconstruction + Contrast-Adaptive Sharpening (DLSS Analogue)
  vec3 c = texture(u_SceneTex, v_UV).rgb;
  vec3 n = texture(u_SceneTex, v_UV + vec2(0.0, u_TexelSize.y)).rgb;
  vec3 s = texture(u_SceneTex, v_UV - vec2(0.0, u_TexelSize.y)).rgb;
  vec3 e = texture(u_SceneTex, v_UV + vec2(u_TexelSize.x, 0.0)).rgb;
  vec3 w = texture(u_SceneTex, v_UV - vec2(u_TexelSize.x, 0.0)).rgb;

  vec3 minRGB = min(c, min(min(n, s), min(e, w)));
  vec3 maxRGB = max(c, max(max(n, s), max(e, w)));

  if (u_Sharpness > 0.01) {
    vec3 nw = texture(u_SceneTex, v_UV + vec2(-u_TexelSize.x, u_TexelSize.y)).rgb;
    vec3 ne = texture(u_SceneTex, v_UV + vec2( u_TexelSize.x, u_TexelSize.y)).rgb;
    vec3 sw = texture(u_SceneTex, v_UV + vec2(-u_TexelSize.x,-u_TexelSize.y)).rgb;
    vec3 se = texture(u_SceneTex, v_UV + vec2( u_TexelSize.x,-u_TexelSize.y)).rgb;
    minRGB = min(minRGB, min(min(nw, ne), min(sw, se)));
    maxRGB = max(maxRGB, max(max(nw, ne), max(sw, se)));

    // Edge-guided adaptive Lanczos/CAS lobe
    vec3 amp = clamp(min(minRGB, 2.0 - maxRGB) / max(maxRGB, vec3(1e-4)), 0.0, 1.0);
    vec3 weight = -sqrt(amp) * mix(0.0, 0.21, clamp(u_Sharpness, 0.0, 1.25));
    c = clamp((c + (n + s + e + w) * weight) / (1.0 + 4.0 * weight), vec3(0.0), vec3(16.0));
  }

  // 2. AstraSR™ Anti-Ghosting Neighborhood-Clamped Temporal Accumulation
  if (u_TemporalBlend > 0.001) {
    vec2 reprojUV = clamp(v_UV - u_MotionVec, vec2(0.001), vec2(0.999));
    vec3 hist = texture(u_HistoryTex, reprojUV).rgb;
    vec3 margin = (maxRGB - minRGB) * 0.18 + vec3(0.015);
    vec3 clampedHist = clamp(hist, minRGB - margin, maxRGB + margin);
    c = mix(c, clampedHist, clamp(u_TemporalBlend, 0.0, 0.45));
  }

  // 3. ChronoFrame™ Optical-Flow Motion-Compensated Frame Generation
  if (u_ChronoEnabled == 1 && u_SubFrameAlpha > 0.01) {
    vec2 flowUV = clamp(v_UV - u_MotionVec * u_SubFrameAlpha, vec2(0.001), vec2(0.999));
    vec3 prevFlow = texture(u_HistoryTex, flowUV).rgb;
    float disocclusion = smoothstep(0.45, 0.05, length(prevFlow - c));
    c = mix(c, mix(prevFlow, c, u_SubFrameAlpha), 0.65 * disocclusion);
  }

  vec3 mapped = acesFilm(c * 0.92);
  float vig = 1.0 - dot(v_UV - 0.5, v_UV - 0.5) * 0.28;
  mapped *= clamp(vig, 0.72, 1.0);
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
