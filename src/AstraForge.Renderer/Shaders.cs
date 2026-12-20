namespace AstraForge.Renderer
{
    /// <summary>Desktop GLSL 3.30 core ports of engine/web/shaders/glslShaders.js.</summary>
    public static class Shaders
    {
        public const string SKY_VERT = @"#version 330 core
out vec2 v_UV;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  v_UV = pos;
  gl_Position = vec4(pos, 0.9999, 1.0);
}";

        public const string SKY_FRAG = @"#version 330 core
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
}";

        public const string PBR_VERT = @"#version 330 core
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
}";

        public const string PBR_FRAG = @"#version 330 core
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
  vec3 horizon = vec3(0.44, 0.64, 0.88);
  vec3 ground = vec3(0.07, 0.08, 0.11);
  vec3 env = (y >= 0.0) ? mix(horizon, zenith, pow(y, 0.55)) : mix(horizon * 0.48, ground, pow(-y, 0.5));

  float specPower = mix(340.0, 8.0, clamp(rough * rough, 0.0, 1.0));
  float sunAmt = max(dot(rd, u_SunDir), 0.0);
  env += vec3(1.0, 0.86, 0.68) * pow(sunAmt, specPower) * mix(2.8, 0.28, rough);

  float strip1 = smoothstep(0.84, 0.96, dot(rd, normalize(vec3(-0.6, 0.72, 0.35))));
  float strip2 = smoothstep(0.88, 0.98, dot(rd, normalize(vec3(0.65, 0.55, -0.45))));
  env += vec3(0.85, 0.92, 1.0) * (strip1 * 0.55 + strip2 * 0.42) * (1.0 - rough * 0.65);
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
      shadow = min(shadow, mix(0.18, 1.0, penumbra));
    }
  }
  return shadow;
}

vec3 traceLiteRay(vec3 ro, vec3 rd, float rough) {
  vec3 envCol = evalEnvironment(rd, rough);
  if (u_LiteRayEnabled == 0) return envCol;
  if (u_HyperOptEnabled == 1 && rough > 0.62) return envCol;

  float nearestT = 1e8;
  vec3 hitColor = envCol;
  bool hitAny = false;

  if (rd.y < -0.001) {
    float tf = (u_FloorY - ro.y) / rd.y;
    if (tf > 0.005 && tf < 20.0) {
      vec3 hp = ro + rd * tf;
      float radial = length(hp.xz);
      if (radial < 12.2) {
        nearestT = tf;
        hitAny = true;
        float chk = floorChecker(hp.xz);
        vec3 fBase = mix(vec3(0.11, 0.13, 0.17), vec3(0.26, 0.29, 0.35), chk);
        float sh = computeSoftShadow(hp + vec3(0.0, 0.01, 0.0), u_SunDir);
        float ndl = max(u_SunDir.y, 0.0);
        hitColor = fBase * (0.25 + 0.85 * ndl * sh);
        hitColor = mix(hitColor, envCol, smoothstep(7.5, 12.2, radial));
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
        vec3 secEnv = evalEnvironment(reflect(rd, hn), 0.22);
        hitColor = pAlb * (0.22 + 0.88 * diff) + secEnv * 0.28;
      }
    }
  }

  if (!hitAny) return envCol;
  return mix(hitColor, envCol, clamp(rough * 1.15, 0.0, 0.85));
}

void main() {
  vec3 N = normalize(v_WorldNormal);
  vec3 V = normalize(u_CamPos - v_WorldPos);
  vec3 L = u_SunDir;

  vec3 baseColor = u_Albedo;
  float rough = clamp(u_Roughness, 0.015, 1.0);
  float metal = clamp(u_Metallic, 0.0, 1.0);
  vec3 extraEmissive = vec3(0.0);

  if (u_PatternType == 1) {
    float chk = floorChecker(v_WorldPos.xz);
    baseColor = mix(vec3(0.10, 0.12, 0.16), u_Albedo, chk);
    float gridLine = smoothstep(0.04, 0.0, abs(fract(v_WorldPos.x * 1.25) - 0.5))
                   + smoothstep(0.04, 0.0, abs(fract(v_WorldPos.z * 1.25) - 0.5));
    baseColor += vec3(0.04, 0.14, 0.24) * clamp(gridLine, 0.0, 1.0) * 0.45;
    float fade = 1.0 - smoothstep(7.5, 12.4, length(v_WorldPos.xz));
    rough = mix(0.65, rough, fade);
  } else if (u_PatternType == 2) {
    float n = noise3(v_LocalPos * 4.2) + 0.5 * noise3(v_LocalPos * 9.0);
    float vein = pow(abs(sin((v_LocalPos.x + v_LocalPos.y * 0.7) * 7.5 + n * 4.2)), 6.0);
    baseColor = mix(u_Albedo, vec3(0.14, 0.16, 0.20), 1.0 - clamp(vein + 0.35, 0.0, 1.0));
  } else if (u_PatternType == 3) {
    float aniso = sin(v_LocalPos.y * 140.0 + v_LocalPos.x * 30.0) * 0.5 + 0.5;
    rough = clamp(rough + (aniso - 0.5) * 0.08, 0.02, 1.0);
  } else if (u_PatternType == 4) {
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    vec3 iri = 0.5 + 0.5 * cos(6.28318 * (ndv * 1.35 + vec3(0.0, 0.33, 0.67)) + u_Time * 0.8);
    baseColor = mix(u_Albedo, iri, 0.65);
  } else if (u_PatternType == 5) {
    vec2 cell = fract(v_UV * 18.0);
    float weave = step(0.5, cell.x) == step(0.5, cell.y) ? 1.0 : 0.65;
    baseColor *= weave;
    rough = mix(rough, rough + 0.18, 1.0 - weave);
  } else if (u_PatternType == 6) {
    float crossPath = min(abs(v_WorldPos.x), abs(v_WorldPos.z));
    float plaza = length(v_WorldPos.xz);
    float isStone = 1.0 - smoothstep(0.85, 1.10, crossPath);
    isStone = max(isStone, 1.0 - smoothstep(2.0, 2.35, plaza));
    float grassVar = noise3(vec3(v_WorldPos.x * 2.2, 0.0, v_WorldPos.z * 2.2));
    vec3 grassCol = mix(vec3(0.16, 0.42, 0.18), vec3(0.28, 0.58, 0.24), grassVar);
    float cobble = floorChecker(v_WorldPos.xz * 2.4) * 0.08;
    vec3 stoneCol = vec3(0.56 + cobble, 0.53 + cobble, 0.48 + cobble);
    baseColor = mix(grassCol, stoneCol, isStone);
    rough = mix(0.78, 0.52, isStone);
  } else if (u_PatternType == 7) {
    float ax = abs(v_WorldPos.x);
    float az = abs(v_WorldPos.z);
    float inRoadX = 1.0 - smoothstep(1.55, 1.62, ax);
    float inRoadZ = 1.0 - smoothstep(1.55, 1.62, az);
    float isRoad = max(inRoadX, inRoadZ);
    vec3 asphalt = vec3(0.11, 0.12, 0.15);
    vec3 sidewalk = vec3(0.36, 0.38, 0.42);
    baseColor = mix(sidewalk, asphalt, isRoad);
    float dashZ = step(0.45, fract(v_WorldPos.z * 0.9)) * (1.0 - smoothstep(0.05, 0.08, ax)) * step(1.65, az);
    float dashX = step(0.45, fract(v_WorldPos.x * 0.9)) * (1.0 - smoothstep(0.05, 0.08, az)) * step(1.65, ax);
    baseColor = mix(baseColor, vec3(0.96, 0.80, 0.22), clamp(dashZ + dashX, 0.0, 1.0));
    rough = mix(0.62, 0.34, isRoad);
  } else if (u_PatternType == 8 || u_PatternType == 9) {
    bool isWall = abs(N.y) < 0.45;
    if (isWall) {
      float horizCoord = abs(N.x) > 0.5 ? v_WorldPos.z : v_WorldPos.x;
      vec2 wCell = fract(vec2(horizCoord * 2.2, (v_WorldPos.y - u_FloorY) * 2.1));
      float winMask = step(0.20, wCell.x) * step(wCell.x, 0.80) * step(0.22, wCell.y) * step(wCell.y, 0.82);
      float roomHash = hash31(floor(vec3(horizCoord * 2.2, (v_WorldPos.y - u_FloorY) * 2.1, 1.0)));
      if (winMask > 0.5) {
        metal = 0.85;
        rough = 0.06;
        if (u_PatternType == 9) {
          vec3 neonCol = roomHash > 0.55 ? vec3(0.08, 0.92, 1.0) : vec3(1.0, 0.18, 0.72);
          baseColor = vec3(0.06, 0.10, 0.18);
          if (roomHash > 0.32) extraEmissive = neonCol * 1.25;
        } else {
          baseColor = vec3(0.12, 0.22, 0.34);
          if (roomHash > 0.52) extraEmissive = vec3(1.0, 0.84, 0.52) * 0.65;
        }
      }
    }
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

  float sunShadow = computeSoftShadow(v_WorldPos, L);
  vec3 sunRadiance = vec3(2.55, 2.42, 2.25) * sunShadow;
  vec3 directLight = (kD * baseColor / PI + specBRDF) * sunRadiance * NdotL;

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

  vec3 indirectDiffuse = vec3(0.08, 0.10, 0.14) * baseColor;
  if (u_NanoGIEnabled == 1) {
    vec3 skyAmb = mix(vec3(0.12, 0.14, 0.19), vec3(0.32, 0.46, 0.72), N.y * 0.5 + 0.5);
    vec3 bounceCol = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      if (i >= u_ProxyCount) break;
      if (int(u_ProxyColorMeta[i].w + 0.5) == u_CurrentEntityId) continue;
      vec3 toP = u_ProxyPosRad[i].xyz - v_WorldPos;
      float d2 = max(dot(toP, toP), 0.22);
      float facing = max(dot(N, normalize(toP)), 0.0);
      bounceCol += u_ProxyColorMeta[i].rgb * (facing * u_ProxyPosRad[i].w * 0.24 / d2);
    }
    indirectDiffuse = (skyAmb + bounceCol) * kD * baseColor * floorAO;
  }

  vec3 R = reflect(-V, N);
  vec3 F_env = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(clamp(1.0 - NdotV, 0.0, 1.0), 5.0);
  vec3 reflColor = traceLiteRay(v_WorldPos + N * 0.015, R, rough);
  vec3 indirectSpec = reflColor * F_env * mix(1.0, floorAO, rough);

  vec3 transColor = vec3(0.0);
  if (u_Transmission > 0.01) {
    float eta = 1.0 / max(u_IOR, 1.01);
    vec3 refrR = refract(-V, N, eta * 0.985);
    vec3 refrG = refract(-V, N, eta);
    vec3 refrB = refract(-V, N, eta * 1.015);
    vec3 cR = traceLiteRay(v_WorldPos - N * 0.02, normalize(mix(refrR, -V, 0.1)), rough * 0.5);
    vec3 cG = traceLiteRay(v_WorldPos - N * 0.02, normalize(mix(refrG, -V, 0.1)), rough * 0.5);
    vec3 cB = traceLiteRay(v_WorldPos - N * 0.02, normalize(mix(refrB, -V, 0.1)), rough * 0.5);
    vec3 refracted = vec3(cR.r, cG.g, cB.b) * baseColor;
    transColor = refracted * u_Transmission * (1.0 - F_env);
  }

  vec3 clearcoatSpec = vec3(0.0);
  if (u_Clearcoat > 0.01 && (u_HyperOptEnabled == 0 || u_Roughness < 0.8)) {
    float ccD = 0.02 / (PI * pow(NdotH * NdotH * (0.02 - 1.0) + 1.0, 2.0));
    float ccF = 0.04 + 0.96 * pow(1.0 - VdotH, 5.0);
    clearcoatSpec = vec3(ccD * ccF * 0.25 * u_Clearcoat) * sunRadiance * NdotL;
  }

  vec3 color = directLight + indirectDiffuse + indirectSpec + transColor + clearcoatSpec + u_Emissive + extraEmissive;

  if (u_BuoyancyWaterEnabled == 1 && v_WorldPos.y < u_WaterLevelY + 0.04) {
    float subDepth = clamp((u_WaterLevelY - v_WorldPos.y) * 1.35, 0.0, 1.0);
    float caust = waterCaustic(v_WorldPos.xz, u_Time) * (1.0 - subDepth * 0.45);
    color = mix(color, color * vec3(0.32, 0.78, 0.95) + vec3(0.12, 0.46, 0.62) * caust, subDepth * 0.72);
  }

  fragColor = vec4(max(color, vec3(0.0)), 1.0);
}";

        public const string WATER_VERT = @"#version 330 core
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
}";

        public const string WATER_FRAG = @"#version 330 core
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
  if (radial > 9.15) discard;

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
      if (t > 0.01 && t < 14.0) {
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

  float edgeFade = 1.0 - smoothstep(7.4, 9.15, radial);
  float alpha = clamp(mix(0.60, 0.92, fresnel) + foam * 0.35, 0.0, 0.96) * edgeFade;
  fragColor = vec4(finalCol, alpha);
}";

        public const string POST_VERT = @"#version 330 core
out vec2 v_UV;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  v_UV = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}";

        public const string POST_FRAG = @"#version 330 core
in vec2 v_UV;
out vec4 fragColor;
uniform sampler2D u_SceneTex;
uniform vec2 u_TexelSize;
uniform float u_Sharpness;

vec3 acesFilm(vec3 x) {
  float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec3 c = texture(u_SceneTex, v_UV).rgb;
  if (u_Sharpness > 0.01) {
    vec3 n = texture(u_SceneTex, v_UV + vec2(0.0, u_TexelSize.y)).rgb;
    vec3 s = texture(u_SceneTex, v_UV - vec2(0.0, u_TexelSize.y)).rgb;
    vec3 e = texture(u_SceneTex, v_UV + vec2(u_TexelSize.x, 0.0)).rgb;
    vec3 w = texture(u_SceneTex, v_UV - vec2(u_TexelSize.x, 0.0)).rgb;
    vec3 minRGB = min(c, min(min(n, s), min(e, w)));
    vec3 maxRGB = max(c, max(max(n, s), max(e, w)));
    vec3 amp = clamp(min(minRGB, 2.0 - maxRGB) / max(maxRGB, vec3(1e-4)), 0.0, 1.0);
    vec3 weight = -sqrt(amp) * mix(0.0, 0.18, clamp(u_Sharpness, 0.0, 1.0));
    c = clamp((c + (n + s + e + w) * weight) / (1.0 + 4.0 * weight), vec3(0.0), vec3(16.0));
  }
  vec3 mapped = acesFilm(c * 0.92);
  float vig = 1.0 - dot(v_UV - 0.5, v_UV - 0.5) * 0.28;
  mapped *= clamp(vig, 0.72, 1.0);
  mapped = pow(mapped, vec3(1.0 / 2.2));
  fragColor = vec4(mapped, 1.0);
}";

        public const string WIRE_VERT = @"#version 330 core
layout(location = 0) in vec3 a_Position;
uniform mat4 u_MVP;
void main() {
  gl_Position = u_MVP * vec4(a_Position, 1.0);
}";

        public const string WIRE_FRAG = @"#version 330 core
uniform vec3 u_WireColor;
out vec4 fragColor;
void main() {
  fragColor = vec4(u_WireColor, 0.65);
}";

        // Ground grid + XYZ axes (vertex-coloured lines, distance-faded).
        public const string GRID_VERT = @"#version 330 core
layout(location = 0) in vec3 a_Position;
layout(location = 1) in vec3 a_Color;
uniform mat4 u_MVP;
out vec3 v_Color;
out vec3 v_World;
void main() {
  v_Color = a_Color;
  v_World = a_Position;
  gl_Position = u_MVP * vec4(a_Position, 1.0);
}";

        public const string GRID_FRAG = @"#version 330 core
in vec3 v_Color;
in vec3 v_World;
uniform vec3 u_CamPos;
uniform float u_Opacity;
out vec4 fragColor;
void main() {
  float d = distance(v_World, u_CamPos);
  float f = clamp(1.0 - d / 42.0, 0.12, 1.0);
  fragColor = vec4(v_Color, u_Opacity * f);
}";

        // Screen-space label overlay (fullscreen triangle sampling a GDI texture).
        public const string LABEL_VERT = @"#version 330 core
out vec2 v_UV;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  v_UV = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}";

        public const string LABEL_FRAG = @"#version 330 core
in vec2 v_UV;
uniform sampler2D u_LabelTex;
out vec4 fragColor;
void main() {
  vec4 c = texture(u_LabelTex, vec2(v_UV.x, 1.0 - v_UV.y));
  fragColor = c;
}";
    }
}
