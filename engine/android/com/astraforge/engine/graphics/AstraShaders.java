package com.astraforge.engine.graphics;

/**
 * GLSL ES 3.00 Shader Suite for AstraForge 3D Engine (v2.1):
 *  - Physically accurate Roughness Energy Conservation (only Mirror is mirror; Matte/Marble/Gold/Carbon look distinct!)
 *  - Procedural 3D Micro-Bump Normal Perturbation for Brushed Gold, Veined Marble, Matte Ceramic & Carbon-Neon
 *  - Large-Scale City Avenue Grid (±34m) & Multi-District Facade Patterns
 *  - Dedicated 3D Gerstner Wave Water Shader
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
        "    gl_Position = vec4(pos, 0.9999, 1.0);\n" +
        "}\n";

    public static final String SKY_FRAG =
        "#version 300 es\n" +
        "precision highp float;\n" +
        "in vec2 v_UV;\n" +
        "out vec4 fragColor;\n" +
        "uniform mat4 u_InvVP;\n" +
        "uniform vec3 u_CamPos;\n" +
        "uniform vec3 u_SunDir;\n" +
        "\n" +
        "vec3 evalSky(vec3 rd) {\n" +
        "    float y = clamp(rd.y, -1.0, 1.0);\n" +
        "    vec3 zenith = vec3(0.05, 0.13, 0.33);\n" +
        "    vec3 horizon = vec3(0.44, 0.64, 0.88);\n" +
        "    vec3 nadir = vec3(0.05, 0.06, 0.09);\n" +
        "    vec3 col;\n" +
        "    if (y >= 0.0) {\n" +
        "        col = mix(horizon, zenith, pow(y, 0.55));\n" +
        "    } else {\n" +
        "        col = mix(horizon * 0.55, nadir, pow(-y, 0.45));\n" +
        "    }\n" +
        "    float sunAmt = max(dot(rd, u_SunDir), 0.0);\n" +
        "    col += vec3(1.0, 0.72, 0.38) * pow(sunAmt, 8.0) * 0.36;\n" +
        "    col += vec3(1.0, 0.94, 0.82) * pow(sunAmt, 380.0) * 3.0;\n" +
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
        "uniform vec3 u_CamPos;\n" +
        "uniform vec3 u_SunDir;\n" +
        "uniform float u_FloorY;\n" +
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
        "uniform sampler2D u_AlbedoMap;\n" +
        "uniform int u_UseAlbedoMap;\n" +
        "uniform float u_TexDetailScale;\n" +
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
        "\n" +
        "float noise3(vec3 x) {\n" +
        "    vec3 i = floor(x);\n" +
        "    vec3 f = fract(x);\n" +
        "    f = f * f * (3.0 - 2.0 * f);\n" +
        "    return mix(\n" +
        "        mix(mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), f.x),\n" +
        "            mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),\n" +
        "        mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),\n" +
        "            mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y), f.z);\n" +
        "}\n" +
        "\n" +
        "// Prefiltered Environment Lookup: sharp ONLY when rough ~ 0, deeply blurred when rough > 0.3\n" +
        "vec3 evalEnvironment(vec3 rd, float rough) {\n" +
        "    float y = clamp(rd.y, -1.0, 1.0);\n" +
        "    vec3 zenith = vec3(0.055, 0.135, 0.34);\n" +
        "    vec3 horizon = vec3(0.42, 0.60, 0.82);\n" +
        "    vec3 ground = vec3(0.08, 0.09, 0.12);\n" +
        "    vec3 sharpEnv = (y >= 0.0) ? mix(horizon, zenith, pow(y, 0.55)) : mix(horizon * 0.45, ground, pow(-y, 0.5));\n" +
        "    vec3 blurryEnv = mix(ground, mix(horizon * 0.72, zenith, 0.45), y * 0.5 + 0.5);\n" +
        "    vec3 env = mix(sharpEnv, blurryEnv, smoothstep(0.05, 0.55, rough));\n" +
        "\n" +
        "    float gloss = pow(clamp(1.0 - rough, 0.0, 1.0), 3.0);\n" +
        "    float specPower = mix(6.0, 340.0, gloss);\n" +
        "    float sunAmt = max(dot(rd, u_SunDir), 0.0);\n" +
        "    env += vec3(1.0, 0.86, 0.68) * pow(sunAmt, specPower) * (0.08 + 2.5 * gloss);\n" +
        "\n" +
        "    float strip1 = smoothstep(0.84, 0.96, dot(rd, normalize(vec3(-0.6, 0.72, 0.35))));\n" +
        "    env += vec3(0.85, 0.92, 1.0) * strip1 * 0.45 * gloss;\n" +
        "    return env;\n" +
        "}\n" +
        "\n" +
        "float floorChecker(vec2 xz) {\n" +
        "    vec2 g = floor(xz * 1.25);\n" +
        "    return mod(g.x + g.y, 2.0);\n" +
        "}\n" +
        "\n" +
        "float waterCaustic(vec2 xz, float t) {\n" +
        "    float c1 = sin(xz.x * 5.2 + t * 2.4) * cos(xz.y * 4.8 - t * 1.9);\n" +
        "    float c2 = sin((xz.x + xz.y) * 4.1 - t * 2.1);\n" +
        "    return pow(clamp(0.5 + 0.5 * (c1 * 0.6 + c2 * 0.4), 0.0, 1.0), 3.0);\n" +
        "}\n" +
        "\n" +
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
        "            float d2 = dot(closest, closest);\n" +
        "            float rad = u_ProxyPosRad[i].w;\n" +
        "            float penumbra = smoothstep(rad * 0.62, rad * 1.42, sqrt(d2));\n" +
        "            shadow = min(shadow, mix(0.20, 1.0, penumbra));\n" +
        "        }\n" +
        "    }\n" +
        "    return shadow;\n" +
        "}\n" +
        "\n" +
        "// LiteRay™: Sharp ray hits ONLY for low-roughness polished surfaces!\n" +
        "vec3 traceLiteRay(vec3 ro, vec3 rd, float rough) {\n" +
        "    vec3 envCol = evalEnvironment(rd, rough);\n" +
        "    if (u_LiteRayEnabled == 0 || rough > 0.42) return envCol;\n" +
        "    float raySharpness = 1.0 - smoothstep(0.03, 0.38, rough);\n" +
        "\n" +
        "    float nearestT = 1e8;\n" +
        "    vec3 hitColor = envCol;\n" +
        "    bool hitAny = false;\n" +
        "\n" +
        "    if (rd.y < -0.001) {\n" +
        "        float tf = (u_FloorY - ro.y) / rd.y;\n" +
        "        if (tf > 0.005 && tf < 35.0) {\n" +
        "            vec3 hp = ro + rd * tf;\n" +
        "            float radial = length(hp.xz);\n" +
        "            if (radial < 34.0) {\n" +
        "                nearestT = tf;\n" +
        "                hitAny = true;\n" +
        "                float chk = floorChecker(hp.xz);\n" +
        "                vec3 fBase = mix(vec3(0.11, 0.13, 0.17), vec3(0.24, 0.27, 0.33), chk);\n" +
        "                float ndl = max(u_SunDir.y, 0.0);\n" +
        "                hitColor = fBase * (0.25 + 0.80 * ndl);\n" +
        "                hitColor = mix(hitColor, envCol, smoothstep(18.0, 34.0, radial));\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    for (int i = 0; i < 12; i++) {\n" +
        "        if (i >= u_ProxyCount) break;\n" +
        "        if (int(u_ProxyColorMeta[i].w + 0.5) == u_CurrentEntityId) continue;\n" +
        "        vec3 center = u_ProxyPosRad[i].xyz;\n" +
        "        float radius = u_ProxyPosRad[i].w;\n" +
        "        vec3 oc = ro - center;\n" +
        "        float b = dot(oc, rd);\n" +
        "        float c = dot(oc, oc) - radius * radius;\n" +
        "        float h = b * b - c;\n" +
        "        if (h > 0.0) {\n" +
        "            float t = -b - sqrt(h);\n" +
        "            if (t > 0.005 && t < nearestT) {\n" +
        "                nearestT = t;\n" +
        "                hitAny = true;\n" +
        "                vec3 hp = ro + rd * t;\n" +
        "                vec3 hn = normalize(hp - center);\n" +
        "                vec3 pAlb = u_ProxyColorMeta[i].rgb;\n" +
        "                float diff = max(dot(hn, u_SunDir), 0.0);\n" +
        "                hitColor = pAlb * (0.25 + 0.85 * diff);\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    if (!hitAny) return envCol;\n" +
        "    return mix(envCol, hitColor, raySharpness);\n" +
        "}\n" +
        "\n" +
        "void main() {\n" +
        "    vec3 N = normalize(v_WorldNormal);\n" +
        "    vec3 V = normalize(u_CamPos - v_WorldPos);\n" +
        "    vec3 L = u_SunDir;\n" +
        "\n" +
        "    vec3 baseColor = u_Albedo;\n" +
        "    float rough = clamp(u_Roughness, 0.015, 1.0);\n" +
        "    float metal = clamp(u_Metallic, 0.0, 1.0);\n" +
        "    vec3 extraEmissive = vec3(0.0);\n" +
        "\n" +
        "    if (u_UseAlbedoMap == 1 && u_CurrentEntityId > 0) {\n" +
        "        vec2 tuv = v_UV * max(1.0, u_TexDetailScale * 0.5);\n" +
        "        vec3 texS = pow(texture(u_AlbedoMap, tuv).rgb, vec3(2.2));\n" +
        "        float lC = dot(texS, vec3(0.299, 0.587, 0.114));\n" +
        "        float lX = dot(pow(texture(u_AlbedoMap, tuv + vec2(0.002, 0.0)).rgb, vec3(2.2)), vec3(0.299, 0.587, 0.114));\n" +
        "        float lY = dot(pow(texture(u_AlbedoMap, tuv + vec2(0.0, 0.002)).rgb, vec3(2.2)), vec3(0.299, 0.587, 0.114));\n" +
        "        N = normalize(N + vec3((lC - lX) * 1.4, (lC - lY) * 1.4, 0.0));\n" +
        "        baseColor = mix(baseColor, texS * (0.45 + 0.75 * baseColor), 0.85);\n" +
        "        rough = clamp(rough * (0.82 + 0.36 * (1.0 - lC)), 0.03, 0.96);\n" +
        "    }\n" +
        "\n" +
        "    // Surface & Architectural Procedural Materials\n" +
        "    if (u_PatternType == 1) {\n" +
        "        // Studio Checker Floor\n" +
        "        float chk = floorChecker(v_WorldPos.xz);\n" +
        "        baseColor = mix(vec3(0.10, 0.12, 0.16), u_Albedo, chk);\n" +
        "        float gridLine = smoothstep(0.04, 0.0, abs(fract(v_WorldPos.x * 1.25) - 0.5))\n" +
        "                       + smoothstep(0.04, 0.0, abs(fract(v_WorldPos.z * 1.25) - 0.5));\n" +
        "        baseColor += vec3(0.04, 0.12, 0.20) * clamp(gridLine, 0.0, 1.0) * 0.35;\n" +
        "        rough = 0.52;\n" +
        "    } else if (u_PatternType == 2) {\n" +
        "        // Carved Natural Marble: bold dark charcoal & warm gold mineral veins + stone bump!\n" +
        "        float n1 = noise3(v_LocalPos * 3.8);\n" +
        "        float n2 = noise3(v_LocalPos * 8.5);\n" +
        "        float wave = sin((v_LocalPos.x * 5.5 + v_LocalPos.y * 4.2 + v_LocalPos.z * 3.1) + n1 * 5.2 + n2 * 2.4);\n" +
        "        float darkVein = smoothstep(0.72, 0.97, abs(wave));\n" +
        "        float goldVein = smoothstep(0.90, 0.995, abs(sin(v_LocalPos.y * 9.0 + n1 * 6.5)));\n" +
        "        baseColor = mix(u_Albedo, vec3(0.13, 0.15, 0.19), darkVein * 0.85);\n" +
        "        baseColor = mix(baseColor, vec3(0.74, 0.56, 0.26), goldVein * 0.70);\n" +
        "        vec3 stoneBump = vec3(n2 - 0.5, n1 - 0.5, (n1 + n2) * 0.5 - 0.5) * 0.16;\n" +
        "        N = normalize(N + stoneBump);\n" +
        "        rough = clamp(0.48 + darkVein * 0.24, 0.38, 0.85);\n" +
        "        metal = 0.0;\n" +
        "    } else if (u_PatternType == 3) {\n" +
        "        // Brushed Anisotropic Gold: micro-grooves perturb normal so reflection stretches into satin bands!\n" +
        "        float groove1 = sin(v_LocalPos.y * 165.0 + v_LocalPos.x * 35.0);\n" +
        "        float groove2 = cos(v_LocalPos.z * 155.0 - v_LocalPos.y * 40.0);\n" +
        "        N = normalize(N + vec3(groove1 * 0.11, groove2 * 0.06, -groove1 * 0.11));\n" +
        "        baseColor = mix(u_Albedo * 0.86, u_Albedo * 1.08, groove1 * 0.5 + 0.5);\n" +
        "        rough = clamp(rough + groove1 * 0.07, 0.24, 0.55);\n" +
        "    } else if (u_PatternType == 4) {\n" +
        "        // Sci-Fi Scanline Hologram: rainbow interference + moving horizontal laser scanlines + grid!\n" +
        "        float ndv = clamp(dot(N, V), 0.0, 1.0);\n" +
        "        vec3 rainbow = 0.55 + 0.45 * cos(6.28318 * (ndv * 1.6 + v_LocalPos.y * 0.8 + vec3(0.0, 0.33, 0.67)) - u_Time * 1.4);\n" +
        "        float scan = smoothstep(0.35, 0.95, sin(v_WorldPos.y * 48.0 - u_Time * 9.0) * 0.5 + 0.5);\n" +
        "        float holoGrid = step(0.88, fract(v_UV.x * 20.0)) + step(0.88, fract(v_UV.y * 20.0));\n" +
        "        baseColor = mix(u_Albedo * 0.35, rainbow, 0.72);\n" +
        "        extraEmissive = rainbow * (0.28 + scan * 0.42 + clamp(holoGrid, 0.0, 1.0) * 0.55)\n" +
        "                      + vec3(0.18, 0.88, 1.0) * pow(1.0 - ndv, 2.6) * 1.15;\n" +
        "        rough = 0.48;\n" +
        "        metal = 0.18;\n" +
        "    } else if (u_PatternType == 5) {\n" +
        "        // Matte Carbon Fiber + Glowing Cyber-Neon Circuits!\n" +
        "        vec2 cell = fract(v_UV * 22.0);\n" +
        "        float weave = (step(0.5, cell.x) == step(0.5, cell.y)) ? 1.0 : 0.55;\n" +
        "        baseColor = vec3(0.045, 0.055, 0.075) * (0.75 + 0.5 * weave);\n" +
        "        N = normalize(N + vec3((cell.x - 0.5) * 0.14, (cell.y - 0.5) * 0.14, 0.0));\n" +
        "        vec2 neonGrid = abs(fract(v_UV * 5.0) - 0.5);\n" +
        "        float circuit = 1.0 - smoothstep(0.015, 0.055, min(neonGrid.x, neonGrid.y));\n" +
        "        float pulse = 0.75 + 0.25 * sin(u_Time * 4.2 + v_LocalPos.y * 6.0);\n" +
        "        vec3 neonHue = mix(vec3(0.05, 0.96, 0.88), vec3(1.0, 0.18, 0.76), clamp(v_LocalPos.y + 0.5, 0.0, 1.0));\n" +
        "        extraEmissive = neonHue * circuit * 2.2 * pulse;\n" +
        "        rough = 0.78;\n" +
        "        metal = 0.10;\n" +
        "    } else if (u_PatternType == 6) {\n" +
        "        // Expanded Village Grass Meadow + Cobblestone Roads\n" +
        "        float road1 = min(abs(v_WorldPos.x), abs(v_WorldPos.z));\n" +
        "        float ringRoad = abs(length(v_WorldPos.xz) - 11.5);\n" +
        "        float plaza = length(v_WorldPos.xz);\n" +
        "        float isStone = 1.0 - smoothstep(0.95, 1.25, min(road1, ringRoad));\n" +
        "        isStone = max(isStone, 1.0 - smoothstep(2.2, 2.6, plaza));\n" +
        "        float grassVar = noise3(vec3(v_WorldPos.x * 1.6, 0.0, v_WorldPos.z * 1.6));\n" +
        "        vec3 grassCol = mix(vec3(0.14, 0.39, 0.16), vec3(0.28, 0.56, 0.22), grassVar);\n" +
        "        float cobble = floorChecker(v_WorldPos.xz * 2.4) * 0.08;\n" +
        "        vec3 stoneCol = vec3(0.55 + cobble, 0.52 + cobble, 0.47 + cobble);\n" +
        "        baseColor = mix(grassCol, stoneCol, isStone);\n" +
        "        rough = mix(0.84, 0.62, isStone);\n" +
        "        metal = 0.0;\n" +
        "    } else if (u_PatternType == 7) {\n" +
        "        // Large Metropolis Multi-Block Road Grid (Central Avenues + Outer Ring Boulevards at ±10.5m & ±19.5m!)\n" +
        "        float ax = abs(v_WorldPos.x);\n" +
        "        float az = abs(v_WorldPos.z);\n" +
        "        float distRoadX = min(ax, min(abs(ax - 10.5), abs(ax - 19.5)));\n" +
        "        float distRoadZ = min(az, min(abs(az - 10.5), abs(az - 19.5)));\n" +
        "        float inRoadX = 1.0 - smoothstep(1.60, 1.70, distRoadX);\n" +
        "        float inRoadZ = 1.0 - smoothstep(1.60, 1.70, distRoadZ);\n" +
        "        float isRoad = max(inRoadX, inRoadZ);\n" +
        "        vec3 asphalt = vec3(0.10, 0.11, 0.14);\n" +
        "        vec3 sidewalk = vec3(0.34, 0.36, 0.40);\n" +
        "        baseColor = mix(sidewalk, asphalt, isRoad);\n" +
        "        float dashZ = step(0.45, fract(v_WorldPos.z * 0.85)) * (1.0 - smoothstep(0.05, 0.09, distRoadX)) * (1.0 - inRoadZ);\n" +
        "        float dashX = step(0.45, fract(v_WorldPos.x * 0.85)) * (1.0 - smoothstep(0.05, 0.09, distRoadZ)) * (1.0 - inRoadX);\n" +
        "        baseColor = mix(baseColor, vec3(0.96, 0.80, 0.22), clamp(dashZ + dashX, 0.0, 1.0));\n" +
        "        rough = mix(0.72, 0.46, isRoad);\n" +
        "    } else if (u_PatternType == 8 || u_PatternType == 9) {\n" +
        "        // Skyscraper Facades\n" +
        "        bool isWall = abs(N.y) < 0.45;\n" +
        "        if (isWall) {\n" +
        "            float horizCoord = abs(N.x) > 0.5 ? v_WorldPos.z : v_WorldPos.x;\n" +
        "            vec2 wCell = fract(vec2(horizCoord * 1.9, (v_WorldPos.y - u_FloorY) * 1.8));\n" +
        "            float winMask = step(0.20, wCell.x) * step(wCell.x, 0.80) * step(0.22, wCell.y) * step(wCell.y, 0.82);\n" +
        "            float roomHash = hash31(floor(vec3(horizCoord * 1.9, (v_WorldPos.y - u_FloorY) * 1.8, 1.0)));\n" +
        "            if (winMask > 0.5) {\n" +
        "                metal = 0.65;\n" +
        "                rough = 0.12;\n" +
        "                if (u_PatternType == 9) {\n" +
        "                    vec3 neonCol = roomHash > 0.55 ? vec3(0.08, 0.92, 1.0) : vec3(1.0, 0.18, 0.72);\n" +
        "                    baseColor = vec3(0.05, 0.09, 0.16);\n" +
        "                    if (roomHash > 0.30) extraEmissive = neonCol * 1.35;\n" +
        "                } else {\n" +
        "                    baseColor = vec3(0.14, 0.24, 0.36);\n" +
        "                    if (roomHash > 0.48) extraEmissive = vec3(1.0, 0.84, 0.52) * 0.70;\n" +
        "                }\n" +
        "            } else {\n" +
        "                metal = 0.05;\n" +
        "                rough = 0.68;\n" +
        "            }\n" +
        "        }\n" +
        "    } else if (u_PatternType == 10) {\n" +
        "        // Tactile Matte Clay / Ceramic: micro-porous normal grain, zero gloss!\n" +
        "        float grain = noise3(v_LocalPos * 38.0);\n" +
        "        N = normalize(N + vec3(grain - 0.5, (1.0 - grain) - 0.5, grain * 0.5 - 0.25) * 0.14);\n" +
        "        baseColor = u_Albedo * (0.92 + 0.14 * grain);\n" +
        "        rough = max(rough, 0.76);\n" +
        "        metal = 0.0;\n" +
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
        "    float a2 = max(a * a, 0.0002);\n" +
        "    float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;\n" +
        "    float D = a2 / (PI * denom * denom);\n" +
        "\n" +
        "    float k = (rough + 1.0);\n" +
        "    k = (k * k) / 8.0;\n" +
        "    float Gv = NdotV / (NdotV * (1.0 - k) + k);\n" +
        "    float Gl = NdotL / (NdotL * (1.0 - k) + k);\n" +
        "    float G = Gv * Gl;\n" +
        "\n" +
        "    vec3 F = F0 + (1.0 - F0) * pow(clamp(1.0 - VdotH, 0.0, 1.0), 5.0);\n" +
        "    vec3 specBRDF = (D * G * F) / max(4.0 * NdotV * NdotL, 0.001);\n" +
        "    vec3 kD = (vec3(1.0) - F) * (1.0 - metal) * (1.0 - u_Transmission);\n" +
        "\n" +
        "    // Oren-Nayar style soft wrap for rough matte surfaces\n" +
        "    float wrapDiff = mix(NdotL, clamp((dot(N, L) + 0.22) / 1.22, 0.0, 1.0), rough * (1.0 - metal));\n" +
        "    float sunShadow = computeSoftShadow(v_WorldPos, L);\n" +
        "    vec3 sunRadiance = vec3(2.55, 2.42, 2.25) * sunShadow;\n" +
        "    vec3 directLight = (kD * baseColor / PI) * sunRadiance * wrapDiff + specBRDF * sunRadiance * NdotL;\n" +
        "\n" +
        "    float floorAO = 1.0;\n" +
        "    if (u_CurrentEntityId != -100) {\n" +
        "        floorAO = clamp(0.45 + 0.55 * ((v_WorldPos.y - u_FloorY) / 0.85), 0.35, 1.0);\n" +
        "    } else {\n" +
        "        for (int i = 0; i < 12; i++) {\n" +
        "            if (i >= u_ProxyCount) break;\n" +
        "            vec3 d = u_ProxyPosRad[i].xyz - v_WorldPos;\n" +
        "            float r = u_ProxyPosRad[i].w;\n" +
        "            float distXZ = length(d.xz);\n" +
        "            float hFactor = clamp(1.0 - d.y / 2.6, 0.0, 1.0);\n" +
        "            float aoHit = (1.0 - smoothstep(r * 0.35, r * 1.65, distXZ)) * hFactor;\n" +
        "            floorAO *= (1.0 - aoHit * 0.58);\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    vec3 indirectDiffuse = vec3(0.11, 0.13, 0.17) * kD * baseColor;\n" +
        "    if (u_NanoGIEnabled == 1) {\n" +
        "        vec3 skyAmb = mix(vec3(0.16, 0.18, 0.22), vec3(0.38, 0.52, 0.76), N.y * 0.5 + 0.5);\n" +
        "        vec3 bounceCol = vec3(0.0);\n" +
        "        for (int i = 0; i < 8; i++) {\n" +
        "            if (i >= u_ProxyCount) break;\n" +
        "            if (int(u_ProxyColorMeta[i].w + 0.5) == u_CurrentEntityId) continue;\n" +
        "            vec3 toP = u_ProxyPosRad[i].xyz - v_WorldPos;\n" +
        "            float d2 = max(dot(toP, toP), 0.25);\n" +
        "            float facing = max(dot(N, normalize(toP)), 0.0);\n" +
        "            bounceCol += u_ProxyColorMeta[i].rgb * (facing * u_ProxyPosRad[i].w * 0.22 / d2);\n" +
        "        }\n" +
        "        indirectDiffuse = (skyAmb + bounceCol) * kD * baseColor * floorAO;\n" +
        "    }\n" +
        "\n" +
        "    // Energy-Conserving Roughness Specular Reflection (prevents matte objects from looking like mirrors!)\n" +
        "    vec3 R = reflect(-V, N);\n" +
        "    float smoothness = clamp(1.0 - rough, 0.0, 1.0);\n" +
        "    float fresnelRim = pow(clamp(1.0 - NdotV, 0.0, 1.0), 5.0) * smoothness * smoothness;\n" +
        "    vec3 F_env = F0 + (max(vec3(smoothness), F0) - F0) * fresnelRim;\n" +
        "    float specOcclusion = mix(1.0, smoothness * smoothness, 1.0 - metal * 0.65);\n" +
        "    vec3 reflColor = traceLiteRay(v_WorldPos + N * 0.015, R, rough);\n" +
        "    vec3 indirectSpec = reflColor * F_env * specOcclusion * mix(1.0, floorAO, rough);\n" +
        "\n" +
        "    // True Refractive Crystal Glass (strong lens bending + cyan volume absorption)\n" +
        "    vec3 transColor = vec3(0.0);\n" +
        "    if (u_Transmission > 0.01) {\n" +
        "        float eta = 1.0 / max(u_IOR, 1.05);\n" +
        "        vec3 refrR = refract(-V, N, eta * 0.96);\n" +
        "        vec3 refrG = refract(-V, N, eta);\n" +
        "        vec3 refrB = refract(-V, N, eta * 1.04);\n" +
        "        vec3 cR = traceLiteRay(v_WorldPos - N * 0.08, normalize(refrR), rough * 0.4);\n" +
        "        vec3 cG = traceLiteRay(v_WorldPos - N * 0.08, normalize(refrG), rough * 0.4);\n" +
        "        vec3 cB = traceLiteRay(v_WorldPos - N * 0.08, normalize(refrB), rough * 0.4);\n" +
        "        float thickness = 1.35 - 0.65 * NdotV;\n" +
        "        vec3 beerTint = pow(clamp(baseColor, vec3(0.05), vec3(1.0)), vec3(thickness * 1.4));\n" +
        "        vec3 refracted = vec3(cR.r, cG.g, cB.b) * beerTint;\n" +
        "        float glassFresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 4.2);\n" +
        "        indirectSpec = reflColor * glassFresnel;\n" +
        "        transColor = refracted * u_Transmission * (1.0 - glassFresnel);\n" +
        "    }\n" +
        "\n" +
        "    vec3 clearcoatSpec = vec3(0.0);\n" +
        "    if (u_Clearcoat > 0.01 && (u_HyperOptEnabled == 0 || rough < 0.7)) {\n" +
        "        float ccD = 0.025 / (PI * pow(NdotH * NdotH * (0.025 - 1.0) + 1.0, 2.0));\n" +
        "        float ccF = 0.04 + 0.96 * pow(1.0 - VdotH, 5.0);\n" +
        "        clearcoatSpec = vec3(ccD * ccF * 0.22 * u_Clearcoat) * sunRadiance * NdotL;\n" +
        "    }\n" +
        "\n" +
        "    vec3 color = directLight + indirectDiffuse + indirectSpec + transColor + clearcoatSpec + u_Emissive + extraEmissive;\n" +
        "\n" +
        "    if (u_BuoyancyWaterEnabled == 1 && v_WorldPos.y < u_WaterLevelY + 0.04) {\n" +
        "        float subDepth = clamp((u_WaterLevelY - v_WorldPos.y) * 1.35, 0.0, 1.0);\n" +
        "        float caust = waterCaustic(v_WorldPos.xz, u_Time) * (1.0 - subDepth * 0.45);\n" +
        "        color = mix(color, color * vec3(0.32, 0.78, 0.95) + vec3(0.12, 0.46, 0.62) * caust, subDepth * 0.72);\n" +
        "    }\n" +
        "\n" +
        "    // Atmospheric distance perspective haze for distant horizon skyscrapers (> 20m)\n" +
        "    float camDist = length(v_WorldPos - u_CamPos);\n" +
        "    float haze = smoothstep(22.0, 52.0, camDist);\n" +
        "    color = mix(color, vec3(0.32, 0.48, 0.70), haze * 0.48);\n" +
        "\n" +
        "    fragColor = vec4(max(color, vec3(0.0)), 1.0);\n" +
        "}\n";

    public static final String WATER_VERT =
        "#version 300 es\n" +
        "precision highp float;\n" +
        "layout(location = 0) in vec3 a_Position;\n" +
        "layout(location = 2) in vec2 a_TexCoord;\n" +
        "\n" +
        "uniform mat4 u_VP;\n" +
        "uniform float u_WaterLevelY;\n" +
        "uniform float u_Time;\n" +
        "\n" +
        "out vec3 v_WorldPos;\n" +
        "out vec3 v_Normal;\n" +
        "out float v_WaveCrest;\n" +
        "\n" +
        "void main() {\n" +
        "    vec3 p = a_Position;\n" +
        "    p.y = u_WaterLevelY;\n" +
        "\n" +
        "    float p1 = p.x * 1.85 + p.z * 1.35 + u_Time * 2.25;\n" +
        "    float p2 = -p.x * 1.25 + p.z * 2.20 - u_Time * 1.80;\n" +
        "    float p3 = p.x * 3.10 - p.z * 2.60 + u_Time * 3.10;\n" +
        "    float rad = length(p.xz);\n" +
        "    float p4 = rad * 4.20 - u_Time * 3.40;\n" +
        "    float ringFade = exp(-rad * 0.22);\n" +
        "\n" +
        "    float h = sin(p1) * 0.042 + cos(p2) * 0.032 + sin(p3) * 0.014 + sin(p4) * 0.020 * ringFade;\n" +
        "    p.x -= cos(p1) * 0.022 - sin(p2) * 0.015;\n" +
        "    p.z -= cos(p1) * 0.016 + sin(p2) * 0.022;\n" +
        "    p.y += h;\n" +
        "\n" +
        "    float dhdx = cos(p1) * 1.85 * 0.042 + sin(p2) * 1.25 * 0.032 + cos(p3) * 3.10 * 0.014;\n" +
        "    float dhdz = cos(p1) * 1.35 * 0.042 - sin(p2) * 2.20 * 0.032 - cos(p3) * 2.60 * 0.014;\n" +
        "    if (rad > 0.05) {\n" +
        "        float dRing = cos(p4) * 4.20 * 0.020 * ringFade / rad;\n" +
        "        dhdx += p.x * dRing;\n" +
        "        dhdz += p.z * dRing;\n" +
        "    }\n" +
        "\n" +
        "    v_WorldPos = p;\n" +
        "    v_Normal = normalize(vec3(-dhdx, 1.0, -dhdz));\n" +
        "    v_WaveCrest = clamp((h + 0.045) * 9.5, 0.0, 1.0);\n" +
        "    gl_Position = u_VP * vec4(p, 1.0);\n" +
        "}\n";

    public static final String WATER_FRAG =
        "#version 300 es\n" +
        "precision highp float;\n" +
        "precision highp int;\n" +
        "\n" +
        "in vec3 v_WorldPos;\n" +
        "in vec3 v_Normal;\n" +
        "in float v_WaveCrest;\n" +
        "out vec4 fragColor;\n" +
        "\n" +
        "uniform vec3 u_CamPos;\n" +
        "uniform vec3 u_SunDir;\n" +
        "uniform float u_Time;\n" +
        "uniform float u_WaterLevelY;\n" +
        "uniform float u_FloorY;\n" +
        "uniform int u_ProxyCount;\n" +
        "uniform vec4 u_ProxyPosRad[12];\n" +
        "uniform vec4 u_ProxyColorMeta[12];\n" +
        "\n" +
        "vec3 evalSkyWater(vec3 rd) {\n" +
        "    float y = clamp(rd.y, 0.0, 1.0);\n" +
        "    vec3 zenith = vec3(0.055, 0.145, 0.36);\n" +
        "    vec3 horizon = vec3(0.46, 0.68, 0.92);\n" +
        "    vec3 col = mix(horizon, zenith, pow(y, 0.55));\n" +
        "    float sunAmt = max(dot(rd, u_SunDir), 0.0);\n" +
        "    col += vec3(1.0, 0.88, 0.68) * pow(sunAmt, 260.0) * 3.4;\n" +
        "    return col;\n" +
        "}\n" +
        "\n" +
        "void main() {\n" +
        "    float radial = length(v_WorldPos.xz);\n" +
        "    if (radial > 24.5) discard;\n" +
        "\n" +
        "    vec2 uv1 = v_WorldPos.xz * 3.4 + vec2(u_Time * 0.42, -u_Time * 0.31);\n" +
        "    vec2 uv2 = v_WorldPos.xz * 6.2 - vec2(u_Time * 0.55, u_Time * 0.48);\n" +
        "    vec3 microN = vec3(\n" +
        "        sin(uv1.x + cos(uv1.y)) * 0.055 + cos(uv2.x) * 0.032,\n" +
        "        1.0,\n" +
        "        cos(uv1.y + sin(uv1.x)) * 0.055 + sin(uv2.y) * 0.032\n" +
        "    );\n" +
        "    vec3 N = normalize(v_Normal + vec3(microN.x, 0.0, microN.z));\n" +
        "    vec3 V = normalize(u_CamPos - v_WorldPos);\n" +
        "    vec3 R = reflect(-V, N);\n" +
        "\n" +
        "    vec3 reflCol = evalSkyWater(R);\n" +
        "    for (int i = 0; i < 12; i++) {\n" +
        "        if (i >= u_ProxyCount) break;\n" +
        "        vec3 center = u_ProxyPosRad[i].xyz;\n" +
        "        float rad = u_ProxyPosRad[i].w;\n" +
        "        vec3 oc = v_WorldPos - center;\n" +
        "        float b = dot(oc, R);\n" +
        "        float c = dot(oc, oc) - rad * rad;\n" +
        "        float h = b * b - c;\n" +
        "        if (h > 0.0) {\n" +
        "            float t = -b - sqrt(h);\n" +
        "            if (t > 0.01 && t < 18.0) {\n" +
        "                vec3 hn = normalize(v_WorldPos + R * t - center);\n" +
        "                reflCol = u_ProxyColorMeta[i].rgb * (0.30 + 0.80 * max(dot(hn, u_SunDir), 0.0));\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    float NdotV = max(dot(N, V), 0.02);\n" +
        "    float fresnel = 0.03 + 0.97 * pow(1.0 - NdotV, 4.5);\n" +
        "\n" +
        "    float depth = clamp((u_WaterLevelY - u_FloorY) * 0.85, 0.2, 1.0);\n" +
        "    vec3 shallowCol = vec3(0.06, 0.58, 0.72);\n" +
        "    vec3 deepCol = vec3(0.02, 0.18, 0.34);\n" +
        "    vec3 bodyCol = mix(shallowCol, deepCol, depth * (1.0 - v_WaveCrest * 0.35));\n" +
        "\n" +
        "    vec3 sss = vec3(0.08, 0.76, 0.74) * pow(max(dot(V, -u_SunDir + N * 0.45), 0.0), 3.0) * v_WaveCrest * 0.45;\n" +
        "\n" +
        "    float foam = smoothstep(0.78, 1.0, v_WaveCrest) * 0.28;\n" +
        "    for (int i = 0; i < 12; i++) {\n" +
        "        if (i >= u_ProxyCount) break;\n" +
        "        vec3 cPos = u_ProxyPosRad[i].xyz;\n" +
        "        float cRad = u_ProxyPosRad[i].w;\n" +
        "        if (abs(cPos.y - u_WaterLevelY) < cRad * 1.25) {\n" +
        "            float dSurface = abs(length(v_WorldPos.xz - cPos.xz) - cRad * 0.88);\n" +
        "            float ring = (1.0 - smoothstep(0.0, 0.28, dSurface)) * (0.65 + 0.35 * sin(dSurface * 26.0 - u_Time * 5.0));\n" +
        "            foam = max(foam, ring * 0.82);\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    vec3 H = normalize(V + u_SunDir);\n" +
        "    float sunGlint = pow(max(dot(N, H), 0.0), 420.0) * 4.2;\n" +
        "\n" +
        "    vec3 finalCol = mix(bodyCol + sss, reflCol, fresnel) + vec3(1.0, 0.96, 0.88) * sunGlint;\n" +
        "    finalCol = mix(finalCol, vec3(0.92, 0.97, 1.0), clamp(foam, 0.0, 0.88));\n" +
        "\n" +
        "    float edgeFade = 1.0 - smoothstep(19.5, 24.5, radial);\n" +
        "    float alpha = clamp(mix(0.60, 0.92, fresnel) + foam * 0.35, 0.0, 0.96) * edgeFade;\n" +
        "    fragColor = vec4(finalCol, alpha);\n" +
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
        "uniform int u_ChronoEnabled;\n" +
        "uniform vec2 u_MotionVec;\n" +
        "uniform float u_SubFrameAlpha;\n" +
        "\n" +
        "vec3 acesFilm(vec3 x) {\n" +
        "    float a = 2.51; float b = 0.03; float c = 2.43; float d = 0.59; float e = 0.14;\n" +
        "    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);\n" +
        "}\n" +
        "\n" +
        "void main() {\n" +
        "    vec3 c = texture(u_SceneTex, v_UV).rgb;\n" +
        "    vec3 n = texture(u_SceneTex, v_UV + vec2(0.0, u_TexelSize.y)).rgb;\n" +
        "    vec3 s = texture(u_SceneTex, v_UV - vec2(0.0, u_TexelSize.y)).rgb;\n" +
        "    vec3 e = texture(u_SceneTex, v_UV + vec2(u_TexelSize.x, 0.0)).rgb;\n" +
        "    vec3 w = texture(u_SceneTex, v_UV - vec2(u_TexelSize.x, 0.0)).rgb;\n" +
        "    vec3 minRGB = min(c, min(min(n, s), min(e, w)));\n" +
        "    vec3 maxRGB = max(c, max(max(n, s), max(e, w)));\n" +
        "    if (u_Sharpness > 0.01) {\n" +
        "        vec3 amp = clamp(min(minRGB, 2.0 - maxRGB) / max(maxRGB, vec3(1e-4)), 0.0, 1.0);\n" +
        "        vec3 weight = -sqrt(amp) * mix(0.0, 0.21, clamp(u_Sharpness, 0.0, 1.25));\n" +
        "        c = clamp((c + (n + s + e + w) * weight) / (1.0 + 4.0 * weight), vec3(0.0), vec3(16.0));\n" +
        "    }\n" +
        "    if (u_TemporalBlend > 0.001) {\n" +
        "        vec2 rUV = clamp(v_UV - u_MotionVec, vec2(0.001), vec2(0.999));\n" +
        "        vec3 hist = texture(u_HistoryTex, rUV).rgb;\n" +
        "        vec3 margin = (maxRGB - minRGB) * 0.18 + vec3(0.015);\n" +
        "        c = mix(c, clamp(hist, minRGB - margin, maxRGB + margin), clamp(u_TemporalBlend, 0.0, 0.45));\n" +
        "    }\n" +
        "    if (u_ChronoEnabled == 1 && u_SubFrameAlpha > 0.01) {\n" +
        "        vec2 fUV = clamp(v_UV - u_MotionVec * u_SubFrameAlpha, vec2(0.001), vec2(0.999));\n" +
        "        vec3 prevFlow = texture(u_HistoryTex, fUV).rgb;\n" +
        "        float disocc = smoothstep(0.45, 0.05, length(prevFlow - c));\n" +
        "        c = mix(c, mix(prevFlow, c, u_SubFrameAlpha), 0.65 * disocc);\n" +
        "    }\n" +
        "    vec3 mapped = acesFilm(c * 0.92);\n" +
        "    float vig = 1.0 - dot(v_UV - 0.5, v_UV - 0.5) * 0.28;\n" +
        "    mapped *= clamp(vig, 0.72, 1.0);\n" +
        "    mapped = pow(mapped, vec3(1.0 / 2.2));\n" +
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
