package com.astraforge.engine.graphics;

/**
 * GLSL ES 3.00 Shaders powering AstraForge 3D Mobile Engine (v2.0):
 *  1. Atmospheric Sky Dome Shader
 *  2. PBR Cook-Torrance + LiteRay™ + Architectural Patterns + Underwater Caustics Shader
 *  3. Dedicated 3D Gerstner Wave Water Shader (Fresnel reflections, Beer-Lambert depth, Caustics, Shoreline Foam)
 *  4. HyperOpt™ Contrast Adaptive Sharpening (CAS) + ACES Filmic Post-Process Shader
 *  5. Wireframe / Debug Shader
 */
public final class AstraShaders {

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
        "    float nightFactor = clamp(1.0 - u_SunDir.y * 2.2, 0.0, 1.0);\n" +
        "    vec3 zenith = mix(vec3(0.055, 0.145, 0.38), vec3(0.015, 0.02, 0.06), nightFactor);\n" +
        "    vec3 horizon = mix(vec3(0.44, 0.65, 0.88), vec3(0.14, 0.08, 0.24), nightFactor);\n" +
        "    vec3 nadir = vec3(0.04, 0.05, 0.08);\n" +
        "    vec3 col = (y >= 0.0) ? mix(horizon, zenith, pow(y, 0.55)) : mix(horizon * 0.5, nadir, pow(-y, 0.45));\n" +
        "    float sunAmt = max(dot(rd, u_SunDir), 0.0);\n" +
        "    col += vec3(1.0, 0.68, 0.36) * pow(sunAmt, 8.0) * 0.42;\n" +
        "    col += vec3(1.0, 0.95, 0.84) * pow(sunAmt, 380.0) * 3.2;\n" +
        "    return col;\n" +
        "}\n" +
        "\n" +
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
        "\n" +
        "out vec3 v_WorldPos;\n" +
        "out vec3 v_LocalPos;\n" +
        "out vec3 v_WorldNormal;\n" +
        "out vec2 v_UV;\n" +
        "\n" +
        "void main() {\n" +
        "    vec4 wp = u_Model * vec4(a_Position, 1.0);\n" +
        "    v_WorldPos = wp.xyz;\n" +
        "    v_LocalPos = a_Position;\n" +
        "    v_WorldNormal = normalize(mat3(u_Model) * a_Normal);\n" +
        "    v_UV = a_TexCoord;\n" +
        "    gl_Position = u_MVP * vec4(a_Position, 1.0);\n" +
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
        "\n" +
        "uniform int u_LiteRayEnabled;\n" +
        "uniform int u_HyperOptEnabled;\n" +
        "uniform int u_NanoGIEnabled;\n" +
        "uniform int u_MicroShadowEnabled;\n" +
        "uniform int u_BuoyancyWaterEnabled;\n" +
        "uniform float u_WaterLevelY;\n" +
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
        "float noise3D(vec3 p) {\n" +
        "    vec3 i = floor(p);\n" +
        "    vec3 f = fract(p);\n" +
        "    f = f * f * (3.0 - 2.0 * f);\n" +
        "    float n000 = hash31(i + vec3(0,0,0));\n" +
        "    float n100 = hash31(i + vec3(1,0,0));\n" +
        "    float n010 = hash31(i + vec3(0,1,0));\n" +
        "    float n110 = hash31(i + vec3(1,1,0));\n" +
        "    float n001 = hash31(i + vec3(0,0,1));\n" +
        "    float n101 = hash31(i + vec3(1,0,1));\n" +
        "    float n011 = hash31(i + vec3(0,1,1));\n" +
        "    float n111 = hash31(i + vec3(1,1,1));\n" +
        "    return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),\n" +
        "               mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);\n" +
        "}\n" +
        "\n" +
        "vec3 evalSkyEnv(vec3 rd) {\n" +
        "    float y = clamp(rd.y, -1.0, 1.0);\n" +
        "    float nightFactor = clamp(1.0 - u_SunDir.y * 2.2, 0.0, 1.0);\n" +
        "    vec3 zenith = mix(vec3(0.055, 0.145, 0.38), vec3(0.015, 0.02, 0.06), nightFactor);\n" +
        "    vec3 horizon = mix(vec3(0.44, 0.65, 0.88), vec3(0.14, 0.08, 0.24), nightFactor);\n" +
        "    vec3 ground = vec3(0.08, 0.10, 0.13);\n" +
        "    vec3 c = (y >= 0.0) ? mix(horizon, zenith, pow(y, 0.55)) : mix(horizon * 0.45, ground, pow(-y, 0.5));\n" +
        "    float sunAmt = max(dot(rd, u_SunDir), 0.0);\n" +
        "    c += vec3(1.0, 0.72, 0.38) * pow(sunAmt, 10.0) * 0.42;\n" +
        "    c += vec3(1.0, 0.95, 0.84) * pow(sunAmt, 320.0) * 2.8;\n" +
        "    return c;\n" +
        "}\n" +
        "\n" +
        "float traceSoftShadow(vec3 ro, vec3 rd, int ignoreId) {\n" +
        "    if (u_MicroShadowEnabled == 0) return 1.0;\n" +
        "    float shadow = 1.0;\n" +
        "    for (int i = 0; i < 12; i++) {\n" +
        "        if (i >= u_ProxyCount) break;\n" +
        "        int pid = int(u_ProxyColorMeta[i].w + 0.5);\n" +
        "        if (pid == ignoreId) continue;\n" +
        "        vec3 oc = u_ProxyPosRad[i].xyz - ro;\n" +
        "        float r = u_ProxyPosRad[i].w;\n" +
        "        float proj = dot(oc, rd);\n" +
        "        if (proj <= 0.0) continue;\n" +
        "        float d2 = dot(oc, oc) - proj * proj;\n" +
        "        if (d2 < r * r) {\n" +
        "            shadow = min(shadow, 0.15);\n" +
        "        } else {\n" +
        "            float pen = clamp((sqrt(d2) - r) * 5.2 / max(0.35, proj), 0.0, 1.0);\n" +
        "            shadow = min(shadow, mix(0.18, 1.0, pen));\n" +
        "        }\n" +
        "    }\n" +
        "    return shadow;\n" +
        "}\n" +
        "\n" +
        "vec3 evalFloorBounce(vec3 p) {\n" +
        "    vec2 g = floor(p.xz * 1.5);\n" +
        "    float chk = mod(g.x + g.y, 2.0);\n" +
        "    vec3 base = mix(vec3(0.16, 0.19, 0.24), vec3(0.30, 0.34, 0.41), chk);\n" +
        "    float radialFade = clamp(1.0 - length(p.xz) / 10.5, 0.0, 1.0);\n" +
        "    float sh = traceSoftShadow(p + vec3(0.0, 0.02, 0.0), u_SunDir, -999);\n" +
        "    return mix(vec3(0.12, 0.16, 0.24), base * (0.35 + 0.75 * max(u_SunDir.y, 0.15) * sh), radialFade);\n" +
        "}\n" +
        "\n" +
        "vec3 traceLiteRay(vec3 ro, vec3 rd, float rough) {\n" +
        "    vec3 skyCol = evalSkyEnv(rd);\n" +
        "    if (u_LiteRayEnabled == 0 || (u_HyperOptEnabled == 1 && rough > 0.56)) {\n" +
        "        return mix(skyCol, vec3(0.22, 0.28, 0.38), rough * 0.6);\n" +
        "    }\n" +
        "    float bestT = 1e20;\n" +
        "    vec3 hitColor = skyCol;\n" +
        "    for (int i = 0; i < 12; i++) {\n" +
        "        if (i >= u_ProxyCount) break;\n" +
        "        int pid = int(u_ProxyColorMeta[i].w + 0.5);\n" +
        "        if (pid == u_CurrentEntityId) continue;\n" +
        "        vec3 center = u_ProxyPosRad[i].xyz;\n" +
        "        float rad = u_ProxyPosRad[i].w;\n" +
        "        vec3 oc = ro - center;\n" +
        "        float b = dot(oc, rd);\n" +
        "        float c = dot(oc, oc) - rad * rad;\n" +
        "        float disc = b * b - c;\n" +
        "        if (disc > 0.0) {\n" +
        "            float t = -b - sqrt(disc);\n" +
        "            if (t > 0.015 && t < bestT) {\n" +
        "                bestT = t;\n" +
        "                vec3 hn = normalize(ro + rd * t - center);\n" +
        "                vec3 pAlbedo = u_ProxyColorMeta[i].rgb;\n" +
        "                float ndl = max(dot(hn, u_SunDir), 0.0);\n" +
        "                hitColor = pAlbedo * (0.30 + 0.85 * ndl);\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "    if (rd.y < -0.002 && u_CurrentEntityId != -100) {\n" +
        "        float tFloor = (u_FloorY - ro.y) / rd.y;\n" +
        "        if (tFloor > 0.015 && tFloor < bestT && tFloor < 22.0) {\n" +
        "            hitColor = evalFloorBounce(ro + rd * tFloor);\n" +
        "        }\n" +
        "    }\n" +
        "    vec3 blurredEnv = evalSkyEnv(normalize(mix(rd, vec3(0.0, 1.0, 0.0), rough * 0.5))) * 0.78;\n" +
        "    return mix(hitColor, blurredEnv, clamp(rough * 1.25, 0.0, 0.92));\n" +
        "}\n" +
        "\n" +
        "float distGGX(vec3 N, vec3 H, float rough) {\n" +
        "    float a = rough * rough;\n" +
        "    float a2 = a * a;\n" +
        "    float NdotH = max(dot(N, H), 0.0);\n" +
        "    float denom = (NdotH * NdotH * (a2 - 1.0) + 1.0);\n" +
        "    return a2 / max(PI * denom * denom, 1e-5);\n" +
        "}\n" +
        "\n" +
        "float geomSchlickGGX(float NdotV, float rough) {\n" +
        "    float r = rough + 1.0;\n" +
        "    float k = (r * r) / 8.0;\n" +
        "    return NdotV / max(NdotV * (1.0 - k) + k, 1e-5);\n" +
        "}\n" +
        "\n" +
        "vec3 fresnelSchlickRoughness(float cosTheta, vec3 F0, float rough) {\n" +
        "    return F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);\n" +
        "}\n" +
        "\n" +
        "float evalCaustics(vec2 xz, float t) {\n" +
        "    float c1 = sin(xz.x * 5.2 + t * 2.4) * cos(xz.y * 5.0 - t * 2.1);\n" +
        "    float c2 = sin((xz.x + xz.y) * 4.1 - t * 1.8) * cos((xz.x - xz.y) * 4.6 + t * 2.7);\n" +
        "    return pow(clamp(abs(c1 + c2) * 0.55, 0.0, 1.0), 3.0);\n" +
        "}\n" +
        "\n" +
        "void main() {\n" +
        "    vec3 N = normalize(v_WorldNormal);\n" +
        "    vec3 V = normalize(u_CamPos - v_WorldPos);\n" +
        "    float NdotV = max(dot(N, V), 0.001);\n" +
        "\n" +
        "    vec3 baseColor = u_Albedo;\n" +
        "    float rough = clamp(u_Roughness, 0.02, 1.0);\n" +
        "    float metal = clamp(u_Metallic, 0.0, 1.0);\n" +
        "    vec3 extraEmissive = u_Emissive;\n" +
        "\n" +
        "    // Procedural 3D Material & Architectural Location Patterns\n" +
        "    if (u_PatternType == 1) {\n" +
        "        vec2 g = floor(v_WorldPos.xz * 1.5);\n" +
        "        float chk = mod(g.x + g.y, 2.0);\n" +
        "        baseColor = mix(vec3(0.15, 0.17, 0.22), vec3(0.28, 0.32, 0.39), chk);\n" +
        "        vec2 gridLine = abs(fract(v_WorldPos.xz * 1.5 - 0.5) - 0.5) / 0.028;\n" +
        "        float line = 1.0 - clamp(min(gridLine.x, gridLine.y), 0.0, 1.0);\n" +
        "        baseColor = mix(baseColor, vec3(0.24, 0.56, 0.95), line * 0.32);\n" +
        "    } else if (u_PatternType == 2) {\n" +
        "        float n = noise3D(v_LocalPos * 4.2) + 0.5 * noise3D(v_LocalPos * 8.6);\n" +
        "        float vein = pow(1.0 - abs(sin((v_LocalPos.x + v_LocalPos.y * 0.7) * 7.5 + n * 4.5)), 5.0);\n" +
        "        baseColor = mix(baseColor, vec3(0.18, 0.22, 0.29), clamp(vein, 0.0, 0.85));\n" +
        "    } else if (u_PatternType == 3) {\n" +
        "        float groove = sin(v_LocalPos.y * 95.0 + noise3D(v_LocalPos * 18.0) * 2.0) * 0.03;\n" +
        "        rough = clamp(rough + groove, 0.03, 0.45);\n" +
        "    } else if (u_PatternType == 4) {\n" +
        "        float phase = NdotV * 6.2831 + u_Time * 1.2;\n" +
        "        baseColor = mix(baseColor, 0.55 + 0.45 * cos(phase + vec3(0.0, 2.094, 4.188)), 0.78);\n" +
        "    } else if (u_PatternType == 5) {\n" +
        "        vec2 cg = abs(fract(v_UV * 12.0 - 0.5) - 0.5) / 0.06;\n" +
        "        float gl = 1.0 - clamp(min(cg.x, cg.y), 0.0, 1.0);\n" +
        "        baseColor = mix(vec3(0.05, 0.08, 0.12), u_Albedo, gl);\n" +
        "    } else if (u_PatternType == 6) {\n" +
        "        // Village Grass + Cross Stone Walkway\n" +
        "        float grassVar = noise3D(vec3(v_WorldPos.xz * 2.4, 0.0));\n" +
        "        baseColor = mix(vec3(0.18, 0.44, 0.17), vec3(0.31, 0.60, 0.24), grassVar);\n" +
        "        float onPath = step(min(abs(v_WorldPos.x), abs(v_WorldPos.z)), 1.05);\n" +
        "        vec2 cobble = fract(v_WorldPos.xz * 2.5) - 0.5;\n" +
        "        float stone = smoothstep(0.46, 0.36, max(abs(cobble.x), abs(cobble.y)));\n" +
        "        vec3 pathCol = mix(vec3(0.42, 0.40, 0.37), vec3(0.62, 0.60, 0.56), stone);\n" +
        "        baseColor = mix(baseColor, pathCol, onPath);\n" +
        "    } else if (u_PatternType == 7) {\n" +
        "        // City Asphalt Avenue + Dashed Markings + Sidewalk\n" +
        "        float roadX = step(abs(v_WorldPos.x), 2.15);\n" +
        "        float roadZ = step(abs(v_WorldPos.z), 2.15);\n" +
        "        float isRoad = clamp(roadX + roadZ, 0.0, 1.0);\n" +
        "        vec3 sidewalk = vec3(0.36, 0.38, 0.42);\n" +
        "        vec3 asphalt = u_Albedo;\n" +
        "        float dashZ = step(abs(v_WorldPos.x), 0.06) * step(0.45, fract(v_WorldPos.z * 0.9)) * (1.0 - roadZ);\n" +
        "        float dashX = step(abs(v_WorldPos.z), 0.06) * step(0.45, fract(v_WorldPos.x * 0.9)) * (1.0 - roadX);\n" +
        "        asphalt = mix(asphalt, vec3(0.92, 0.88, 0.68), clamp(dashZ + dashX, 0.0, 1.0));\n" +
        "        baseColor = mix(sidewalk, asphalt, isRoad);\n" +
        "    } else if (u_PatternType == 8 || u_PatternType == 9) {\n" +
        "        // Skyscraper Facade Office / Cyber Windows\n" +
        "        if (abs(N.y) < 0.5) {\n" +
        "            vec2 wc = fract(v_UV * 3.2);\n" +
        "            float pane = step(0.18, wc.x) * step(wc.x, 0.82) * step(0.22, wc.y) * step(wc.y, 0.82);\n" +
        "            float cellSeed = hash31(vec3(floor(v_UV * 3.2), floor(v_WorldPos.x + v_WorldPos.z)));\n" +
        "            float isLit = step(0.42, cellSeed) * pane;\n" +
        "            if (u_PatternType == 9) {\n" +
        "                vec3 neonWin = (cellSeed > 0.72) ? vec3(0.98, 0.22, 0.78) : vec3(0.12, 0.88, 1.0);\n" +
        "                extraEmissive += neonWin * isLit * 1.15;\n" +
        "                baseColor = mix(baseColor, vec3(0.05, 0.08, 0.14), pane);\n" +
        "            } else {\n" +
        "                baseColor = mix(baseColor, vec3(0.18, 0.30, 0.45), pane);\n" +
        "                extraEmissive += vec3(0.95, 0.84, 0.58) * isLit * 0.45;\n" +
        "                rough = mix(0.65, 0.06, pane);\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    vec3 L = normalize(u_SunDir);\n" +
        "    vec3 H = normalize(V + L);\n" +
        "    float NdotL = max(dot(N, L), 0.0);\n" +
        "\n" +
        "    vec3 F0 = mix(vec3(0.04), baseColor, metal);\n" +
        "    float ndf = distGGX(N, H, rough);\n" +
        "    float g = geomSchlickGGX(NdotV, rough) * geomSchlickGGX(NdotL, rough);\n" +
        "    vec3 F = fresnelSchlickRoughness(max(dot(H, V), 0.0), F0, rough);\n" +
        "\n" +
        "    vec3 specDirect = (ndf * g * F) / max(4.0 * NdotV * NdotL, 0.001);\n" +
        "    vec3 kD = (vec3(1.0) - F) * (1.0 - metal) * (1.0 - u_Transmission);\n" +
        "\n" +
        "    float shadow = traceSoftShadow(v_WorldPos + N * 0.025, L, u_CurrentEntityId);\n" +
        "    vec3 sunRadiance = vec3(2.55, 2.42, 2.25) * shadow * clamp(u_SunDir.y * 1.6 + 0.15, 0.25, 1.0);\n" +
        "    vec3 directLo = (kD * baseColor / PI + specDirect) * sunRadiance * NdotL;\n" +
        "\n" +
        "    vec3 R = reflect(-V, N);\n" +
        "    vec3 F_env = fresnelSchlickRoughness(NdotV, F0, rough);\n" +
        "    vec3 reflCol = traceLiteRay(v_WorldPos + N * 0.025, R, rough);\n" +
        "\n" +
        "    vec3 ambientGI;\n" +
        "    if (u_NanoGIEnabled == 1) {\n" +
        "        float hemi = N.y * 0.5 + 0.5;\n" +
        "        vec3 skyIrr = mix(vec3(0.16, 0.19, 0.25), vec3(0.38, 0.52, 0.78), hemi);\n" +
        "        ambientGI = kD * baseColor * skyIrr;\n" +
        "    } else {\n" +
        "        ambientGI = kD * baseColor * vec3(0.20);\n" +
        "    }\n" +
        "\n" +
        "    float contactAO = (u_CurrentEntityId != -100)\n" +
        "        ? mix(0.58, 1.0, clamp(max(0.0, v_WorldPos.y - u_FloorY) * 1.8 + N.y * 0.35 + 0.35, 0.0, 1.0))\n" +
        "        : 1.0;\n" +
        "\n" +
        "    vec3 color;\n" +
        "    if (u_Transmission > 0.05) {\n" +
        "        float eta = 1.0 / max(1.05, u_IOR);\n" +
        "        vec3 T_g = refract(-V, N, eta);\n" +
        "        if (length(T_g) < 0.01) T_g = R;\n" +
        "        vec3 refrCol = traceLiteRay(v_WorldPos - N * 0.03, normalize(T_g), rough * 0.5);\n" +
        "        vec3 glassFresnel = vec3(0.05) + 0.95 * pow(clamp(1.0 - NdotV, 0.0, 1.0), 4.2);\n" +
        "        color = mix(refrCol * baseColor, reflCol, glassFresnel) + specDirect * sunRadiance * NdotL;\n" +
        "    } else {\n" +
        "        vec3 specIBL = reflCol * F_env;\n" +
        "        if (u_Clearcoat > 0.01 && (u_HyperOptEnabled == 0 || NdotV > 0.25)) {\n" +
        "            float ccF = 0.04 + 0.96 * pow(1.0 - NdotV, 5.0);\n" +
        "            specIBL += reflCol * ccF * u_Clearcoat * 0.26;\n" +
        "        }\n" +
        "        color = (ambientGI + specIBL) * contactAO + directLo;\n" +
        "    }\n" +
        "\n" +
        "    color += extraEmissive;\n" +
        "\n" +
        "    // Underwater Submersion Caustics & Beer-Lambert Tint for Sinking Objects & Pool Floor!\n" +
        "    if (u_BuoyancyWaterEnabled == 1 && v_WorldPos.y < u_WaterLevelY) {\n" +
        "        float subDepth = clamp((u_WaterLevelY - v_WorldPos.y) * 0.85, 0.0, 1.0);\n" +
        "        float caust = evalCaustics(v_WorldPos.xz, u_Time) * max(0.0, N.y);\n" +
        "        color += vec3(0.18, 0.68, 0.85) * caust * (1.0 - subDepth * 0.55) * 0.65;\n" +
        "        color = mix(color, color * vec3(0.32, 0.78, 0.92), subDepth * 0.65);\n" +
        "    }\n" +
        "\n" +
        "    float camDist = length(v_WorldPos - u_CamPos);\n" +
        "    float fog = clamp((camDist - 10.0) / 12.0, 0.0, 1.0);\n" +
        "    color = mix(color, evalSkyEnv(normalize(v_WorldPos - u_CamPos)), fog * 0.6);\n" +
        "\n" +
        "    fragColor = vec4(max(color, vec3(0.0)), 1.0);\n" +
        "}\n";

    /**
     * Dedicated 3D Gerstner Wave Vertex Shader: displaces vertices into smooth rolling 3D crests
     * and computes exact partial-derivative surface normals!
     */
    public static final String WATER_VERT =
        "#version 300 es\n" +
        "precision highp float;\n" +
        "layout(location = 0) in vec3 a_Position;\n" +
        "uniform mat4 u_VP;\n" +
        "uniform float u_WaterLevelY;\n" +
        "uniform float u_Time;\n" +
        "out vec3 v_WorldPos;\n" +
        "out vec3 v_Normal;\n" +
        "\n" +
        "void main() {\n" +
        "    vec3 p = vec3(a_Position.x, u_WaterLevelY, a_Position.z);\n" +
        "    float p1 = p.x * 1.8 + u_Time * 2.2;\n" +
        "    float p2 = p.z * 2.1 - u_Time * 1.85;\n" +
        "    float p3 = (p.x + p.z) * 2.9 + u_Time * 2.8;\n" +
        "    float p4 = (p.x * 0.8 - p.z * 1.4) * 3.7 - u_Time * 3.1;\n" +
        "\n" +
        "    float h = sin(p1) * 0.045 + cos(p2) * 0.038 + sin(p3) * 0.022 + cos(p4) * 0.014;\n" +
        "    // Subtle horizontal Gerstner crest pinch\n" +
        "    p.x -= cos(p1) * 0.022;\n" +
        "    p.z += sin(p2) * 0.020;\n" +
        "    p.y += h;\n" +
        "\n" +
        "    float dhdx = cos(p1) * 1.8 * 0.045 + cos(p3) * 2.9 * 0.022 - sin(p4) * 2.96 * 0.014;\n" +
        "    float dhdz = -sin(p2) * 2.1 * 0.038 + cos(p3) * 2.9 * 0.022 + sin(p4) * 5.18 * 0.014;\n" +
        "    v_Normal = normalize(vec3(-dhdx, 1.0, -dhdz));\n" +
        "    v_WorldPos = p;\n" +
        "    gl_Position = u_VP * vec4(p, 1.0);\n" +
        "}\n";

    /**
     * Physically Based 3D Water Fragment Shader:
     *  - Fresnel Schlick sky & sun & proxy scene reflections
     *  - Shallow turquoise to deep ocean sapphire Beer-Lambert depth gradient
     *  - Dual-layer animated underwater caustics + GGX sun glitter
     *  - Interactive white foam rings around floating/submerged 3D objects!
     */
    public static final String WATER_FRAG =
        "#version 300 es\n" +
        "precision highp float;\n" +
        "precision highp int;\n" +
        "in vec3 v_WorldPos;\n" +
        "in vec3 v_Normal;\n" +
        "out vec4 fragColor;\n" +
        "\n" +
        "uniform vec3 u_CamPos;\n" +
        "uniform vec3 u_SunDir;\n" +
        "uniform float u_FloorY;\n" +
        "uniform float u_Time;\n" +
        "uniform int u_ProxyCount;\n" +
        "uniform vec4 u_ProxyPosRad[12];\n" +
        "uniform vec4 u_ProxyColorMeta[12];\n" +
        "\n" +
        "vec3 evalWaterSky(vec3 rd) {\n" +
        "    float y = clamp(rd.y, 0.0, 1.0);\n" +
        "    float nightFactor = clamp(1.0 - u_SunDir.y * 2.2, 0.0, 1.0);\n" +
        "    vec3 zenith = mix(vec3(0.06, 0.16, 0.42), vec3(0.02, 0.03, 0.08), nightFactor);\n" +
        "    vec3 horizon = mix(vec3(0.46, 0.68, 0.92), vec3(0.16, 0.10, 0.28), nightFactor);\n" +
        "    vec3 c = mix(horizon, zenith, pow(y, 0.55));\n" +
        "    float sunAmt = max(dot(rd, u_SunDir), 0.0);\n" +
        "    c += vec3(1.0, 0.78, 0.45) * pow(sunAmt, 14.0) * 0.45;\n" +
        "    c += vec3(1.0, 0.97, 0.88) * pow(sunAmt, 260.0) * 2.6;\n" +
        "    return c;\n" +
        "}\n" +
        "\n" +
        "void main() {\n" +
        "    // Add high-frequency micro-ripples on top of vertex Gerstner normal\n" +
        "    float r1 = sin(v_WorldPos.x * 9.5 + u_Time * 3.4) * cos(v_WorldPos.z * 8.8 - u_Time * 2.9);\n" +
        "    float r2 = cos((v_WorldPos.x - v_WorldPos.z) * 13.0 + u_Time * 4.1);\n" +
        "    vec3 N = normalize(v_Normal + vec3(r1 * 0.035 + r2 * 0.02, 0.0, -r1 * 0.035 + r2 * 0.02));\n" +
        "    vec3 V = normalize(u_CamPos - v_WorldPos);\n" +
        "    float NdotV = max(dot(N, V), 0.02);\n" +
        "\n" +
        "    // Fresnel reflection + proxy object reflections on water surface!\n" +
        "    vec3 R = reflect(-V, N);\n" +
        "    vec3 reflCol = evalWaterSky(R);\n" +
        "    float foam = 0.0;\n" +
        "    for (int i = 0; i < 12; i++) {\n" +
        "        if (i >= u_ProxyCount) break;\n" +
        "        vec3 center = u_ProxyPosRad[i].xyz;\n" +
        "        float rad = u_ProxyPosRad[i].w;\n" +
        "        // Reflection check\n" +
        "        vec3 oc = v_WorldPos - center;\n" +
        "        float b = dot(oc, R);\n" +
        "        float c = dot(oc, oc) - rad * rad;\n" +
        "        if (b < 0.0 && b * b - c > 0.0) {\n" +
        "            reflCol = mix(reflCol, u_ProxyColorMeta[i].rgb * 0.85, 0.75);\n" +
        "        }\n" +
        "        // Interactive contact foam ring where object pierces water surface!\n" +
        "        if (abs(center.y - v_WorldPos.y) < rad * 1.15) {\n" +
        "            float dHoriz = length(v_WorldPos.xz - center.xz) - rad * 0.88;\n" +
        "            if (dHoriz > -0.12 && dHoriz < 0.24) {\n" +
        "                float ring = 1.0 - abs(dHoriz - 0.05) / 0.19;\n" +
        "                foam = max(foam, clamp(ring, 0.0, 1.0));\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    // Beer-Lambert optical water depth & sunlit underwater caustics\n" +
        "    float colHeight = max(0.15, v_WorldPos.y - u_FloorY);\n" +
        "    float opticalPath = colHeight / max(0.25, V.y);\n" +
        "    float depthFactor = clamp(1.0 - exp(-opticalPath * 0.55), 0.0, 1.0);\n" +
        "\n" +
        "    vec3 shallowTurquoise = vec3(0.06, 0.68, 0.78);\n" +
        "    vec3 deepOceanBlue = vec3(0.015, 0.16, 0.36);\n" +
        "    vec3 waterBody = mix(shallowTurquoise, deepOceanBlue, depthFactor);\n" +
        "\n" +
        "    vec2 refrXZ = v_WorldPos.xz - N.xz * colHeight * 0.35;\n" +
        "    float c1 = sin(refrXZ.x * 5.2 + u_Time * 2.4) * cos(refrXZ.y * 5.0 - u_Time * 2.1);\n" +
        "    float caust = pow(clamp(abs(c1), 0.0, 1.0), 3.0);\n" +
        "    waterBody += vec3(0.16, 0.62, 0.78) * caust * (1.0 - depthFactor * 0.6) * 0.45;\n" +
        "\n" +
        "    float fresnel = 0.03 + 0.97 * pow(1.0 - NdotV, 4.6);\n" +
        "    vec3 H = normalize(V + normalize(u_SunDir));\n" +
        "    float sunGlitter = pow(max(dot(N, H), 0.0), 220.0) * 3.2;\n" +
        "\n" +
        "    vec3 finalCol = mix(waterBody, reflCol, fresnel) + vec3(1.0, 0.96, 0.88) * sunGlitter;\n" +
        "    finalCol = mix(finalCol, vec3(0.92, 0.97, 1.0), foam * 0.82);\n" +
        "\n" +
        "    // Smooth radial fade at far horizon edge + physically accurate alpha\n" +
        "    float edgeFade = clamp(1.0 - length(v_WorldPos.xz) / 9.2, 0.0, 1.0);\n" +
        "    float alpha = clamp(mix(0.46, 0.86, max(fresnel, depthFactor * 0.75)) + foam * 0.3, 0.0, 0.94) * edgeFade;\n" +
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
        "uniform vec2 u_TexelSize;\n" +
        "uniform float u_Sharpness;\n" +
        "\n" +
        "vec3 acesFilmic(vec3 x) {\n" +
        "    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);\n" +
        "}\n" +
        "\n" +
        "void main() {\n" +
        "    vec3 c = texture(u_SceneTex, v_UV).rgb;\n" +
        "    if (u_Sharpness > 0.01) {\n" +
        "        vec3 n = texture(u_SceneTex, v_UV + vec2(0.0, u_TexelSize.y)).rgb;\n" +
        "        vec3 s = texture(u_SceneTex, v_UV - vec2(0.0, u_TexelSize.y)).rgb;\n" +
        "        vec3 e = texture(u_SceneTex, v_UV + vec2(u_TexelSize.x, 0.0)).rgb;\n" +
        "        vec3 w = texture(u_SceneTex, v_UV - vec2(u_TexelSize.x, 0.0)).rgb;\n" +
        "        vec3 mn = min(c, min(min(n, s), min(e, w)));\n" +
        "        vec3 mx = max(c, max(max(n, s), max(e, w)));\n" +
        "        vec3 amp = clamp(min(mn, 1.0 - mx) / max(mx, 1e-4), 0.0, 1.0);\n" +
        "        vec3 weight = -amp * (0.125 + 0.12 * u_Sharpness);\n" +
        "        c = clamp((c + (n + s + e + w) * weight) / (1.0 + 4.0 * weight), 0.0, 4.0);\n" +
        "    }\n" +
        "    vec2 d = v_UV - 0.5;\n" +
        "    c *= 1.0 - dot(d, d) * 0.20;\n" +
        "    c = pow(acesFilmic(c), vec3(1.0 / 2.2));\n" +
        "    fragColor = vec4(c, 1.0);\n" +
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
        "    fragColor = vec4(u_WireColor, 0.85);\n" +
        "}\n";
}
