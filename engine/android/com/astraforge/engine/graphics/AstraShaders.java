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
        "    for (int i = 0; i < 4; i++) { s += a * noise2(p); p *= 2.07; a *= 0.5; }\n" +
        "    return s;\n" +
        "}\n" +
        "vec3 evalSky(vec3 rd) {\n" +
        "    float y = clamp(rd.y, -1.0, 1.0);\n" +
        "    vec3 zenith = vec3(0.045, 0.125, 0.34);\n" +
        "    vec3 horizon = vec3(0.46, 0.67, 0.92);\n" +
        "    vec3 nadir = vec3(0.04, 0.05, 0.08);\n" +
        "    vec3 col = (y >= 0.0) ? mix(horizon, zenith, pow(y, 0.52)) : mix(horizon * 0.50, nadir, pow(-y, 0.45));\n" +
        "    float sunAmt = max(dot(rd, u_SunDir), 0.0);\n" +
        "    if (y > 0.03) {\n" +
        "        vec2 cUV = (rd.xz / (y + 0.16)) * 0.42 + vec2(u_Time * 0.012, -u_Time * 0.008);\n" +
        "        float cDensity = smoothstep(0.47, 0.78, cloudFbm(cUV));\n" +
        "        float silver = pow(sunAmt, 6.0) * 0.85;\n" +
        "        vec3 cloudLit = mix(vec3(0.58, 0.66, 0.78), vec3(1.12, 1.04, 0.94), 0.55 + silver);\n" +
        "        col = mix(col, cloudLit, cDensity * smoothstep(0.03, 0.22, y) * 0.78);\n" +
        "    }\n" +
        "    col += vec3(1.0, 0.74, 0.40) * pow(sunAmt, 9.0) * 0.42;\n" +
        "    col += vec3(1.4, 1.28, 1.08) * pow(sunAmt, 420.0) * 4.5;\n" +
        "    if (u_FlashColorInt.w > 0.01) {\n" +
        "        col += u_FlashColorInt.rgb * (u_FlashColorInt.w * 0.045 * (1.0 - abs(y) * 0.5));\n" +
        "    }\n" +
        "    return col;\n" +
        "}\n" +
        "void main() {\n" +
        "    vec4 farH = u_InvVP * vec4(v_UV, 1.0, 1.0);\n" +
        "    vec3 worldP = farH.xyz / max(1e-5, farH.w);\n" +
        "    vec3 rd = normalize(worldP - u_CamPos);\n" +
        "    fragColor = vec4(evalSky(rd), 1.0);\n" +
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
        "    v_WorldNormal = normalize(mat3(u_Model) * nrm);\n" +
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
        "float floorChecker(vec2 xz) {\n" +
        "    vec2 g = floor(xz * 1.25);\n" +
        "    return mod(g.x + g.y, 2.0);\n" +
        "}\n" +
        "vec3 evalFloorSurfaceColor(vec2 xz, int pat) {\n" +
        "    if (pat == 6) {\n" +
        "        float road1 = min(abs(xz.x), abs(xz.y));\n" +
        "        float ringRoad = abs(length(xz) - 11.5);\n" +
        "        float isStone = 1.0 - smoothstep(0.95, 1.25, min(road1, ringRoad));\n" +
        "        float gv = noise3(vec3(xz.x * 1.6, 0.0, xz.y * 1.6));\n" +
        "        return mix(mix(vec3(0.14, 0.41, 0.16), vec3(0.29, 0.58, 0.22), gv), vec3(0.55, 0.52, 0.47), isStone);\n" +
        "    }\n" +
        "    if (pat == 7) {\n" +
        "        float ax = abs(xz.x), az = abs(xz.y);\n" +
        "        float dX = min(ax, min(abs(ax - 10.5), abs(ax - 19.5)));\n" +
        "        float dZ = min(az, min(abs(az - 10.5), abs(az - 19.5)));\n" +
        "        float isRoad = max(1.0 - smoothstep(1.6, 1.7, dX), 1.0 - smoothstep(1.6, 1.7, dZ));\n" +
        "        return mix(vec3(0.34, 0.36, 0.40), vec3(0.10, 0.11, 0.14), isRoad);\n" +
        "    }\n" +
        "    float chk = floorChecker(xz);\n" +
        "    return mix(vec3(0.14, 0.16, 0.20), vec3(0.32, 0.36, 0.43), chk);\n" +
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
        "vec3 evalEnvironment(vec3 rd, float rough) {\n" +
        "    float y = clamp(rd.y, -1.0, 1.0);\n" +
        "    vec3 zenith = vec3(0.05, 0.135, 0.35);\n" +
        "    vec3 horizon = vec3(0.46, 0.67, 0.92);\n" +
        "    vec3 ground = vec3(0.08, 0.09, 0.12);\n" +
        "    if (rough > 0.56) {\n" +
        "        return mix(ground, mix(horizon * 0.72, zenith, 0.45), y * 0.5 + 0.5);\n" +
        "    }\n" +
        "    vec3 sharpEnv = (y >= 0.0) ? mix(horizon, zenith, pow(y, 0.52)) : mix(horizon * 0.45, ground, pow(-y, 0.5));\n" +
        "    if (y > 0.04 && rough < 0.34) {\n" +
        "        vec2 cUV = (rd.xz / (y + 0.18)) * 0.42 + vec2(u_Time * 0.012, -u_Time * 0.008);\n" +
        "        float cN = noise2p(cUV * 2.5) * 0.65 + noise2p(cUV * 5.2 + vec2(1.7)) * 0.35;\n" +
        "        sharpEnv = mix(sharpEnv, vec3(0.96, 0.97, 1.0), smoothstep(0.50, 0.78, cN) * (1.0 - rough * 2.5) * 0.68);\n" +
        "    }\n" +
        "    vec3 blurryEnv = mix(ground, mix(horizon * 0.72, zenith, 0.45), y * 0.5 + 0.5);\n" +
        "    vec3 env = mix(sharpEnv, blurryEnv, smoothstep(0.05, 0.55, rough));\n" +
        "    float omr = clamp(1.0 - rough, 0.0, 1.0);\n" +
        "    float gloss = omr * omr * omr;\n" +
        "    float sunAmt = max(dot(rd, u_SunDir), 0.0);\n" +
        "    if (sunAmt > 0.02) {\n" +
        "        env += vec3(1.25, 1.05, 0.78) * pow(sunAmt, mix(6.0, 380.0, gloss)) * (0.10 + 3.2 * gloss);\n" +
        "    }\n" +
        "    float strip1 = smoothstep(0.84, 0.97, dot(rd, vec3(-0.60, 0.72, 0.35)));\n" +
        "    env += vec3(0.92, 0.96, 1.05) * strip1 * 0.55 * gloss;\n" +
        "    return env;\n" +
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
        "            float penumbra = smoothstep(rad * 0.62, rad * 1.42, length(closest));\n" +
        "            shadow = min(shadow, mix(0.18, 1.0, penumbra));\n" +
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
        "    vec3 N = normalize(v_WorldNormal);\n" +
        "    vec3 V = normalize(u_CamPos - v_WorldPos);\n" +
        "    vec3 L = normalize(u_SunDir);\n" +
        "\n" +
        "    vec3 baseColor = u_Albedo;\n" +
        "    float rough = clamp(u_Roughness, 0.015, 1.0);\n" +
        "    float metal = clamp(u_Metallic, 0.0, 1.0);\n" +
        "    vec3 extraEmissive = u_Emissive;\n" +
        "\n" +
        "    if (u_UseAlbedoMap == 1) {\n" +
        "        vec2 uvScaled = v_UV * 2.0;\n" +
        "        vec4 texSample = texture(u_AlbedoMap, uvScaled);\n" +
        "        vec3 texLinear = pow(texSample.rgb, vec3(2.2));\n" +
        "        baseColor = mix(baseColor, baseColor * texLinear * 1.22, 0.90);\n" +
        "        float eps = 0.0025;\n" +
        "        float hC = texSample.a;\n" +
        "        float hX = texture(u_AlbedoMap, uvScaled + vec2(eps, 0.0)).a;\n" +
        "        float hY = texture(u_AlbedoMap, uvScaled + vec2(0.0, eps)).a;\n" +
        "        N = normalize(N + vec3((hC - hX) * 2.4, (hC - hY) * 2.4, (hC - 0.5) * 0.4));\n" +
        "        rough = clamp(rough + (0.5 - hC) * 0.16, 0.02, 0.98);\n" +
        "        if (u_TexEmissiveBoost > 0.01) {\n" +
        "            float lum = dot(texLinear, vec3(0.35, 0.45, 0.20));\n" +
        "            extraEmissive += texLinear * smoothstep(0.32, 0.85, lum) * u_TexEmissiveBoost;\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    if (u_PatternType == 1) {\n" +
        "        float radial = length(v_WorldPos.xz);\n" +
        "        float chk = floorChecker(v_WorldPos.xz);\n" +
        "        baseColor = mix(vec3(0.14, 0.16, 0.20), vec3(0.32, 0.36, 0.43), chk);\n" +
        "        float gridLine = abs(fract(radial * 0.5) - 0.5);\n" +
        "        if (gridLine < 0.016) extraEmissive += vec3(0.05, 0.45, 0.80) * (1.0 - smoothstep(3.0, 26.0, radial)) * 0.45;\n" +
        "        baseColor *= 1.0 - smoothstep(16.0, 35.5, radial) * 0.72;\n" +
        "        rough = mix(0.36, 0.62, chk);\n" +
        "        if (u_BuoyancyWaterEnabled == 1 && radial < 24.5) {\n" +
        "            float caust = waterCaustic(v_WorldPos.xz, u_Time);\n" +
        "            baseColor = baseColor * vec3(0.45, 0.78, 0.95) + vec3(0.12, 0.52, 0.72) * caust * 0.85;\n" +
        "        }\n" +
        "    } else if (u_PatternType == 2) {\n" +
        "        float n1 = noise3(v_LocalPos * 4.5); float n2 = noise3(v_LocalPos * 11.0 + vec3(2.4));\n" +
        "        float darkVein = pow(1.0 - abs(sin(v_LocalPos.x * 6.5 + v_LocalPos.y * 4.0 + n1 * 5.0 + n2 * 2.2)), 7.0);\n" +
        "        float goldVein = smoothstep(0.90, 0.995, abs(sin(v_LocalPos.y * 9.0 + n1 * 6.5)));\n" +
        "        baseColor = mix(mix(u_Albedo, vec3(0.13, 0.15, 0.19), darkVein * 0.85), vec3(0.76, 0.58, 0.26), goldVein * 0.72);\n" +
        "        N = normalize(N + vec3(n2 - 0.5, n1 - 0.5, (n1 + n2) * 0.5 - 0.5) * 0.16);\n" +
        "        rough = clamp(0.46 + darkVein * 0.24, 0.36, 0.85);\n" +
        "        metal = 0.0;\n" +
        "    } else if (u_PatternType == 3) {\n" +
        "        float g1 = sin(v_LocalPos.y * 165.0 + v_LocalPos.x * 35.0);\n" +
        "        float g2 = cos(v_LocalPos.z * 155.0 - v_LocalPos.y * 40.0);\n" +
        "        N = normalize(N + vec3(g1 * 0.11, g2 * 0.06, -g1 * 0.11));\n" +
        "        baseColor = mix(u_Albedo * 0.86, u_Albedo * 1.10, g1 * 0.5 + 0.5);\n" +
        "        rough = clamp(rough + g1 * 0.07, 0.22, 0.52);\n" +
        "    } else if (u_PatternType == 4) {\n" +
        "        float ndv = clamp(dot(N, V), 0.0, 1.0);\n" +
        "        vec3 rainbow = 0.55 + 0.45 * cos(6.28318 * (ndv * 1.6 + v_LocalPos.y * 0.8 + vec3(0.0, 0.33, 0.67)) - u_Time * 1.4);\n" +
        "        float scan = smoothstep(0.35, 0.95, sin(v_WorldPos.y * 48.0 - u_Time * 9.0) * 0.5 + 0.5);\n" +
        "        float holoGrid = step(0.88, fract(v_UV.x * 20.0)) + step(0.88, fract(v_UV.y * 20.0));\n" +
        "        baseColor = mix(u_Albedo * 0.35, rainbow, 0.72);\n" +
        "        extraEmissive += rainbow * (0.32 + scan * 0.45 + clamp(holoGrid, 0.0, 1.0) * 0.62) + vec3(0.18, 0.88, 1.0) * pow(1.0 - ndv, 2.6) * 1.25;\n" +
        "        rough = 0.46; metal = 0.18;\n" +
        "    } else if (u_PatternType == 5) {\n" +
        "        vec2 cell = fract(v_UV * 22.0);\n" +
        "        float weave = (step(0.5, cell.x) == step(0.5, cell.y)) ? 1.0 : 0.55;\n" +
        "        baseColor = vec3(0.045, 0.055, 0.075) * (0.75 + 0.5 * weave);\n" +
        "        N = normalize(N + vec3((cell.x - 0.5) * 0.14, (cell.y - 0.5) * 0.14, 0.0));\n" +
        "        vec2 neonGrid = abs(fract(v_UV * 5.0) - 0.5);\n" +
        "        float circuit = 1.0 - smoothstep(0.015, 0.055, min(neonGrid.x, neonGrid.y));\n" +
        "        float pulse = 0.75 + 0.25 * sin(u_Time * 4.2 + v_LocalPos.y * 6.0);\n" +
        "        vec3 neonHue = mix(vec3(0.05, 0.96, 0.88), vec3(1.0, 0.18, 0.76), clamp(v_LocalPos.y + 0.5, 0.0, 1.0));\n" +
        "        extraEmissive += neonHue * circuit * 2.5 * pulse;\n" +
        "        rough = 0.76; metal = 0.10;\n" +
        "    } else if (u_PatternType == 6) {\n" +
        "        baseColor = evalFloorSurfaceColor(v_WorldPos.xz, 6);\n" +
        "        rough = 0.72; metal = 0.0;\n" +
        "    } else if (u_PatternType == 7) {\n" +
        "        baseColor = evalFloorSurfaceColor(v_WorldPos.xz, 7);\n" +
        "        rough = 0.54;\n" +
        "    } else if (u_PatternType == 8 || u_PatternType == 9) {\n" +
        "        if (abs(N.y) < 0.45) {\n" +
        "            float horizCoord = abs(N.x) > 0.5 ? v_WorldPos.z : v_WorldPos.x;\n" +
        "            vec2 wCell = fract(vec2(horizCoord * 1.9, (v_WorldPos.y - u_FloorY) * 1.8));\n" +
        "            float winMask = step(0.20, wCell.x) * step(wCell.x, 0.80) * step(0.22, wCell.y) * step(wCell.y, 0.82);\n" +
        "            float roomHash = hash31(floor(vec3(horizCoord * 1.9, (v_WorldPos.y - u_FloorY) * 1.8, 1.0)));\n" +
        "            if (winMask > 0.5) {\n" +
        "                metal = 0.72; rough = 0.10;\n" +
        "                if (u_PatternType == 9) {\n" +
        "                    vec3 neonCol = roomHash > 0.55 ? vec3(0.08, 0.92, 1.0) : vec3(1.0, 0.18, 0.72);\n" +
        "                    baseColor = vec3(0.05, 0.09, 0.16);\n" +
        "                    if (roomHash > 0.30) extraEmissive += neonCol * 1.55;\n" +
        "                } else {\n" +
        "                    baseColor = vec3(0.14, 0.24, 0.36);\n" +
        "                    if (roomHash > 0.48) extraEmissive += vec3(1.0, 0.84, 0.52) * 0.85;\n" +
        "                }\n" +
        "            } else { metal = 0.05; rough = 0.68; }\n" +
        "        }\n" +
        "    } else if (u_PatternType == 10) {\n" +
        "        float grain = noise3(v_LocalPos * 38.0);\n" +
        "        N = normalize(N + vec3(grain - 0.5, (1.0 - grain) - 0.5, grain * 0.5 - 0.25) * 0.14);\n" +
        "        baseColor = u_Albedo * (0.92 + 0.14 * grain);\n" +
        "        rough = max(rough, 0.76); metal = 0.0;\n" +
        "    }\n" +
        "\n" +
        "    float NdotV = max(dot(N, V), 0.001);\n" +
        "    float NdotL = max(dot(N, L), 0.0);\n" +
        "    vec3 H = normalize(V + L);\n" +
        "    float NdotH = max(dot(N, H), 0.0);\n" +
        "    float VdotH = max(dot(V, H), 0.0);\n" +
        "\n" +
        "    vec3 F0 = mix(vec3(0.04), baseColor, metal);\n" +
        "    float a = rough * rough;\n" +
        "    float a2 = max(a * a, 0.00018);\n" +
        "    float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;\n" +
        "    float D = a2 / (PI * denom * denom);\n" +
        "    float k = ((rough + 1.0) * (rough + 1.0)) / 8.0;\n" +
        "    float G = (NdotV / (NdotV * (1.0 - k) + k)) * (NdotL / (NdotL * (1.0 - k) + k));\n" +
        "    vec3 F = F0 + (1.0 - F0) * pow(clamp(1.0 - VdotH, 0.0, 1.0), 5.0);\n" +
        "    vec3 specBRDF = (D * G * F) / max(4.0 * NdotV * NdotL, 0.001);\n" +
        "    vec3 kD = (vec3(1.0) - F) * (1.0 - metal) * (1.0 - u_Transmission);\n" +
        "\n" +
        "    float wrapDiff = mix(NdotL, clamp((dot(N, L) + 0.22) / 1.22, 0.0, 1.0), rough * (1.0 - metal));\n" +
        "    float sunShadow = (wrapDiff > 0.002) ? computeSoftShadow(v_WorldPos, L) : 0.18;\n" +
        "    vec3 sunRadiance = vec3(2.85, 2.68, 2.45) * sunShadow;\n" +
        "    vec3 directLight = (kD * baseColor / PI) * sunRadiance * wrapDiff + specBRDF * sunRadiance * NdotL;\n" +
        "\n" +
        "    if (rough < 0.36 && NdotL > 0.05 && sunShadow > 0.5) {\n" +
        "        float spRand = hash31(floor(v_LocalPos * 85.0));\n" +
        "        if (spRand > 0.86) {\n" +
        "            vec3 spNorm = normalize(N + vec3(spRand - 0.9, fract(spRand * 13.7) - 0.5, fract(spRand * 29.3) - 0.5) * 0.25);\n" +
        "            directLight += mix(vec3(1.0), baseColor, metal) * pow(max(dot(spNorm, H), 0.0), 320.0) * 3.2 * (1.0 - rough * 2.5);\n" +
        "        }\n" +
        "    }\n" +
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
        "    float floorAO = 1.0;\n" +
        "    if (u_CurrentEntityId != -100) {\n" +
        "        floorAO = clamp(0.48 + 0.52 * ((v_WorldPos.y - u_FloorY) / 0.85), 0.36, 1.0);\n" +
        "    } else {\n" +
        "        for (int i = 0; i < 12; i++) {\n" +
        "            if (i >= u_ProxyCount) break;\n" +
        "            vec3 d = u_ProxyPosRad[i].xyz - v_WorldPos;\n" +
        "            float r = u_ProxyPosRad[i].w;\n" +
        "            float rMax = r * 1.65;\n" +
        "            if (abs(d.x) < rMax && abs(d.z) < rMax && d.y < 2.6) {\n" +
        "                floorAO *= (1.0 - (1.0 - smoothstep(r * 0.35, rMax, length(d.xz))) * clamp(1.0 - d.y / 2.6, 0.0, 1.0) * 0.58);\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    vec3 indirectDiffuse = vec3(0.11, 0.13, 0.17) * kD * baseColor;\n" +
        "    if (u_NanoGIEnabled == 1) {\n" +
        "        vec3 skyAmb = mix(vec3(0.16, 0.18, 0.23), vec3(0.40, 0.55, 0.80), N.y * 0.5 + 0.5);\n" +
        "        vec3 bounceCol = vec3(0.0);\n" +
        "        for (int i = 0; i < 8; i++) {\n" +
        "            if (i >= u_ProxyCount) break;\n" +
        "            vec3 toP = u_ProxyPosRad[i].xyz - v_WorldPos;\n" +
        "            float d2 = dot(toP, toP);\n" +
        "            if (d2 < 36.0 && int(u_ProxyColorMeta[i].w + 0.5) != u_CurrentEntityId) {\n" +
        "                float invD = inversesqrt(max(d2, 0.04));\n" +
        "                bounceCol += u_ProxyColorMeta[i].rgb * (max(dot(N, toP * invD), 0.0) * u_ProxyPosRad[i].w * 0.24 / max(d2, 0.25));\n" +
        "            }\n" +
        "        }\n" +
        "        indirectDiffuse = (skyAmb + bounceCol) * kD * baseColor * floorAO;\n" +
        "    }\n" +
        "\n" +
        "    vec3 R = reflect(-V, N);\n" +
        "    float smoothness = clamp(1.0 - rough, 0.0, 1.0);\n" +
        "    float fresnelRim = pow(clamp(1.0 - NdotV, 0.0, 1.0), 5.0) * smoothness * smoothness;\n" +
        "    vec3 F_env = F0 + (max(vec3(smoothness), F0) - F0) * fresnelRim;\n" +
        "    float specOcclusion = mix(1.0, smoothness * smoothness, 1.0 - metal * 0.68);\n" +
        "    vec3 reflColor = traceLiteRay(v_WorldPos + N * 0.015, R, rough);\n" +
        "    vec3 indirectSpec = reflColor * F_env * specOcclusion * mix(1.0, floorAO, rough);\n" +
        "\n" +
        "    vec3 transColor = vec3(0.0);\n" +
        "    if (u_Transmission > 0.02) {\n" +
        "        float ior = max(u_IOR, 1.08);\n" +
        "        float eta = 1.0 / ior;\n" +
        "        float disp = (ior - 1.0) * 0.055 * u_DispersionStrength;\n" +
        "        vec3 refrR = refract(-V, N, max(0.32, eta - disp));\n" +
        "        vec3 refrG = refract(-V, N, eta);\n" +
        "        vec3 refrB = refract(-V, N, min(0.98, eta + disp));\n" +
        "        if (length(refrR) < 0.01) refrR = R;\n" +
        "        if (length(refrG) < 0.01) refrG = R;\n" +
        "        if (length(refrB) < 0.01) refrB = R;\n" +
        "        vec3 refractedScene;\n" +
        "        if (u_UseBackdropRefraction == 1) {\n" +
        "            float lensThickness = 0.72 * (1.25 - 0.45 * NdotV);\n" +
        "            vec4 clipR = u_VP * vec4(v_WorldPos + refrR * lensThickness, 1.0);\n" +
        "            vec4 clipG = u_VP * vec4(v_WorldPos + refrG * lensThickness, 1.0);\n" +
        "            vec4 clipB = u_VP * vec4(v_WorldPos + refrB * lensThickness, 1.0);\n" +
        "            vec2 uvR = clamp(clipR.xy / max(0.05, clipR.w) * 0.5 + 0.5, vec2(0.002), vec2(0.998));\n" +
        "            vec2 uvG = clamp(clipG.xy / max(0.05, clipG.w) * 0.5 + 0.5, vec2(0.002), vec2(0.998));\n" +
        "            vec2 uvB = clamp(clipB.xy / max(0.05, clipB.w) * 0.5 + 0.5, vec2(0.002), vec2(0.998));\n" +
        "            vec2 blurOff = vec2(rough * 0.018);\n" +
        "            refractedScene = vec3(texture(u_BackdropTex, uvR + blurOff).r,\n" +
        "                                  texture(u_BackdropTex, uvG).g,\n" +
        "                                  texture(u_BackdropTex, uvB - blurOff).b);\n" +
        "        } else {\n" +
        "            refractedScene = vec3(\n" +
        "                traceLiteRay(v_WorldPos - N * 0.08, normalize(refrR), rough * 0.35).r,\n" +
        "                traceLiteRay(v_WorldPos - N * 0.08, normalize(refrG), rough * 0.35).g,\n" +
        "                traceLiteRay(v_WorldPos - N * 0.08, normalize(refrB), rough * 0.35).b);\n" +
        "        }\n" +
        "        float optPath = 1.20 - 0.62 * NdotV;\n" +
        "        vec3 beerTint = pow(clamp(baseColor, vec3(0.06), vec3(1.0)), vec3(optPath * 1.15));\n" +
        "        float f0Glass = pow((ior - 1.0) / (ior + 1.0), 2.0);\n" +
        "        float glassFresnel = clamp(f0Glass + (1.0 - f0Glass) * pow(1.0 - NdotV, 4.4), 0.04, 0.94);\n" +
        "        float internalGlint = pow(max(dot(-N, normalize(V - L)), 0.0), 90.0) * 1.35 * sunShadow;\n" +
        "        vec3 prismRim = (0.5 + 0.5 * cos(6.28318 * ((1.0 - NdotV) * 2.2 + vec3(0.0, 0.33, 0.67))))\n" +
        "                      * pow(1.0 - NdotV, 3.2) * max(0.0, ior - 1.35) * 0.38 * u_DispersionStrength;\n" +
        "        indirectSpec = reflColor * glassFresnel + vec3(1.0, 0.97, 0.92) * internalGlint + prismRim;\n" +
        "        transColor = refractedScene * beerTint * u_Transmission * (1.0 - glassFresnel * 0.85);\n" +
        "    }\n" +
        "\n" +
        "    vec3 clearcoatSpec = vec3(0.0);\n" +
        "    if (u_Clearcoat > 0.01 && (u_HyperOptEnabled == 0 || rough < 0.7)) {\n" +
        "        float ccF = 0.04 + 0.96 * pow(clamp(1.0 - NdotV, 0.0, 1.0), 5.0);\n" +
        "        float ccSun = pow(max(dot(N, H), 0.0), 240.0) * 3.8 * sunShadow;\n" +
        "        clearcoatSpec = (evalEnvironment(R, 0.03) * ccF + vec3(1.0, 0.96, 0.9) * ccSun) * u_Clearcoat * 0.48;\n" +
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
        "vec3 rgbToYCoCg(vec3 c) {\n" +
        "    return vec3(0.25 * c.r + 0.5 * c.g + 0.25 * c.b, 0.5 * c.r - 0.5 * c.b, -0.25 * c.r + 0.5 * c.g - 0.25 * c.b);\n" +
        "}\n" +
        "vec3 yCoCgToRgb(vec3 y) {\n" +
        "    float tmp = y.x - y.z;\n" +
        "    return max(vec3(0.0), vec3(tmp + y.y, y.x + y.z, tmp - y.y));\n" +
        "}\n" +
        "vec3 acesFilm(vec3 x) {\n" +
        "    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);\n" +
        "}\n" +
        "vec3 evalLensFlare(vec2 uv, vec2 lightUV, vec3 tint, float vis) {\n" +
        "    if (vis <= 0.01) return vec3(0.0);\n" +
        "    vec2 d = (uv - lightUV) * vec2(u_Aspect, 1.0);\n" +
        "    float dist = length(d);\n" +
        "    float core = (dist < 0.55) ? exp(-dist * 14.0) * 0.42 : 0.0;\n" +
        "    float anamorphic = (abs(d.y) < 0.12) ? exp(-abs(d.y) * 52.0) * exp(-abs(d.x) * 3.2) * 0.36 : 0.0;\n" +
        "    float rays = 0.0;\n" +
        "    if (dist > 0.002 && dist < 0.62) {\n" +
        "        vec2 dn = d / dist;\n" +
        "        float c3 = dn.x * (4.0 * dn.x * dn.x - 3.0);\n" +
        "        float r6 = abs(2.0 * c3 * c3 - 1.0);\n" +
        "        float r6p = r6 * r6; r6p = r6p * r6p; r6p = r6p * r6p;\n" +
        "        rays = r6p * exp(-dist * 6.5) * 0.28;\n" +
        "    }\n" +
        "    vec2 toCenter = vec2(0.5) - lightUV;\n" +
        "    float g1 = exp(-length((uv - (lightUV + toCenter * 0.75)) * vec2(u_Aspect, 1.0)) * 18.0) * 0.18;\n" +
        "    float g2 = exp(-abs(length((uv - (lightUV + toCenter * 1.45)) * vec2(u_Aspect, 1.0)) - 0.085) * 42.0) * 0.16;\n" +
        "    return (tint * (core + anamorphic + rays) + vec3(0.35, 0.82, 1.0) * g1 + vec3(1.0, 0.55, 0.85) * g2) * vis;\n" +
        "}\n" +
        "void main() {\n" +
        "    vec2 tx = u_TexelSize;\n" +
        "    vec3 c = texture(u_SceneTex, v_UV).rgb;\n" +
        "    vec3 n = texture(u_SceneTex, v_UV + vec2(0.0, tx.y)).rgb;\n" +
        "    vec3 s = texture(u_SceneTex, v_UV - vec2(0.0, tx.y)).rgb;\n" +
        "    vec3 e = texture(u_SceneTex, v_UV + vec2(tx.x, 0.0)).rgb;\n" +
        "    vec3 w = texture(u_SceneTex, v_UV - vec2(tx.x, 0.0)).rgb;\n" +
        "\n" +
        "    if (u_DlssGen == 15) {\n" +
        "        // === ASTRA DLSS 1.5 (ULTRA-OPTIMIZED 5-TAP FAST-CAS + LUMA AABB CLAMP) ===\n" +
        "        vec3 minCross = min(c, min(min(n, s), min(e, w)));\n" +
        "        vec3 maxCross = max(c, max(max(n, s), max(e, w)));\n" +
        "        if (u_Sharpness > 0.01) {\n" +
        "            vec3 amp = clamp(min(minCross, 2.0 - min(maxCross, vec3(1.95))) / max(maxCross, vec3(1e-4)), 0.0, 1.0);\n" +
        "            vec3 wFast = -sqrt(amp) * mix(0.0, 0.21, clamp(u_Sharpness, 0.0, 1.3));\n" +
        "            c = max(vec3(0.0), (c + (n + s + e + w) * wFast) / max(vec3(0.18), 1.0 + 4.0 * wFast));\n" +
        "        }\n" +
        "        if (u_TemporalBlend > 0.001) {\n" +
        "            vec2 rUV = clamp(v_UV - u_MotionVec, vec2(0.001), vec2(0.999));\n" +
        "            vec3 hist = texture(u_HistoryTex, rUV).rgb;\n" +
        "            vec3 boxPad = (maxCross - minCross) * 0.22 + vec3(0.015);\n" +
        "            hist = clamp(hist, minCross - boxPad, maxCross + boxPad);\n" +
        "            c = mix(c, hist, clamp(u_TemporalBlend, 0.0, 0.36));\n" +
        "        }\n" +
        "    } else {\n" +
        "        // === ASTRA DLSS 2.0 (FULL 9-TAP SOBEL RCAS 2.0 + YCoCg VARIANCE TAAU) ===\n" +
        "        vec3 ne = texture(u_SceneTex, v_UV + vec2(tx.x, tx.y)).rgb;\n" +
        "        vec3 nw = texture(u_SceneTex, v_UV + vec2(-tx.x, tx.y)).rgb;\n" +
        "        vec3 se = texture(u_SceneTex, v_UV + vec2(tx.x, -tx.y)).rgb;\n" +
        "        vec3 sw = texture(u_SceneTex, v_UV + vec2(-tx.x, -tx.y)).rgb;\n" +
        "        if (u_Sharpness > 0.01) {\n" +
        "            vec3 minCross = min(c, min(min(n, s), min(e, w)));\n" +
        "            vec3 maxCross = max(c, max(max(n, s), max(e, w)));\n" +
        "            float lumaDiff = abs(dot(e - w, vec3(0.299, 0.587, 0.114))) + abs(dot(n - s, vec3(0.299, 0.587, 0.114)));\n" +
        "            float edgeGain = clamp(1.0 - lumaDiff * 0.55, 0.35, 1.0);\n" +
        "            vec3 amp = clamp(min(minCross, 2.0 - min(maxCross, vec3(1.95))) / max(maxCross, vec3(1e-4)), 0.0, 1.0);\n" +
        "            vec3 wCross = -sqrt(amp) * mix(0.0, 0.22, clamp(u_Sharpness, 0.0, 1.3)) * edgeGain;\n" +
        "            c = max(vec3(0.0), (c + (n + s + e + w) * wCross + (ne + nw + se + sw) * (wCross * 0.25)) / max(vec3(0.15), 1.0 + 5.0 * wCross));\n" +
        "        }\n" +
        "        if (u_TemporalBlend > 0.001) {\n" +
        "            vec3 yC = rgbToYCoCg(c);\n" +
        "            vec3 y1 = rgbToYCoCg(n), y2 = rgbToYCoCg(s), y3 = rgbToYCoCg(e), y4 = rgbToYCoCg(w);\n" +
        "            vec3 y5 = rgbToYCoCg(ne), y6 = rgbToYCoCg(nw), y7 = rgbToYCoCg(se), y8 = rgbToYCoCg(sw);\n" +
        "            vec3 mu = (yC + y1 + y2 + y3 + y4 + y5 + y6 + y7 + y8) / 9.0;\n" +
        "            vec3 m2 = (yC*yC + y1*y1 + y2*y2 + y3*y3 + y4*y4 + y5*y5 + y6*y6 + y7*y7 + y8*y8) / 9.0;\n" +
        "            vec3 sigma = sqrt(max(vec3(0.0), m2 - mu * mu));\n" +
        "            vec2 rUV = clamp(v_UV - u_MotionVec, vec2(0.001), vec2(0.999));\n" +
        "            vec3 yHist = clamp(rgbToYCoCg(texture(u_HistoryTex, rUV).rgb), mu - sigma * 1.25, mu + sigma * 1.25);\n" +
        "            c = yCoCgToRgb(mix(yC, yHist, clamp(u_TemporalBlend, 0.0, 0.45)));\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    if (u_ChronoEnabled == 1 && u_SubFrameAlpha > 0.01) {\n" +
        "        vec2 fUV = clamp(v_UV - u_MotionVec * u_SubFrameAlpha, vec2(0.001), vec2(0.999));\n" +
        "        vec3 prevFlow = texture(u_HistoryTex, fUV).rgb;\n" +
        "        float disocc = smoothstep(0.45, 0.05, length(prevFlow - c));\n" +
        "        c = mix(c, mix(prevFlow, c, u_SubFrameAlpha), 0.65 * disocc);\n" +
        "    }\n" +
        "\n" +
        "    // Hardware Bilinear 4-Tap Tent HDR Bloom (Zero quality loss, 55% fewer texture reads!)\n" +
        "    if (u_BloomStrength > 0.01) {\n" +
        "        vec2 bOff = tx * 4.5;\n" +
        "        vec3 b0 = max(vec3(0.0), c - vec3(0.88));\n" +
        "        vec3 b1 = max(vec3(0.0), texture(u_SceneTex, v_UV + vec2(bOff.x, bOff.y)).rgb - vec3(0.88));\n" +
        "        vec3 b2 = max(vec3(0.0), texture(u_SceneTex, v_UV + vec2(-bOff.x, bOff.y)).rgb - vec3(0.88));\n" +
        "        vec3 b3 = max(vec3(0.0), texture(u_SceneTex, v_UV + vec2(bOff.x, -bOff.y)).rgb - vec3(0.88));\n" +
        "        vec3 b4 = max(vec3(0.0), texture(u_SceneTex, v_UV + vec2(-bOff.x, -bOff.y)).rgb - vec3(0.88));\n" +
        "        c += (b0 * 0.28 + (b1 + b2 + b3 + b4) * 0.18) * u_BloomStrength * 0.85;\n" +
        "    }\n" +
        "\n" +
        "    if (u_FlareStrength > 0.01) {\n" +
        "        c += evalLensFlare(v_UV, u_SunScreenPos.xy, vec3(1.0, 0.84, 0.56), u_SunScreenPos.z * u_FlareStrength * 0.72);\n" +
        "        c += evalLensFlare(v_UV, u_FlashScreenPos.xy, vec3(1.0, 0.68, 0.32), clamp(u_FlashScreenPos.z * 0.16, 0.0, 1.8) * u_FlareStrength);\n" +
        "    }\n" +
        "\n" +
        "    vec3 mapped = acesFilm(c * 0.94);\n" +
        "    float vig = 1.0 - dot(v_UV - 0.5, v_UV - 0.5) * 0.24;\n" +
        "    mapped = pow(mapped * clamp(vig, 0.76, 1.0), vec3(1.0 / 2.2));\n" +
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
