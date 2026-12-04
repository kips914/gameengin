package com.astraforge.engine.graphics;

/**
 * GLSL ES 3.00 HDR & Optical Shader Suite for AstraForge 3D Engine (v3.1):
 *  - Volumetric Sunlit Cloud Sky + Explosion Atmospheric Bounce
 *  - LiteRay™ 2.0 True Mirror World/Floor/Water/Cloud/Object/Explosion Reflections
 *  - True See-Through Optical Glass Refraction (u_BackdropTex) + Cauchy RGB Chromatic Dispersion
 *  - AstraTex™ Alpha-Height Micro-Relief Normal Mapping + Emissive Lava/Cyber Boost
 *  - AstraVFX™ GPU Billboards (Volumetric FBM Fireball, Mach Shockwave, Sparks, Smoke, Plasma)
 *  - AstraSR™ 2.0 (Astra DLSS 2.0: YCoCg Variance Clipping + Sobel RCAS 2.0) + HDR Bloom + Lens Flare
 */
public final class AstraShaders {
    private AstraShaders() {}

    public static final String SKY_VERT =
        "#version 300 es\n" +
        "precision highp float;\n" +
        "out vec2 v_UV;\n" +
        "void main() {\n" +
        "    vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);\n" +
        "    v_UV = pos;\n" +
        "    gl_Position = vec4(pos, 1.0, 1.0);\n" +
        "}\n";

    public static final String SKY_FRAG =
        "#version 300 es\n" +
        "precision highp float;\n" +
        "in vec2 v_UV;\n" +
        "out vec4 fragColor;\n" +
        "uniform mat4 u_InvVP;\n" +
        "uniform vec3 u_CamPos;\n" +
        "uniform vec3 u_SunDir;\n" +
        "uniform float u_Time;\n" +
        "uniform vec2 u_JitterOffset;\n" +
        "uniform vec4 u_FlashColorInt;\n" +
        "\n" +
        "float hash21(vec2 p) {\n" +
        "    p = fract(p * vec2(123.34, 456.21));\n" +
        "    p += dot(p, p + 45.32);\n" +
        "    return fract(p.x * p.y);\n" +
        "}\n" +
        "float noise2(vec2 p) {\n" +
        "    vec2 i = floor(p); vec2 f = fract(p);\n" +
        "    f = f * f * (3.0 - 2.0 * f);\n" +
        "    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),\n" +
        "               mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);\n" +
        "}\n" +
        "float cloudFbm(vec2 p) {\n" +
        "    float s = 0.0; float a = 0.52;\n" +
        "    for (int i = 0; i < 4; i++) { s += a * noise2(p); p *= 2.05; a *= 0.5; }\n" +
        "    return s;\n" +
        "}\n" +
        "vec3 evalPhysicalSky(vec3 rd) {\n" +
        "    vec3 L = normalize(u_SunDir);\n" +
        "    float y = clamp(rd.y, -1.0, 1.0);\n" +
        "    float sunElev = clamp(L.y, 0.02, 1.0);\n" +
        "    float golden = pow(1.0 - sunElev, 2.2);\n" +
        "    vec3 zenith = mix(vec3(0.030, 0.098, 0.285), vec3(0.045, 0.075, 0.19), golden * 0.65);\n" +
        "    vec3 horizonBase = mix(vec3(0.40, 0.58, 0.80), vec3(0.82, 0.52, 0.30), golden * 0.78);\n" +
        "    vec3 nadir = vec3(0.045, 0.052, 0.068);\n" +
        "    vec3 col = (y >= 0.0)\n" +
        "        ? mix(horizonBase, zenith, pow(max(y, 0.0), 0.46))\n" +
        "        : mix(horizonBase * 0.48, nadir, pow(-y, 0.45));\n" +
        "\n" +
        "    // Physical Henyey-Greenstein Mie Solar Aureole\n" +
        "    float cosTheta = dot(rd, L);\n" +
        "    float sunAmt = max(cosTheta, 0.0);\n" +
        "    float g = 0.76;\n" +
        "    float mie = (1.0 - g * g) / (12.56637 * pow(max(0.04, 1.0 + g * g - 2.0 * g * cosTheta), 1.5));\n" +
        "    vec3 sunTint = mix(vec3(1.0, 0.93, 0.84), vec3(1.0, 0.58, 0.26), golden);\n" +
        "    col += sunTint * min(mie, 3.2) * 0.42 * smoothstep(-0.08, 0.15, y);\n" +
        "\n" +
        "    // Self-Shadowed Volumetric Cumulus Clouds (Beer-Powder Law)\n" +
        "    if (y > 0.025) {\n" +
        "        vec2 wind = vec2(u_Time * 0.010, -u_Time * 0.007);\n" +
        "        vec2 cUV = (rd.xz / (y + 0.17)) * 0.40 + wind;\n" +
        "        float rawD = cloudFbm(cUV);\n" +
        "        float cDensity = smoothstep(0.48, 0.80, rawD);\n" +
        "        if (cDensity > 0.005) {\n" +
        "            float dSun = smoothstep(0.48, 0.80, cloudFbm(cUV + L.xz * 0.085));\n" +
        "            float shadowTrans = exp(-max(0.0, dSun - cDensity * 0.30) * 3.4);\n" +
        "            float powder = 1.0 - exp(-cDensity * 2.6) * 0.45;\n" +
        "            float forwardSilver = pow(sunAmt, 8.0) * 0.75 * shadowTrans;\n" +
        "            vec3 cloudShadowCol = mix(vec3(0.32, 0.41, 0.54), vec3(0.48, 0.38, 0.36), golden * 0.6);\n" +
        "            vec3 cloudSunCol = sunTint * 1.34;\n" +
        "            vec3 cloudLit = mix(cloudShadowCol, cloudSunCol, clamp(shadowTrans * powder * (0.35 + 0.65 * sunElev) + forwardSilver, 0.0, 1.15));\n" +
        "            col = mix(col, cloudLit, cDensity * smoothstep(0.025, 0.20, y) * 0.84);\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    // Crisp Physical Solar Disc\n" +
        "    col += sunTint * pow(sunAmt, 1400.0) * 11.5 * smoothstep(-0.02, 0.04, y);\n" +
        "    if (u_FlashColorInt.w > 0.01) {\n" +
        "        col += u_FlashColorInt.rgb * (u_FlashColorInt.w * 0.038 * (1.0 - abs(y) * 0.5));\n" +
        "    }\n" +
        "    return col;\n" +
        "}\n" +
        "void main() {\n" +
        "    vec2 ndc = v_UV - u_JitterOffset;\n" +
        "    vec4 farH = u_InvVP * vec4(ndc, 1.0, 1.0);\n" +
        "    vec3 worldP = farH.xyz / max(1e-5, farH.w);\n" +
        "    vec3 rd = normalize(worldP - u_CamPos);\n" +
        "    fragColor = vec4(evalPhysicalSky(rd), 1.0);\n" +
        "}\n";

    public static final String PBR_LITERAY_VERT =
        "#version 300 es\n" +
        "precision highp float;\n" +
        "layout(location = 0) in vec3 a_Position;\n" +
        "layout(location = 1) in vec3 a_Normal;\n" +
        "layout(location = 2) in vec2 a_TexCoord;\n" +
        "\n" +
        "uniform mat4 u_MVP;\n" +
        "uniform mat4 u_Model;\n" +
        "uniform vec2 u_JitterOffset;\n" +
        "uniform float u_AnimWaveAmp;\n" +
        "uniform float u_AnimWavePhase;\n" +
        "\n" +
        "out vec3 v_WorldPos;\n" +
        "out vec3 v_LocalPos;\n" +
        "out vec3 v_WorldNormal;\n" +
        "out vec2 v_UV;\n" +
        "\n" +
        "void main() {\n" +
        "    vec3 pos = a_Position;\n" +
        "    vec3 nrm = a_Normal;\n" +
        "    if (u_AnimWaveAmp > 0.001) {\n" +
        "        float bend = sin(pos.y * 3.8 + u_AnimWavePhase) * u_AnimWaveAmp;\n" +
        "        float cs = cos(bend), sn = sin(bend);\n" +
        "        pos.xz = mat2(cs, -sn, sn, cs) * pos.xz;\n" +
        "        pos.x += sin(pos.y * 2.6 + u_AnimWavePhase) * (u_AnimWaveAmp * 0.42);\n" +
        "        nrm.xz = mat2(cs, -sn, sn, cs) * nrm.xz;\n" +
        "    }\n" +
        "    vec4 wp = u_Model * vec4(pos, 1.0);\n" +
        "    v_WorldPos = wp.xyz;\n" +
        "    v_LocalPos = pos;\n" +
        "    v_WorldNormal = normalize(transpose(inverse(mat3(u_Model))) * nrm);\n" +
        "    v_UV = a_TexCoord;\n" +
        "    vec4 clip = u_MVP * vec4(pos, 1.0);\n" +
        "    clip.xy += u_JitterOffset * clip.w;\n" +
        "    gl_Position = clip;\n" +
        "}\n";

    public static final String PBR_LITERAY_FRAG =
        "#version 300 es\n" +
        "precision highp float;\n" +
        "precision highp int;\n" +
        "\n" +
        "in vec3 v_WorldPos;\n" +
        "in vec3 v_LocalPos;\n" +
        "in vec3 v_WorldNormal;\n" +
        "in vec2 v_UV;\n" +
        "out vec4 fragColor;\n" +
        "\n" +
        "uniform mat4 u_VP;\n" +
        "uniform vec3 u_CamPos;\n" +
        "uniform vec3 u_SunDir;\n" +
        "uniform float u_FloorY;\n" +
        "uniform int u_FloorPatternType;\n" +
        "uniform float u_Time;\n" +
        "\n" +
        "uniform vec3 u_Albedo;\n" +
        "uniform float u_Metallic;\n" +
        "uniform float u_Roughness;\n" +
        "uniform float u_Transmission;\n" +
        "uniform float u_IOR;\n" +
        "uniform float u_Clearcoat;\n" +
        "uniform vec3 u_Emissive;\n" +
        "uniform int u_PatternType;\n" +
        "uniform int u_CurrentEntityId;\n" +
        "\n" +
        "uniform sampler2D u_AlbedoMap;\n" +
        "uniform int u_UseAlbedoMap;\n" +
        "uniform int u_ProjectGltfMaterial;\n" +
        "uniform float u_TexDetailScale;\n" +
        "uniform float u_TexEmissiveBoost;\n" +
        "\n" +
        "uniform sampler2D u_BackdropTex;\n" +
        "uniform int u_UseBackdropRefraction;\n" +
        "uniform float u_DispersionStrength;\n" +
        "\n" +
        "uniform vec4 u_FlashPosRad;\n" +
        "uniform vec4 u_FlashColorInt;\n" +
        "\n" +
        "uniform int u_LiteRayEnabled;\n" +
        "uniform int u_HyperOptEnabled;\n" +
        "uniform int u_NanoGIEnabled;\n" +
        "uniform int u_MicroShadowEnabled;\n" +
        "uniform int u_BuoyancyWaterEnabled;\n" +
        "uniform float u_WaterLevelY;\n" +
        "\n" +
        "uniform int u_ProxyCount;\n" +
        "uniform vec4 u_ProxyPosRad[12];\n" +
        "uniform vec4 u_ProxyColorMeta[12];\n" +
        "\n" +
        "const float PI = 3.14159265359;\n" +
        "\n" +
        "float hash31(vec3 p) {\n" +
        "    p = fract(p * 0.1031);\n" +
        "    p += dot(p, p.yzx + 33.33);\n" +
        "    return fract((p.x + p.y) * p.z);\n" +
        "}\n" +
        "float noise3(vec3 x) {\n" +
        "    vec3 i = floor(x); vec3 f = fract(x);\n" +
        "    f = f * f * (3.0 - 2.0 * f);\n" +
        "    return mix(\n" +
        "        mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x),\n" +
        "            mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),\n" +
        "        mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),\n" +
        "            mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y), f.z);\n" +
        "}\n" +
        "float hash21p(vec2 p) {\n" +
        "    p = fract(p * vec2(123.34, 456.21));\n" +
        "    p += dot(p, p + 45.32);\n" +
        "    return fract(p.x * p.y);\n" +
        "}\n" +
        "float noise2p(vec2 p) {\n" +
        "    vec2 i = floor(p); vec2 f = fract(p);\n" +
        "    f = f * f * (3.0 - 2.0 * f);\n" +
        "    return mix(mix(hash21p(i), hash21p(i + vec2(1.0, 0.0)), f.x),\n" +
        "               mix(hash21p(i + vec2(0.0, 1.0)), hash21p(i + vec2(1.0, 1.0)), f.x), f.y);\n" +
        "}\n" +
        "vec3 evalFloorSurfaceColor(vec2 xz, int pat) {\n" +
        "    if (pat == 6) {\n" +
        "        float road1 = min(abs(xz.x), abs(xz.y));\n" +
        "        float ringRoad = abs(length(xz) - 11.5);\n" +
        "        float isStone = 1.0 - smoothstep(0.95, 1.25, min(road1, ringRoad));\n" +
        "        float gv = noise2p(xz * 1.6);\n" +
        "        return mix(mix(vec3(0.11, 0.36, 0.12), vec3(0.24, 0.49, 0.17), gv), vec3(0.52, 0.50, 0.46), isStone);\n" +
        "    }\n" +
        "    if (pat == 7) {\n" +
        "        float ax = abs(xz.x), az = abs(xz.y);\n" +
        "        float dX = min(ax, min(abs(ax - 10.5), abs(ax - 19.5)));\n" +
        "        float dZ = min(az, min(abs(az - 10.5), abs(az - 19.5)));\n" +
        "        float isRoadX = 1.0 - smoothstep(1.60, 1.68, dX);\n" +
        "        float isRoadZ = 1.0 - smoothstep(1.60, 1.68, dZ);\n" +
        "        float isRoad = max(isRoadX, isRoadZ);\n" +
        "        float dashX = isRoadX * (1.0 - isRoadZ) * (1.0 - smoothstep(0.04, 0.07, dX)) * step(0.45, fract(xz.y * 0.45));\n" +
        "        float dashZ = isRoadZ * (1.0 - isRoadX) * (1.0 - smoothstep(0.04, 0.07, dZ)) * step(0.45, fract(xz.x * 0.45));\n" +
        "        vec3 sidewalk = vec3(0.36, 0.37, 0.40);\n" +
        "        vec3 asphalt = vec3(0.085, 0.092, 0.11);\n" +
        "        vec3 col = mix(sidewalk, asphalt, isRoad);\n" +
        "        return mix(col, vec3(0.86, 0.84, 0.76), clamp(dashX + dashZ, 0.0, 1.0));\n" +
        "    }\n" +
        "    vec2 tileUV = fract(xz * 0.5);\n" +
        "    float tileVar = hash21p(floor(xz * 0.5));\n" +
        "    vec2 edgeDist = min(tileUV, 1.0 - tileUV);\n" +
        "    float groove = smoothstep(0.0, 0.022, min(edgeDist.x, edgeDist.y));\n" +
        "    return mix(vec3(0.24, 0.25, 0.27), vec3(0.35, 0.36, 0.38), tileVar) * mix(0.45, 1.0, groove);\n" +
        "}\n" +
        "vec3 evalEnvironment(vec3 rd, float rough) {\n" +
        "    vec3 L = normalize(u_SunDir);\n" +
        "    float y = clamp(rd.y, -1.0, 1.0);\n" +
        "    float sunElev = clamp(L.y, 0.02, 1.0);\n" +
        "    float golden = pow(1.0 - sunElev, 2.2);\n" +
        "    vec3 zenith = mix(vec3(0.030, 0.098, 0.285), vec3(0.045, 0.075, 0.19), golden * 0.65);\n" +
        "    vec3 horizon = mix(vec3(0.40, 0.58, 0.80), vec3(0.82, 0.52, 0.30), golden * 0.78);\n" +
        "    vec3 groundBounce = mix(vec3(0.09, 0.095, 0.11), vec3(0.22, 0.19, 0.16), sunElev);\n" +
        "    vec3 blurryEnv = mix(groundBounce, mix(horizon * 0.76, zenith, 0.46), y * 0.5 + 0.5);\n" +
        "    if (rough > 0.62) {\n" +
        "        return blurryEnv;\n" +
        "    }\n" +
        "    vec3 sharpEnv = (y >= 0.0) ? mix(horizon, zenith, pow(max(y, 0.0), 0.46)) : mix(horizon * 0.46, groundBounce, pow(-y, 0.48));\n" +
        "    if (y > 0.035 && rough < 0.36) {\n" +
        "        vec2 cUV = (rd.xz / (y + 0.17)) * 0.40 + vec2(u_Time * 0.010, -u_Time * 0.007);\n" +
        "        float cN = noise2p(cUV * 2.4) * 0.65 + noise2p(cUV * 5.0 + vec2(1.7)) * 0.35;\n" +
        "        vec3 cCol = mix(vec3(0.45, 0.53, 0.65), vec3(1.18, 1.13, 1.06), 0.65);\n" +
        "        sharpEnv = mix(sharpEnv, cCol, smoothstep(0.50, 0.79, cN) * (1.0 - rough * 2.4) * 0.72);\n" +
        "    }\n" +
        "    vec3 env = mix(sharpEnv, blurryEnv, smoothstep(0.04, 0.58, rough));\n" +
        "    float omr = clamp(1.0 - rough, 0.0, 1.0);\n" +
        "    float gloss = omr * omr * omr;\n" +
        "    float sunAmt = max(dot(rd, L), 0.0);\n" +
        "    if (sunAmt > 0.02) {\n" +
        "        vec3 sunTint = mix(vec3(1.25, 1.14, 0.98), vec3(1.35, 0.78, 0.38), golden);\n" +
        "        env += sunTint * pow(sunAmt, mix(5.0, 520.0, gloss)) * (0.12 + 3.6 * gloss);\n" +
        "    }\n" +
        "    return env;\n" +
        "}\n" +
        "vec2 envBRDFApprox(float rough, float NdotV) {\n" +
        "    const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022);\n" +
        "    const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);\n" +
        "    vec4 r = rough * c0 + c1;\n" +
        "    float a004 = min(r.x * r.x, exp2(-9.28 * NdotV)) * r.x + r.y;\n" +
        "    return vec2(-1.04, 1.04) * a004 + r.zw;\n" +
        "}\n" +
        "float waterCaustic(vec2 xz, float t) {\n" +
        "    float c1 = sin(xz.x * 5.2 + t * 2.4) * cos(xz.y * 4.8 - t * 1.9);\n" +
        "    float c2 = sin((xz.x + xz.y) * 4.1 - t * 2.1);\n" +
        "    return pow(clamp(0.5 + 0.5 * (c1 * 0.6 + c2 * 0.4), 0.0, 1.0), 3.0);\n" +
        "}\n" +
        "float computeSoftShadow(vec3 worldPos, vec3 L) {\n" +
        "    if (u_MicroShadowEnabled == 0) return 1.0;\n" +
        "    float shadow = 1.0;\n" +
        "    for (int i = 0; i < 12; i++) {\n" +
        "        if (i >= u_ProxyCount) break;\n" +
        "        if (int(u_ProxyColorMeta[i].w + 0.5) == u_CurrentEntityId) continue;\n" +
        "        vec3 oc = u_ProxyPosRad[i].xyz - worldPos;\n" +
        "        float tProj = dot(oc, L);\n" +
        "        if (tProj > 0.0) {\n" +
        "            vec3 closest = oc - L * tProj;\n" +
        "            float rad = u_ProxyPosRad[i].w;\n" +
        "            float pSoft = rad * (0.50 + 0.14 * min(tProj, 6.0));\n" +
        "            float penumbra = smoothstep(rad * 0.60, rad + pSoft, length(closest));\n" +
        "            shadow = min(shadow, mix(0.10, 1.0, penumbra));\n" +
        "        }\n" +
        "    }\n" +
        "    return shadow;\n" +
        "}\n" +
        "vec3 traceLiteRay(vec3 ro, vec3 rd, float rough) {\n" +
        "    vec3 envCol = evalEnvironment(rd, rough);\n" +
        "    if (u_LiteRayEnabled == 0 || rough > 0.44) return envCol;\n" +
        "    float raySharpness = 1.0 - smoothstep(0.02, 0.40, rough);\n" +
        "    float nearestT = 1e8;\n" +
        "    vec3 hitColor = envCol;\n" +
        "    bool hitAny = false;\n" +
        "    float planeY = (u_BuoyancyWaterEnabled == 1) ? u_WaterLevelY : u_FloorY;\n" +
        "    if (rd.y < -0.001 && ro.y > planeY) {\n" +
        "        float tf = (planeY - ro.y) / rd.y;\n" +
        "        if (tf > 0.005 && tf < 38.0) {\n" +
        "            vec3 hp = ro + rd * tf;\n" +
        "            float radial = length(hp.xz);\n" +
        "            if (radial < 35.0) {\n" +
        "                nearestT = tf;\n" +
        "                hitAny = true;\n" +
        "                if (u_BuoyancyWaterEnabled == 1 && radial < 24.5) {\n" +
        "                    float wave = sin(hp.x * 2.2 + u_Time * 2.4) * cos(hp.z * 2.0 - u_Time * 1.9);\n" +
        "                    vec3 wCol = mix(vec3(0.04, 0.34, 0.54), vec3(0.12, 0.72, 0.88), wave * 0.5 + 0.5);\n" +
        "                    vec3 wRefl = evalEnvironment(reflect(rd, normalize(vec3(wave * 0.08, 1.0, -wave * 0.08))), 0.06);\n" +
        "                    hitColor = mix(wCol, wRefl, 0.48);\n" +
        "                } else {\n" +
        "                    vec3 fBase = evalFloorSurfaceColor(hp.xz, u_FloorPatternType);\n" +
        "                    hitColor = fBase * (0.28 + 0.82 * max(u_SunDir.y, 0.0)) * (1.0 - smoothstep(18.0, 35.0, radial) * 0.5);\n" +
        "                }\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "    for (int i = 0; i < 12; i++) {\n" +
        "        if (i >= u_ProxyCount) break;\n" +
        "        if (int(u_ProxyColorMeta[i].w + 0.5) == u_CurrentEntityId) continue;\n" +
        "        vec3 center = u_ProxyPosRad[i].xyz;\n" +
        "        float rad = u_ProxyPosRad[i].w;\n" +
        "        vec3 oc = ro - center;\n" +
        "        float b = dot(oc, rd);\n" +
        "        float c = dot(oc, oc) - rad * rad;\n" +
        "        float h = b * b - c;\n" +
        "        if (h > 0.0) {\n" +
        "            float t = -b - sqrt(h);\n" +
        "            if (t > 0.005 && t < nearestT) {\n" +
        "                nearestT = t;\n" +
        "                hitAny = true;\n" +
        "                vec3 hp = ro + rd * t;\n" +
        "                vec3 hn = normalize(hp - center);\n" +
        "                float diff = max(dot(hn, u_SunDir), 0.0);\n" +
        "                float spec = pow(max(dot(reflect(-u_SunDir, hn), -rd), 0.0), 48.0);\n" +
        "                hitColor = u_ProxyColorMeta[i].rgb * (0.22 + 0.88 * diff) + vec3(1.0, 0.95, 0.85) * spec * 0.65;\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "    if (u_FlashColorInt.w > 0.02) {\n" +
        "        vec3 toExp = normalize(u_FlashPosRad.xyz - ro);\n" +
        "        float align = pow(max(dot(rd, toExp), 0.0), 16.0);\n" +
        "        hitColor += u_FlashColorInt.rgb * (align * u_FlashColorInt.w * 0.42);\n" +
        "    }\n" +
        "    return hitAny ? mix(envCol, hitColor, raySharpness) : hitColor;\n" +
        "}\n" +
        "void main() {\n" +
        "    vec3 geomN = normalize(v_WorldNormal);\n" +
        "    if (u_ProjectGltfMaterial == 1 && !gl_FrontFacing) geomN = -geomN;\n" +
        "    vec3 N = geomN;\n" +
        "    vec3 V = normalize(u_CamPos - v_WorldPos);\n" +
        "    vec3 L = normalize(u_SunDir);\n" +
        "\n" +
        "    vec3 baseColor = u_Albedo;\n" +
        "    float rough = clamp(u_Roughness, 0.02, 1.0);\n" +
        "    float metal = clamp(u_Metallic, 0.0, 1.0);\n" +
        "    vec3 extraEmissive = u_Emissive;\n" +
        "\n" +
        "    if (u_UseAlbedoMap == 1) {\n" +
        "        vec2 uvScaled = v_UV * 2.0;\n" +
        "        vec4 texSample = texture(u_AlbedoMap, uvScaled);\n" +
        "        vec3 texLinear = pow(texSample.rgb, vec3(2.2));\n" +
        "        baseColor = mix(baseColor, baseColor * texLinear * 1.18, 0.92);\n" +
        "        float eps = 0.0022;\n" +
        "        float hC = texSample.a;\n" +
        "        float hX = texture(u_AlbedoMap, uvScaled + vec2(eps, 0.0)).a;\n" +
        "        float hY = texture(u_AlbedoMap, uvScaled + vec2(0.0, eps)).a;\n" +
        "        N = normalize(N + vec3((hC - hX) * 2.2, (hC - hY) * 2.2, (hC - 0.5) * 0.35));\n" +
        "        rough = clamp(rough + (0.5 - hC) * 0.14, 0.025, 0.98);\n" +
        "        if (u_TexEmissiveBoost > 0.01) {\n" +
        "            float lum = dot(texLinear, vec3(0.35, 0.45, 0.20));\n" +
        "            extraEmissive += texLinear * smoothstep(0.32, 0.85, lum) * u_TexEmissiveBoost;\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    if (u_UseAlbedoMap == 2) {\n" +
        "        vec3 s = texture(u_AlbedoMap, v_UV).rgb;\n" +
        "        vec3 linear = mix(s / 12.92, pow((s + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), s));\n" +
        "        baseColor *= linear;\n" +
        "    }\n" +
        "    if (u_PatternType == 1) {\n" +
        "        // Photorealistic Architectural Honed Concrete / Travertine Plaza (2m Slabs + 3D Expansion Joints)\n" +
        "        float radial = length(v_WorldPos.xz);\n" +
        "        vec2 tileUV = fract(v_WorldPos.xz * 0.5);\n" +
        "        vec2 tileId = floor(v_WorldPos.xz * 0.5);\n" +
        "        float tileVar = hash21p(tileId);\n" +
        "        float micro = noise2p(v_WorldPos.xz * 8.5) * 0.6 + noise2p(v_WorldPos.xz * 24.0) * 0.4;\n" +
        "        vec2 edgeDist = min(tileUV, 1.0 - tileUV);\n" +
        "        float groove = smoothstep(0.0, 0.022, min(edgeDist.x, edgeDist.y));\n" +
        "        baseColor = mix(vec3(0.24, 0.25, 0.27), vec3(0.35, 0.36, 0.38), tileVar * 0.55 + micro * 0.45);\n" +
        "        baseColor *= mix(0.45, 1.0, groove);\n" +
        "        vec2 bevel = (step(0.978, tileUV) - step(tileUV, vec2(0.022))) * 0.18;\n" +
        "        N = normalize(N + vec3(bevel.x, 0.0, bevel.y));\n" +
        "        rough = clamp(0.34 + (1.0 - micro) * 0.24 + (1.0 - groove) * 0.25, 0.26, 0.78);\n" +
        "        baseColor *= 1.0 - smoothstep(20.0, 35.8, radial) * 0.65;\n" +
        "        if (u_BuoyancyWaterEnabled == 1 && radial < 24.5) {\n" +
        "            float caust = waterCaustic(v_WorldPos.xz, u_Time);\n" +
        "            baseColor = baseColor * vec3(0.45, 0.78, 0.95) + vec3(0.12, 0.52, 0.72) * caust * 0.85;\n" +
        "        }\n" +
        "    } else if (u_PatternType == 2) {\n" +
        "        float n1 = noise3(v_LocalPos * 4.5); float n2 = noise3(v_LocalPos * 11.0 + vec3(2.4));\n" +
        "        float darkVein = pow(1.0 - abs(sin(v_LocalPos.x * 6.5 + v_LocalPos.y * 4.0 + n1 * 5.0 + n2 * 2.2)), 7.0);\n" +
        "        float goldVein = smoothstep(0.90, 0.995, abs(sin(v_LocalPos.y * 9.0 + n1 * 6.5)));\n" +
        "        baseColor = mix(mix(u_Albedo, vec3(0.13, 0.15, 0.19), darkVein * 0.85), vec3(0.76, 0.58, 0.26), goldVein * 0.72);\n" +
        "        N = normalize(N + vec3(n2 - 0.5, n1 - 0.5, (n1 + n2) * 0.5 - 0.5) * 0.14);\n" +
        "        rough = clamp(0.28 + darkVein * 0.30, 0.22, 0.78);\n" +
        "        metal = 0.0;\n" +
        "    } else if (u_PatternType == 3) {\n" +
        "        float g1 = sin(v_LocalPos.y * 165.0 + v_LocalPos.x * 35.0);\n" +
        "        float g2 = cos(v_LocalPos.z * 155.0 - v_LocalPos.y * 40.0);\n" +
        "        N = normalize(N + vec3(g1 * 0.09, g2 * 0.05, -g1 * 0.09));\n" +
        "        baseColor = mix(u_Albedo * 0.88, u_Albedo * 1.08, g1 * 0.5 + 0.5);\n" +
        "        rough = clamp(rough + g1 * 0.06, 0.20, 0.48);\n" +
        "    } else if (u_PatternType == 4) {\n" +
        "        float ndv = clamp(dot(N, V), 0.0, 1.0);\n" +
        "        vec3 irid = 0.55 + 0.42 * cos(6.28318 * (ndv * 1.2 + v_LocalPos.y * 0.5 + vec3(0.0, 0.33, 0.67)));\n" +
        "        baseColor = mix(u_Albedo * 0.55, irid, 0.55);\n" +
        "        extraEmissive += vec3(0.12, 0.62, 0.85) * pow(1.0 - ndv, 3.2) * 0.65;\n" +
        "        rough = 0.24; metal = 0.35;\n" +
        "    } else if (u_PatternType == 5) {\n" +
        "        vec2 cell = fract(v_UV * 22.0);\n" +
        "        float weave = (step(0.5, cell.x) == step(0.5, cell.y)) ? 1.0 : 0.55;\n" +
        "        baseColor = vec3(0.045, 0.055, 0.075) * (0.75 + 0.5 * weave);\n" +
        "        N = normalize(N + vec3((cell.x - 0.5) * 0.12, (cell.y - 0.5) * 0.12, 0.0));\n" +
        "        vec2 neonGrid = abs(fract(v_UV * 5.0) - 0.5);\n" +
        "        float circuit = 1.0 - smoothstep(0.015, 0.05, min(neonGrid.x, neonGrid.y));\n" +
        "        extraEmissive += vec3(0.08, 0.78, 0.95) * circuit * 1.6;\n" +
        "        rough = 0.42; metal = 0.25;\n" +
        "    } else if (u_PatternType == 6) {\n" +
        "        baseColor = evalFloorSurfaceColor(v_WorldPos.xz, 6);\n" +
        "        float grassDetail = noise2p(v_WorldPos.xz * 14.0);\n" +
        "        N = normalize(N + vec3(grassDetail - 0.5, 0.0, (1.0 - grassDetail) - 0.5) * 0.08);\n" +
        "        rough = 0.72; metal = 0.0;\n" +
        "    } else if (u_PatternType == 7) {\n" +
        "        baseColor = evalFloorSurfaceColor(v_WorldPos.xz, 7);\n" +
        "        float aggr = noise2p(v_WorldPos.xz * 26.0);\n" +
        "        N = normalize(N + vec3(aggr - 0.5, 0.0, fract(aggr * 7.3) - 0.5) * 0.07);\n" +
        "        rough = clamp(0.44 + aggr * 0.18, 0.38, 0.66);\n" +
        "    } else if (u_PatternType == 8 || u_PatternType == 9) {\n" +
        "        if (abs(geomN.y) < 0.45) {\n" +
        "            float horizCoord = abs(geomN.x) > 0.5 ? v_WorldPos.z : v_WorldPos.x;\n" +
        "            vec2 wGrid = vec2(horizCoord * 1.85, (v_WorldPos.y - u_FloorY) * 1.75);\n" +
        "            vec2 wCell = fract(wGrid);\n" +
        "            float winMask = step(0.16, wCell.x) * step(wCell.x, 0.84) * step(0.18, wCell.y) * step(wCell.y, 0.86);\n" +
        "            float roomHash = hash31(floor(vec3(wGrid, 1.0)));\n" +
        "            if (winMask > 0.5) {\n" +
        "                // Architectural Reflective Curtain-Wall Window Glass + Interior Depth\n" +
        "                metal = 0.0; rough = 0.035;\n" +
        "                vec2 mullionBevel = (smoothstep(0.78, 0.84, wCell) - (1.0 - smoothstep(0.16, 0.22, wCell))) * 0.14;\n" +
        "                N = normalize(geomN + vec3(mullionBevel.x * geomN.z, mullionBevel.y, -mullionBevel.x * geomN.x));\n" +
        "                if (u_PatternType == 9) {\n" +
        "                    vec3 neonCol = roomHash > 0.55 ? vec3(0.12, 0.78, 0.98) : vec3(0.98, 0.42, 0.22);\n" +
        "                    baseColor = vec3(0.05, 0.08, 0.13);\n" +
        "                    if (roomHash > 0.38) extraEmissive += neonCol * 1.15;\n" +
        "                } else {\n" +
        "                    baseColor = mix(vec3(0.08, 0.13, 0.19), vec3(0.16, 0.22, 0.28), roomHash);\n" +
        "                    if (roomHash > 0.62) extraEmissive += vec3(1.0, 0.82, 0.56) * 0.52;\n" +
        "                }\n" +
        "            } else {\n" +
        "                metal = 0.04; rough = 0.64;\n" +
        "                baseColor *= 0.94;\n" +
        "            }\n" +
        "        }\n" +
        "    } else if (u_PatternType == 10) {\n" +
        "        float grain = noise3(v_LocalPos * 38.0);\n" +
        "        N = normalize(N + vec3(grain - 0.5, (1.0 - grain) - 0.5, grain * 0.5 - 0.25) * 0.12);\n" +
        "        baseColor = u_Albedo * (0.93 + 0.12 * grain);\n" +
        "        rough = max(rough, 0.72); metal = 0.0;\n" +
        "    }\n" +
        "\n" +
        "    float NdotV = max(dot(N, V), 0.001);\n" +
        "    float NdotL = max(dot(N, L), 0.0);\n" +
        "    vec3 H = normalize(V + L);\n" +
        "    float NdotH = max(dot(N, H), 0.0);\n" +
        "    float VdotH = max(dot(V, H), 0.0);\n" +
        "\n" +
        "    // Physically-Based Dielectric & Conductor F0 + Multi-Scattering Energy Compensation\n" +
        "    float f0Dielectric = pow((max(u_IOR, 1.35) - 1.0) / (max(u_IOR, 1.35) + 1.0), 2.0);\n" +
        "    vec3 F0 = mix(vec3(clamp(f0Dielectric, 0.035, 0.08)), baseColor, metal);\n" +
        "    vec2 dfg = envBRDFApprox(rough, NdotV);\n" +
        "    vec3 multiScatterEnergy = vec3(1.0) + F0 * (1.0 / max(dfg.x + dfg.y, 0.06) - 1.0);\n" +
        "\n" +
        "    // Height-Correlated Smith GGX Specular BRDF (Heitz 2014)\n" +
        "    float a = rough * rough;\n" +
        "    float a2 = max(a * a, 0.00015);\n" +
        "    float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;\n" +
        "    float D = a2 / (PI * denom * denom);\n" +
        "    float gv = NdotL * sqrt(NdotV * NdotV * (1.0 - a2) + a2);\n" +
        "    float gl = NdotV * sqrt(NdotL * NdotL * (1.0 - a2) + a2);\n" +
        "    float Vis = 0.5 / max(gv + gl, 0.0005);\n" +
        "    float vh5 = pow(clamp(1.0 - VdotH, 0.0, 1.0), 5.0);\n" +
        "    vec3 F = F0 + (1.0 - F0) * vh5;\n" +
        "    vec3 specBRDF = (D * Vis * F) * multiScatterEnergy;\n" +
        "\n" +
        "    // Disney Burley Roughness-Aware Diffuse BRDF\n" +
        "    float fd90 = 0.5 + 2.0 * rough * VdotH * VdotH;\n" +
        "    float nl5 = pow(clamp(1.0 - NdotL, 0.0, 1.0), 5.0);\n" +
        "    float nv5 = pow(clamp(1.0 - NdotV, 0.0, 1.0), 5.0);\n" +
        "    float burley = (1.0 + (fd90 - 1.0) * nl5) * (1.0 + (fd90 - 1.0) * nv5);\n" +
        "    vec3 kD = (vec3(1.0) - F) * (1.0 - metal) * (1.0 - u_Transmission);\n" +
        "\n" +
        "    // Natural Solar Color Temperature + PCSS Soft Shadow + Bump Horizon Self-Shadow\n" +
        "    float sunElev = clamp(L.y, 0.02, 1.0);\n" +
        "    vec3 sunRadiance = mix(vec3(4.35, 2.55, 1.38), vec3(3.85, 3.65, 3.38), smoothstep(0.04, 0.46, sunElev));\n" +
        "    float horizonShadow = smoothstep(-0.04, 0.08, dot(geomN, L));\n" +
        "    float sunShadow = (NdotL > 0.001 && horizonShadow > 0.001) ? (computeSoftShadow(v_WorldPos, L) * horizonShadow) : 0.0;\n" +
        "    vec3 directLight = ((kD * baseColor * (burley / PI)) + specBRDF) * sunRadiance * (NdotL * sunShadow);\n" +
        "\n" +
        "    vec3 explosionLight = vec3(0.0);\n" +
        "    if (u_FlashColorInt.w > 0.02) {\n" +
        "        vec3 toFlash = u_FlashPosRad.xyz - v_WorldPos;\n" +
        "        float fRad = max(1.0, u_FlashPosRad.w);\n" +
        "        float fDistSq = dot(toFlash, toFlash);\n" +
        "        if (fDistSq < fRad * fRad) {\n" +
        "            float fDist = sqrt(fDistSq);\n" +
        "            vec3 fDir = toFlash / max(fDist, 0.05);\n" +
        "            float tFall = clamp(1.0 - fDist / fRad, 0.0, 1.0);\n" +
        "            float atten = (tFall * tFall) / (1.0 + fDistSq * 0.14);\n" +
        "            float fNdotL = max(dot(N, fDir), 0.0);\n" +
        "            float fSpec = pow(max(dot(N, normalize(V + fDir)), 0.0), mix(12.0, 180.0, 1.0 - rough));\n" +
        "            explosionLight = (kD * baseColor * fNdotL + mix(vec3(0.15), F0, metal) * fSpec * 1.4) * u_FlashColorInt.rgb * u_FlashColorInt.w * atten;\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    // Multi-Scale Contact Ambient Occlusion + Lagarde Specular Occlusion\n" +
        "    float floorAO = 1.0;\n" +
        "    if (u_CurrentEntityId != -100) {\n" +
        "        float hAbove = max(0.0, v_WorldPos.y - u_FloorY);\n" +
        "        floorAO = clamp(0.42 + 0.58 * smoothstep(0.0, 1.05, hAbove), 0.34, 1.0);\n" +
        "        floorAO *= mix(0.72, 1.0, N.y * 0.5 + 0.5);\n" +
        "    } else {\n" +
        "        for (int i = 0; i < 12; i++) {\n" +
        "            if (i >= u_ProxyCount) break;\n" +
        "            vec3 d = u_ProxyPosRad[i].xyz - v_WorldPos;\n" +
        "            float r = u_ProxyPosRad[i].w;\n" +
        "            float rMax = r * 1.75;\n" +
        "            if (abs(d.x) < rMax && abs(d.z) < rMax && d.y < 2.8) {\n" +
        "                floorAO *= (1.0 - (1.0 - smoothstep(r * 0.30, rMax, length(d.xz))) * clamp(1.0 - d.y / 2.8, 0.0, 1.0) * 0.65);\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    // 3-Component Physical Global Illumination (Sky SH + Warm Sunlit Ground Bounce + Proxy Radiosity)\n" +
        "    vec3 skyZenithIrr = mix(vec3(0.28, 0.39, 0.58), vec3(0.36, 0.32, 0.36), pow(1.0 - sunElev, 2.0));\n" +
        "    vec3 skyHorizIrr  = mix(vec3(0.26, 0.31, 0.38), vec3(0.45, 0.32, 0.22), pow(1.0 - sunElev, 2.0));\n" +
        "    vec3 groundBounceIrr = sunRadiance * (0.068 * sunElev) * vec3(0.88, 0.84, 0.78);\n" +
        "    float upWeight = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);\n" +
        "    vec3 hemiIrradiance = mix(groundBounceIrr + skyHorizIrr * 0.45, skyZenithIrr, upWeight);\n" +
        "    vec3 bounceCol = vec3(0.0);\n" +
        "    if (u_NanoGIEnabled == 1) {\n" +
        "        for (int i = 0; i < 8; i++) {\n" +
        "            if (i >= u_ProxyCount) break;\n" +
        "            vec3 toP = u_ProxyPosRad[i].xyz - v_WorldPos;\n" +
        "            float d2 = dot(toP, toP);\n" +
        "            if (d2 < 36.0 && int(u_ProxyColorMeta[i].w + 0.5) != u_CurrentEntityId) {\n" +
        "                float invD = inversesqrt(max(d2, 0.04));\n" +
        "                bounceCol += u_ProxyColorMeta[i].rgb * (max(dot(N, toP * invD), 0.0) * u_ProxyPosRad[i].w * 0.22 / max(d2, 0.25));\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "    vec3 indirectDiffuse = (hemiIrradiance + bounceCol) * kD * baseColor * floorAO;\n" +
        "\n" +
        "    // Split-Sum Analytical Specular IBL + Lagarde Specular Occlusion\n" +
        "    vec3 R = reflect(-V, N);\n" +
        "    float specAO = clamp(pow(NdotV + floorAO, exp2(-16.0 * rough - 1.0)) - 1.0 + floorAO, 0.0, 1.0);\n" +
        "    float rHoriz = clamp(1.0 + 1.2 * dot(R, geomN), 0.0, 1.0);\n" +
        "    specAO *= rHoriz * rHoriz;\n" +
        "    vec3 reflColor = traceLiteRay(v_WorldPos + geomN * 0.015, R, rough);\n" +
        "    vec3 indirectSpec = reflColor * (F0 * dfg.x + dfg.y) * multiScatterEnergy * mix(1.0, specAO, 1.0 - metal * 0.45);\n" +
        "\n" +
        "    vec3 transColor = vec3(0.0);\n" +
        "    if (u_Transmission > 0.02) {\n" +
        "        float ior = max(u_IOR, 1.08);\n" +
        "        float eta = 1.0 / ior;\n" +
        "        float disp = (ior - 1.0) * 0.012 * u_DispersionStrength;\n" +
        "        vec3 refrR = refract(-V, N, max(0.32, eta - disp));\n" +
        "        vec3 refrG = refract(-V, N, eta);\n" +
        "        vec3 refrB = refract(-V, N, min(0.98, eta + disp));\n" +
        "        if (length(refrR) < 0.01) refrR = R;\n" +
        "        if (length(refrG) < 0.01) refrG = R;\n" +
        "        if (length(refrB) < 0.01) refrB = R;\n" +
        "        vec3 refractedScene;\n" +
        "        if (u_UseBackdropRefraction == 1) {\n" +
        "            float lensThickness = 0.65 * (1.20 - 0.45 * NdotV);\n" +
        "            vec4 clipR = u_VP * vec4(v_WorldPos + refrR * lensThickness, 1.0);\n" +
        "            vec4 clipG = u_VP * vec4(v_WorldPos + refrG * lensThickness, 1.0);\n" +
        "            vec4 clipB = u_VP * vec4(v_WorldPos + refrB * lensThickness, 1.0);\n" +
        "            vec2 uvR = clamp(clipR.xy / max(0.05, clipR.w) * 0.5 + 0.5, vec2(0.002), vec2(0.998));\n" +
        "            vec2 uvG = clamp(clipG.xy / max(0.05, clipG.w) * 0.5 + 0.5, vec2(0.002), vec2(0.998));\n" +
        "            vec2 uvB = clamp(clipB.xy / max(0.05, clipB.w) * 0.5 + 0.5, vec2(0.002), vec2(0.998));\n" +
        "            refractedScene = vec3(texture(u_BackdropTex, uvR).r,\n" +
        "                                  texture(u_BackdropTex, uvG).g,\n" +
        "                                  texture(u_BackdropTex, uvB).b);\n" +
        "        } else {\n" +
        "            refractedScene = vec3(\n" +
        "                traceLiteRay(v_WorldPos - N * 0.08, normalize(refrR), rough * 0.35).r,\n" +
        "                traceLiteRay(v_WorldPos - N * 0.08, normalize(refrG), rough * 0.35).g,\n" +
        "                traceLiteRay(v_WorldPos - N * 0.08, normalize(refrB), rough * 0.35).b);\n" +
        "        }\n" +
        "        float optPath = 1.15 - 0.58 * NdotV;\n" +
        "        vec3 beerTint = pow(clamp(baseColor, vec3(0.08), vec3(1.0)), vec3(optPath));\n" +
        "        float f0Glass = pow((ior - 1.0) / (ior + 1.0), 2.0);\n" +
        "        float glassFresnel = clamp(f0Glass + (1.0 - f0Glass) * pow(1.0 - NdotV, 5.0), 0.04, 0.96);\n" +
        "        float internalGlint = pow(max(dot(-N, normalize(V - L)), 0.0), 120.0) * 1.25 * sunShadow;\n" +
        "        indirectSpec = reflColor * glassFresnel + sunRadiance * 0.32 * internalGlint;\n" +
        "        transColor = refractedScene * beerTint * u_Transmission * (1.0 - glassFresnel);\n" +
        "    }\n" +
        "\n" +
        "    vec3 clearcoatSpec = vec3(0.0);\n" +
        "    if (u_Clearcoat > 0.01 && (u_HyperOptEnabled == 0 || rough < 0.7)) {\n" +
        "        float ccF = 0.04 + 0.96 * pow(clamp(1.0 - NdotV, 0.0, 1.0), 5.0);\n" +
        "        float ccSun = pow(max(dot(geomN, H), 0.0), 320.0) * 3.5 * sunShadow;\n" +
        "        clearcoatSpec = (evalEnvironment(reflect(-V, geomN), 0.025) * ccF + sunRadiance * 0.85 * ccSun) * u_Clearcoat * 0.45;\n" +
        "    }\n" +
        "\n" +
        "    vec3 hdrColor = directLight + explosionLight + indirectDiffuse + indirectSpec + transColor + clearcoatSpec + extraEmissive;\n" +
        "    fragColor = vec4(max(hdrColor, vec3(0.0)), 1.0);\n" +
        "}\n";

    public static final String WATER_VERT =
        "#version 300 es\n" +
        "precision highp float;\n" +
        "layout(location = 0) in vec3 a_Position;\n" +
        "layout(location = 1) in vec3 a_Normal;\n" +
        "layout(location = 2) in vec2 a_TexCoord;\n" +
        "uniform mat4 u_VP;\n" +
        "uniform float u_WaterLevelY;\n" +
        "uniform float u_Time;\n" +
        "out vec3 v_WorldPos;\n" +
        "out vec3 v_Normal;\n" +
        "out float v_WaveCrest;\n" +
        "void main() {\n" +
        "    vec3 p = a_Position;\n" +
        "    p.y = u_WaterLevelY;\n" +
        "    float p1 = p.x * 1.85 + p.z * 1.35 + u_Time * 2.25;\n" +
        "    float p2 = -p.x * 1.25 + p.z * 2.20 - u_Time * 1.80;\n" +
        "    float p3 = p.x * 3.10 - p.z * 2.60 + u_Time * 3.10;\n" +
        "    float rad = length(p.xz);\n" +
        "    float p4 = rad * 4.20 - u_Time * 3.40;\n" +
        "    float ringFade = exp(-rad * 0.22);\n" +
        "    float h = sin(p1) * 0.042 + cos(p2) * 0.032 + sin(p3) * 0.014 + sin(p4) * 0.020 * ringFade;\n" +
        "    p.x -= cos(p1) * 0.022 - sin(p2) * 0.015;\n" +
        "    p.z -= cos(p1) * 0.016 + sin(p2) * 0.022;\n" +
        "    p.y += h;\n" +
        "    float dhdx = cos(p1) * 1.85 * 0.042 + sin(p2) * 1.25 * 0.032 + cos(p3) * 3.10 * 0.014;\n" +
        "    float dhdz = cos(p1) * 1.35 * 0.042 - sin(p2) * 2.20 * 0.032 - cos(p3) * 2.60 * 0.014;\n" +
        "    if (rad > 0.05) {\n" +
        "        float dRing = cos(p4) * 4.20 * 0.020 * ringFade / rad;\n" +
        "        dhdx += p.x * dRing; dhdz += p.z * dRing;\n" +
        "    }\n" +
        "    v_WorldPos = p;\n" +
        "    v_Normal = normalize(vec3(-dhdx, 1.0, -dhdz));\n" +
        "    v_WaveCrest = clamp((h + 0.045) * 9.5, 0.0, 1.0);\n" +
        "    gl_Position = u_VP * vec4(p, 1.0);\n" +
        "}\n";

    public static final String WATER_FRAG =
        "#version 300 es\n" +
        "precision highp float;\n" +
        "precision highp int;\n" +
        "in vec3 v_WorldPos;\n" +
        "in vec3 v_Normal;\n" +
        "in float v_WaveCrest;\n" +
        "out vec4 fragColor;\n" +
        "uniform vec3 u_CamPos;\n" +
        "uniform vec3 u_SunDir;\n" +
        "uniform float u_Time;\n" +
        "uniform float u_WaterLevelY;\n" +
        "uniform float u_FloorY;\n" +
        "uniform vec4 u_FlashPosRad;\n" +
        "uniform vec4 u_FlashColorInt;\n" +
        "uniform int u_ProxyCount;\n" +
        "uniform vec4 u_ProxyPosRad[12];\n" +
        "uniform vec4 u_ProxyColorMeta[12];\n" +
        "vec3 evalSkyWater(vec3 rd) {\n" +
        "    float y = clamp(rd.y, 0.0, 1.0);\n" +
        "    vec3 col = mix(vec3(0.46, 0.68, 0.92), vec3(0.055, 0.145, 0.36), pow(y, 0.55));\n" +
        "    col += vec3(1.2, 1.05, 0.82) * pow(max(dot(rd, u_SunDir), 0.0), 260.0) * 3.8;\n" +
        "    return col;\n" +
        "}\n" +
        "void main() {\n" +
        "    float radial = length(v_WorldPos.xz);\n" +
        "    if (radial > 24.5) discard;\n" +
        "    vec2 uv1 = v_WorldPos.xz * 3.4 + vec2(u_Time * 0.42, -u_Time * 0.31);\n" +
        "    vec2 uv2 = v_WorldPos.xz * 6.2 - vec2(u_Time * 0.55, u_Time * 0.48);\n" +
        "    vec3 N = normalize(v_Normal + vec3(sin(uv1.x + cos(uv1.y)) * 0.055 + cos(uv2.x) * 0.032, 0.0, cos(uv1.y + sin(uv1.x)) * 0.055 + sin(uv2.y) * 0.032));\n" +
        "    vec3 V = normalize(u_CamPos - v_WorldPos);\n" +
        "    vec3 R = reflect(-V, N);\n" +
        "    vec3 reflCol = evalSkyWater(R);\n" +
        "    for (int i = 0; i < 12; i++) {\n" +
        "        if (i >= u_ProxyCount) break;\n" +
        "        vec3 center = u_ProxyPosRad[i].xyz; float rad = u_ProxyPosRad[i].w;\n" +
        "        vec3 oc = v_WorldPos - center;\n" +
        "        float b = dot(oc, R); float c = dot(oc, oc) - rad * rad; float h = b * b - c;\n" +
        "        if (h > 0.0) {\n" +
        "            float t = -b - sqrt(h);\n" +
        "            if (t > 0.01 && t < 18.0) {\n" +
        "                vec3 hn = normalize(v_WorldPos + R * t - center);\n" +
        "                reflCol = u_ProxyColorMeta[i].rgb * (0.30 + 0.80 * max(dot(hn, u_SunDir), 0.0));\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "    float NdotV = max(dot(N, V), 0.02);\n" +
        "    float fresnel = 0.03 + 0.97 * pow(1.0 - NdotV, 4.5);\n" +
        "    float depth = clamp((u_WaterLevelY - u_FloorY) * 0.85, 0.2, 1.0);\n" +
        "    vec3 bodyCol = mix(vec3(0.06, 0.58, 0.72), vec3(0.02, 0.18, 0.34), depth * (1.0 - v_WaveCrest * 0.35));\n" +
        "    vec3 sss = vec3(0.08, 0.76, 0.74) * pow(max(dot(V, -u_SunDir + N * 0.45), 0.0), 3.0) * v_WaveCrest * 0.45;\n" +
        "    float foam = smoothstep(0.78, 1.0, v_WaveCrest) * 0.28;\n" +
        "    for (int i = 0; i < 12; i++) {\n" +
        "        if (i >= u_ProxyCount) break;\n" +
        "        vec3 cPos = u_ProxyPosRad[i].xyz; float cRad = u_ProxyPosRad[i].w;\n" +
        "        if (abs(cPos.y - u_WaterLevelY) < cRad * 1.25) {\n" +
        "            float dSurface = abs(length(v_WorldPos.xz - cPos.xz) - cRad * 0.88);\n" +
        "            foam = max(foam, (1.0 - smoothstep(0.0, 0.28, dSurface)) * (0.65 + 0.35 * sin(dSurface * 26.0 - u_Time * 5.0)) * 0.82);\n" +
        "        }\n" +
        "    }\n" +
        "    float sunGlint = pow(max(dot(N, normalize(V + u_SunDir)), 0.0), 420.0) * 4.8;\n" +
        "    vec3 finalCol = mix(bodyCol + sss, reflCol, fresnel) + vec3(1.0, 0.96, 0.88) * sunGlint;\n" +
        "    if (u_FlashColorInt.w > 0.02) {\n" +
        "        float fd = length(u_FlashPosRad.xyz - v_WorldPos);\n" +
        "        finalCol += u_FlashColorInt.rgb * (u_FlashColorInt.w * 0.35 / (1.0 + fd * fd * 0.18));\n" +
        "    }\n" +
        "    finalCol = mix(finalCol, vec3(0.92, 0.97, 1.0), clamp(foam, 0.0, 0.88));\n" +
        "    float edgeFade = 1.0 - smoothstep(19.5, 24.5, radial);\n" +
        "    fragColor = vec4(finalCol, clamp(mix(0.60, 0.92, fresnel) + foam * 0.35, 0.0, 0.96) * edgeFade);\n" +
        "}\n";

    public static final String VFX_VERT =
        "#version 300 es\n" +
        "precision highp float;\n" +
        "layout(location = 0) in vec3 a_Center;\n" +
        "layout(location = 1) in vec2 a_Corner;\n" +
        "layout(location = 2) in vec2 a_SizeSeed;\n" +
        "layout(location = 3) in vec2 a_KindLife;\n" +
        "layout(location = 4) in vec3 a_Color;\n" +
        "uniform mat4 u_VP;\n" +
        "uniform vec3 u_CamRight;\n" +
        "uniform vec3 u_CamUp;\n" +
        "out vec2 v_QuadUV;\n" +
        "out float v_Kind;\n" +
        "out float v_Life;\n" +
        "out float v_Seed;\n" +
        "out vec3 v_Color;\n" +
        "void main() {\n" +
        "    float sz = a_SizeSeed.x;\n" +
        "    float seed = a_SizeSeed.y;\n" +
        "    float kind = a_KindLife.x;\n" +
        "    v_QuadUV = a_Corner;\n" +
        "    v_Kind = kind;\n" +
        "    v_Life = a_KindLife.y;\n" +
        "    v_Seed = seed;\n" +
        "    v_Color = a_Color;\n" +
        "    vec3 worldPos;\n" +
        "    if (abs(kind - 1.0) < 0.2) {\n" +
        "        worldPos = a_Center + vec3(a_Corner.x * sz, 0.0, a_Corner.y * sz);\n" +
        "    } else if (abs(kind - 2.0) < 0.2) {\n" +
        "        worldPos = a_Center + u_CamRight * (a_Corner.x * sz * 0.42) + u_CamUp * (a_Corner.y * sz * seed);\n" +
        "    } else {\n" +
        "        float ang = seed * 0.35 + a_KindLife.y * 1.4;\n" +
        "        float cs = cos(ang), sn = sin(ang);\n" +
        "        vec2 rc = vec2(a_Corner.x * cs - a_Corner.y * sn, a_Corner.x * sn + a_Corner.y * cs);\n" +
        "        worldPos = a_Center + (u_CamRight * rc.x + u_CamUp * rc.y) * sz;\n" +
        "    }\n" +
        "    gl_Position = u_VP * vec4(worldPos, 1.0);\n" +
        "}\n";

    public static final String VFX_FRAG =
        "#version 300 es\n" +
        "precision highp float;\n" +
        "in vec2 v_QuadUV;\n" +
        "in float v_Kind;\n" +
        "in float v_Life;\n" +
        "in float v_Seed;\n" +
        "in vec3 v_Color;\n" +
        "uniform float u_Time;\n" +
        "out vec4 fragColor;\n" +
        "float hash21(vec2 p) {\n" +
        "    p = fract(p * vec2(127.1, 311.7));\n" +
        "    p += dot(p, p + 34.23);\n" +
        "    return fract(p.x * p.y);\n" +
        "}\n" +
        "float noise2(vec2 p) {\n" +
        "    vec2 i = floor(p); vec2 f = fract(p);\n" +
        "    f = f * f * (3.0 - 2.0 * f);\n" +
        "    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),\n" +
        "               mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);\n" +
        "}\n" +
        "void main() {\n" +
        "    float r = length(v_QuadUV);\n" +
        "    if (r > 1.0) discard;\n" +
        "    int kind = int(v_Kind + 0.5);\n" +
        "    float fade = 1.0 - smoothstep(0.68, 1.0, v_Life);\n" +
        "    if (kind == 0) {\n" +
        "        float n = noise2(v_QuadUV * 3.4 + vec2(v_Seed, -u_Time * 3.8)) * 0.65\n" +
        "                + noise2(v_QuadUV * 7.2 - vec2(u_Time * 5.0, v_Seed)) * 0.35;\n" +
        "        float shape = clamp((1.0 - r * r) + (n - 0.5) * 0.55, 0.0, 1.0);\n" +
        "        float heat = shape * (1.0 - v_Life * 0.72);\n" +
        "        vec3 blackbody = mix(vec3(0.85, 0.14, 0.02), vec3(1.0, 0.62, 0.12), smoothstep(0.15, 0.55, heat));\n" +
        "        blackbody = mix(blackbody, vec3(1.35, 1.28, 1.05), smoothstep(0.58, 0.92, heat));\n" +
        "        fragColor = vec4(blackbody * v_Color * (2.6 * shape * fade), shape * fade);\n" +
        "    } else if (kind == 1) {\n" +
        "        float ring = exp(-pow((r - 0.80) * 9.5, 2.0));\n" +
        "        fragColor = vec4(v_Color * ring * (3.2 * (1.0 - v_Life)), ring * (1.0 - v_Life));\n" +
        "    } else if (kind == 2) {\n" +
        "        float core = exp(-r * r * 5.5);\n" +
        "        fragColor = vec4((v_Color * 2.8 + vec3(0.9)) * core * fade, core * fade);\n" +
        "    } else if (kind == 3) {\n" +
        "        float billow = noise2(v_QuadUV * 2.8 + vec2(v_Seed, u_Time * 0.7));\n" +
        "        float alpha = smoothstep(1.0, 0.18, r + (billow - 0.5) * 0.35) * smoothstep(0.0, 0.12, v_Life) * (1.0 - v_Life) * 0.68;\n" +
        "        vec3 smokeCol = v_Color * (0.65 + 0.55 * clamp(v_QuadUV.y * 0.5 + 0.5, 0.0, 1.0));\n" +
        "        fragColor = vec4(smokeCol, clamp(alpha, 0.0, 0.82));\n" +
        "    } else {\n" +
        "        float glow = exp(-r * r * 4.2);\n" +
        "        fragColor = vec4(v_Color * (2.4 * glow * fade), glow * fade);\n" +
        "    }\n" +
        "}\n";

    public static final String POST_CAS_VERT =
        "#version 300 es\n" +
        "precision highp float;\n" +
        "out vec2 v_UV;\n" +
        "void main() {\n" +
        "    vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);\n" +
        "    v_UV = pos * 0.5 + 0.5;\n" +
        "    gl_Position = vec4(pos, 0.0, 1.0);\n" +
        "}\n";

    public static final String POST_CAS_FRAG =
        "#version 300 es\n" +
        "precision highp float;\n" +
        "in vec2 v_UV;\n" +
        "out vec4 fragColor;\n" +
        "uniform sampler2D u_SceneTex;\n" +
        "uniform sampler2D u_HistoryTex;\n" +
        "uniform vec2 u_TexelSize;\n" +
        "uniform vec2 u_RenderRes;\n" +
        "uniform vec4 u_JitterUV;\n" +
        "uniform float u_Sharpness;\n" +
        "uniform float u_TemporalBlend;\n" +
        "uniform int u_DlssGen;\n" +
        "uniform int u_ChronoEnabled;\n" +
        "uniform vec2 u_MotionVec;\n" +
        "uniform float u_SubFrameAlpha;\n" +
        "uniform float u_BloomStrength;\n" +
        "uniform float u_FlareStrength;\n" +
        "uniform float u_Aspect;\n" +
        "uniform vec3 u_SunScreenPos;\n" +
        "uniform vec3 u_FlashScreenPos;\n" +
        "\n" +
        "// Perceptual Reinhard HDR Compression (Karis 2014) -> prevents HDR highlights from blowing up YCoCg chroma!\n" +
        "float getLuma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }\n" +
        "vec3 hdrToPercep(vec3 c) { return c / (1.0 + getLuma(c)); }\n" +
        "vec3 percepToHdr(vec3 p) { return p / max(0.004, 1.0 - min(getLuma(p), 0.996)); }\n" +
        "\n" +
        "vec3 rgbToYCoCg(vec3 c) {\n" +
        "    return vec3(0.25 * c.r + 0.5 * c.g + 0.25 * c.b, 0.5 * c.r - 0.5 * c.b, -0.25 * c.r + 0.5 * c.g - 0.25 * c.b);\n" +
        "}\n" +
        "vec3 yCoCgToRgb(vec3 y) {\n" +
        "    float tmp = y.x - y.z;\n" +
        "    return max(vec3(0.0), vec3(tmp + y.y, y.x + y.z, tmp - y.y));\n" +
        "}\n" +
        "\n" +
        "// 5-Tap Hardware-Bilinear Bicubic Catmull-Rom Upsampler (Jimenez / UE5 TSR) — Razor-sharp subpixel upscaling!\n" +
        "vec3 sampleCatmullRom5Tap(sampler2D tex, vec2 uv, vec2 res, vec2 invRes) {\n" +
        "    vec2 samplePos = uv * res;\n" +
        "    vec2 tc1 = floor(samplePos - 0.5) + 0.5;\n" +
        "    vec2 f = samplePos - tc1;\n" +
        "    vec2 f2 = f * f;\n" +
        "    vec2 f3 = f2 * f;\n" +
        "    vec2 w0 = f2 - 0.5 * (f3 + f);\n" +
        "    vec2 w1 = 1.5 * f3 - 2.5 * f2 + 1.0;\n" +
        "    vec2 w3 = 0.5 * (f3 - f2);\n" +
        "    vec2 w2 = 1.0 - w0 - w1 - w3;\n" +
        "    vec2 w12 = w1 + w2;\n" +
        "    vec2 tc0  = (tc1 - 1.0) * invRes;\n" +
        "    vec2 tc3  = (tc1 + 2.0) * invRes;\n" +
        "    vec2 tc12 = (tc1 + w2 / max(w12, vec2(1e-4))) * invRes;\n" +
        "    float s0 = w12.x * w0.y;\n" +
        "    float s1 = w0.x  * w12.y;\n" +
        "    float s2 = w12.x * w12.y;\n" +
        "    float s3 = w3.x  * w12.y;\n" +
        "    float s4 = w12.x * w3.y;\n" +
        "    float wSum = max(1e-4, s0 + s1 + s2 + s3 + s4);\n" +
        "    vec3 sum = texture(tex, vec2(tc12.x, tc0.y)).rgb * s0\n" +
        "             + texture(tex, vec2(tc0.x, tc12.y)).rgb * s1\n" +
        "             + texture(tex, vec2(tc12.x, tc12.y)).rgb * s2\n" +
        "             + texture(tex, vec2(tc3.x, tc12.y)).rgb * s3\n" +
        "             + texture(tex, vec2(tc12.x, tc3.y)).rgb * s4;\n" +
        "    return max(vec3(0.0), sum / wSum);\n" +
        "}\n" +
        "\n" +
        "// True 3x3 Matrix ACES RRT+ODT Tone Mapping (Stephen Hill Fit) — Natural Cinema Color Science, Zero Hue Skew!\n" +
        "vec3 acesFitted(vec3 color) {\n" +
        "    const mat3 ACESInput = mat3(\n" +
        "        0.59719, 0.07600, 0.02840,\n" +
        "        0.35458, 0.90834, 0.13383,\n" +
        "        0.04823, 0.01566, 0.83777\n" +
        "    );\n" +
        "    const mat3 ACESOutput = mat3(\n" +
        "         1.60475, -0.10208, -0.00327,\n" +
        "        -0.53108,  1.10813, -0.07276,\n" +
        "        -0.07367, -0.00605,  1.07602\n" +
        "    );\n" +
        "    vec3 v = ACESInput * color;\n" +
        "    vec3 a = v * (v + 0.0245786) - 0.000090537;\n" +
        "    vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;\n" +
        "    return clamp(ACESOutput * (a / b), 0.0, 1.0);\n" +
        "}\n" +
        "\n" +
        "// Clean Optical Solar Aperture Glow (No VHS cyan/magenta blobs!)\n" +
        "vec3 evalLensFlare(vec2 uv, vec2 lightUV, vec3 tint, float vis) {\n" +
        "    if (vis <= 0.01) return vec3(0.0);\n" +
        "    vec2 d = (uv - lightUV) * vec2(u_Aspect, 1.0);\n" +
        "    float dist = length(d);\n" +
        "    if (dist > 0.52) return vec3(0.0);\n" +
        "    float core = exp(-dist * 16.0) * 0.34;\n" +
        "    float rays = 0.0;\n" +
        "    if (dist > 0.002) {\n" +
        "        vec2 dn = d / dist;\n" +
        "        float c3 = dn.x * (4.0 * dn.x * dn.x - 3.0);\n" +
        "        float r6 = abs(2.0 * c3 * c3 - 1.0);\n" +
        "        float r6p = r6 * r6; r6p = r6p * r6p; r6p = r6p * r6p;\n" +
        "        rays = r6p * exp(-dist * 8.5) * 0.20;\n" +
        "    }\n" +
        "    return tint * (core + rays) * vis;\n" +
        "}\n" +
        "\n" +
        "void main() {\n" +
        "    vec2 tx = u_TexelSize;\n" +
        "    // Exact un-jittered UV in current FBO -> 100% eliminates frame-to-frame Halton wobble!\n" +
        "    vec2 uvCurr = clamp(v_UV + u_JitterUV.xy, vec2(0.001), vec2(0.999));\n" +
        "    vec3 n = texture(u_SceneTex, uvCurr + vec2(0.0, tx.y)).rgb;\n" +
        "    vec3 s = texture(u_SceneTex, uvCurr - vec2(0.0, tx.y)).rgb;\n" +
        "    vec3 e = texture(u_SceneTex, uvCurr + vec2(tx.x, 0.0)).rgb;\n" +
        "    vec3 w = texture(u_SceneTex, uvCurr - vec2(tx.x, 0.0)).rgb;\n" +
        "    vec3 c;\n" +
        "\n" +
        "    if (u_DlssGen == 15) {\n" +
        "        // === ASTRA DLSS 1.5 ⚡ (ULTRA-FAST 5-TAP TEMPORAL + POST FAST-CAS 1.5) ===\n" +
        "        c = texture(u_SceneTex, uvCurr).rgb;\n" +
        "        vec3 pC = hdrToPercep(c);\n" +
        "        vec3 pN = hdrToPercep(n), pS = hdrToPercep(s), pE = hdrToPercep(e), pW = hdrToPercep(w);\n" +
        "        vec3 minCross = min(pC, min(min(pN, pS), min(pE, pW)));\n" +
        "        vec3 maxCross = max(pC, max(max(pN, pS), max(pE, pW)));\n" +
        "\n" +
        "        if (u_TemporalBlend > 0.001) {\n" +
        "            vec2 uvHStatic = clamp(v_UV + u_JitterUV.zw, vec2(0.001), vec2(0.999));\n" +
        "            vec2 uvHMotion = clamp(v_UV + u_JitterUV.zw - u_MotionVec, vec2(0.001), vec2(0.999));\n" +
        "            vec3 h0 = hdrToPercep(texture(u_HistoryTex, uvHStatic).rgb);\n" +
        "            vec3 h1 = hdrToPercep(texture(u_HistoryTex, uvHMotion).rgb);\n" +
        "            vec3 pHist = (abs(getLuma(h1 - pC)) < abs(getLuma(h0 - pC))) ? h1 : h0;\n" +
        "            float conf = exp(-abs(getLuma(pHist) - getLuma(pC)) * 6.5);\n" +
        "            pHist = clamp(pHist, minCross, maxCross);\n" +
        "            pC = mix(pC, pHist, clamp(u_TemporalBlend * conf, 0.0, 0.24));\n" +
        "        }\n" +
        "        if (u_Sharpness > 0.01) {\n" +
        "            vec3 amp = clamp(min(minCross, 1.0 - maxCross) / max(maxCross, vec3(1e-4)), 0.0, 1.0);\n" +
        "            vec3 wFast = -sqrt(amp) * mix(0.0, 0.16, clamp(u_Sharpness, 0.0, 1.0));\n" +
        "            pC = clamp((pC + (pN + pS + pE + pW) * wFast) / max(vec3(0.25), 1.0 + 4.0 * wFast), vec3(0.0), vec3(0.995));\n" +
        "        }\n" +
        "        c = percepToHdr(pC);\n" +
        "    } else {\n" +
        "        // === ASTRA DLSS 2.0 💎 (5-TAP BICUBIC CATMULL-ROM + PERCEPTUAL YCoCg TIGHT-CHROMA TAAU + POST RCAS 2.0) ===\n" +
        "        c = sampleCatmullRom5Tap(u_SceneTex, uvCurr, u_RenderRes, tx);\n" +
        "        vec3 ne = texture(u_SceneTex, uvCurr + vec2(tx.x, tx.y)).rgb;\n" +
        "        vec3 nw = texture(u_SceneTex, uvCurr + vec2(-tx.x, tx.y)).rgb;\n" +
        "        vec3 se = texture(u_SceneTex, uvCurr + vec2(tx.x, -tx.y)).rgb;\n" +
        "        vec3 sw = texture(u_SceneTex, uvCurr + vec2(-tx.x, -tx.y)).rgb;\n" +
        "\n" +
        "        vec3 pC  = hdrToPercep(c);\n" +
        "        vec3 pN  = hdrToPercep(n),  pS  = hdrToPercep(s),  pE  = hdrToPercep(e),  pW  = hdrToPercep(w);\n" +
        "        vec3 pNE = hdrToPercep(ne), pNW = hdrToPercep(nw), pSE = hdrToPercep(se), pSW = hdrToPercep(sw);\n" +
        "\n" +
        "        if (u_TemporalBlend > 0.001) {\n" +
        "            vec3 yC  = rgbToYCoCg(pC);\n" +
        "            vec3 y1  = rgbToYCoCg(pN),  y2 = rgbToYCoCg(pS),  y3 = rgbToYCoCg(pE),  y4 = rgbToYCoCg(pW);\n" +
        "            vec3 y5  = rgbToYCoCg(pNE), y6 = rgbToYCoCg(pNW), y7 = rgbToYCoCg(pSE), y8 = rgbToYCoCg(pSW);\n" +
        "\n" +
        "            vec3 mu = (yC + y1 + y2 + y3 + y4 + y5 + y6 + y7 + y8) / 9.0;\n" +
        "            vec3 m2 = (yC*yC + y1*y1 + y2*y2 + y3*y3 + y4*y4 + y5*y5 + y6*y6 + y7*y7 + y8*y8) / 9.0;\n" +
        "            vec3 sigma = sqrt(max(vec3(0.0), m2 - mu * mu));\n" +
        "            vec3 yMinCross = min(yC, min(min(y1, y2), min(y3, y4)));\n" +
        "            vec3 yMaxCross = max(yC, max(max(y1, y2), max(y3, y4)));\n" +
        "\n" +
        "            // 2-Candidate Motion Match (Foreground Static vs Background Orbit) -> Zero Hero Ghosting!\n" +
        "            vec2 uvHStatic = clamp(v_UV + u_JitterUV.zw, vec2(0.001), vec2(0.999));\n" +
        "            vec2 uvHMotion = clamp(v_UV + u_JitterUV.zw - u_MotionVec, vec2(0.001), vec2(0.999));\n" +
        "            vec3 yH0 = rgbToYCoCg(hdrToPercep(sampleCatmullRom5Tap(u_HistoryTex, uvHStatic, u_RenderRes, tx)));\n" +
        "            vec3 yH1 = rgbToYCoCg(hdrToPercep(sampleCatmullRom5Tap(u_HistoryTex, uvHMotion, u_RenderRes, tx)));\n" +
        "            vec3 yRawHist = (abs(yH1.x - yC.x) < abs(yH0.x - yC.x)) ? yH1 : yH0;\n" +
        "\n" +
        "            // Tight Chrominance Clamp (Co/Cg = 0.35 sigma) -> 100% eliminates VHS color bleeding!\n" +
        "            vec3 extent = sigma * vec3(0.85, 0.35, 0.35);\n" +
        "            vec3 boxMin = max(yMinCross - vec3(0.01, 0.002, 0.002), mu - extent);\n" +
        "            vec3 boxMax = min(yMaxCross + vec3(0.01, 0.002, 0.002), mu + extent);\n" +
        "            vec3 yHist = clamp(yRawHist, boxMin, boxMax);\n" +
        "\n" +
        "            float lumaDiff = abs(yRawHist.x - yC.x);\n" +
        "            float confidence = exp(-lumaDiff * 8.0);\n" +
        "            float blendW = clamp(u_TemporalBlend * (0.30 + 0.70 * confidence), 0.0, 0.24);\n" +
        "            pC = clamp(yCoCgToRgb(mix(yC, yHist, blendW)), vec3(0.0), vec3(0.995));\n" +
        "        }\n" +
        "\n" +
        "        // Post-Resolve Perceptual RCAS 2.0 (Sharpening AFTER TAA -> Zero Ringing / Zero Dark Halos!)\n" +
        "        if (u_Sharpness > 0.01) {\n" +
        "            vec3 minCross = min(pC, min(min(pN, pS), min(pE, pW)));\n" +
        "            vec3 maxCross = max(pC, max(max(pN, pS), max(pE, pW)));\n" +
        "            float edgeGrad = abs(getLuma(pE - pW)) + abs(getLuma(pN - pS));\n" +
        "            float haloGuard = clamp(1.0 - edgeGrad * 1.15, 0.30, 1.0);\n" +
        "            vec3 amp = clamp(min(minCross, 1.0 - maxCross) / max(maxCross, vec3(1e-4)), 0.0, 1.0);\n" +
        "            vec3 wRcas = -sqrt(amp) * mix(0.0, 0.165, clamp(u_Sharpness, 0.0, 1.0)) * haloGuard;\n" +
        "            pC = clamp((pC + (pN + pS + pE + pW) * wRcas) / max(vec3(0.25), 1.0 + 4.0 * wRcas), vec3(0.0), vec3(0.995));\n" +
        "        }\n" +
        "        c = percepToHdr(pC);\n" +
        "    }\n" +
        "\n" +
        "    // High-Threshold Soft-Knee Physical HDR Bloom (Only genuine >1.45 HDR highlights glow!)\n" +
        "    if (u_BloomStrength > 0.01) {\n" +
        "        vec2 bOff = tx * 3.2;\n" +
        "        vec3 s1 = texture(u_SceneTex, uvCurr + vec2(bOff.x, bOff.y)).rgb;\n" +
        "        vec3 s2 = texture(u_SceneTex, uvCurr + vec2(-bOff.x, bOff.y)).rgb;\n" +
        "        vec3 s3 = texture(u_SceneTex, uvCurr + vec2(bOff.x, -bOff.y)).rgb;\n" +
        "        vec3 s4 = texture(u_SceneTex, uvCurr + vec2(-bOff.x, -bOff.y)).rgb;\n" +
        "        vec3 b0 = max(vec3(0.0), c  - vec3(1.45));\n" +
        "        vec3 b1 = max(vec3(0.0), s1 - vec3(1.45));\n" +
        "        vec3 b2 = max(vec3(0.0), s2 - vec3(1.45));\n" +
        "        vec3 b3 = max(vec3(0.0), s3 - vec3(1.45));\n" +
        "        vec3 b4 = max(vec3(0.0), s4 - vec3(1.45));\n" +
        "        vec3 bloom = (b0 * 0.24 + (b1 + b2 + b3 + b4) * 0.19);\n" +
        "        c += (bloom / (vec3(1.0) + bloom * 0.25)) * u_BloomStrength * 0.65;\n" +
        "    }\n" +
        "\n" +
        "    if (u_FlareStrength > 0.01) {\n" +
        "        vec3 sunSample = texture(u_SceneTex, clamp(u_SunScreenPos.xy, vec2(0.001), vec2(0.999))).rgb;\n" +
        "        float sunVisibility = smoothstep(0.55, 1.10, max(sunSample.r, max(sunSample.g, sunSample.b))) * step(0.0, u_SunScreenPos.x) * step(u_SunScreenPos.x, 1.0) * step(0.0, u_SunScreenPos.y) * step(u_SunScreenPos.y, 1.0);\n" +
        "        c += evalLensFlare(v_UV, u_SunScreenPos.xy, vec3(1.0, 0.90, 0.72), u_SunScreenPos.z * sunVisibility * u_FlareStrength * 0.55);\n" +
        "        c += evalLensFlare(v_UV, u_FlashScreenPos.xy, vec3(1.0, 0.74, 0.40), clamp(u_FlashScreenPos.z * 0.14, 0.0, 1.4) * u_FlareStrength);\n" +
        "    }\n" +
        "\n" +
        "    vec3 mapped = acesFitted(c * 1.02);\n" +
        "    float vig = 1.0 - dot(v_UV - 0.5, v_UV - 0.5) * 0.06;\n" +
        "    mapped = pow(mapped * clamp(vig, 0.92, 1.0), vec3(1.0 / 2.2));\n" +
        "    fragColor = vec4(mapped, 1.0);\n" +
        "}\n";

    public static final String WIRE_VERT =
        "#version 300 es\n" +
        "precision highp float;\n" +
        "layout(location = 0) in vec3 a_Position;\n" +
        "uniform mat4 u_MVP;\n" +
        "void main() {\n" +
        "    gl_Position = u_MVP * vec4(a_Position, 1.0);\n" +
        "}\n";

    public static final String WIRE_FRAG =
        "#version 300 es\n" +
        "precision highp float;\n" +
        "uniform vec3 u_WireColor;\n" +
        "out vec4 fragColor;\n" +
        "void main() {\n" +
        "    fragColor = vec4(u_WireColor, 0.65);\n" +
        "}\n";
}
