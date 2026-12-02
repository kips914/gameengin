package com.astraforge.engine.graphics;

/**
 * GLSL ES 3.00 Shaders powering AstraForge 3D Mobile Engine:
 *  1. Atmospheric Sky Dome Shader
 *  2. PBR Cook-Torrance + LiteRay™ Minimal Ray Tracing + NanoGI™ + MicroShadow™ + HyperOpt™ Lobe Culling
 *  3. HyperOpt™ Contrast Adaptive Sharpening (CAS) + ACES Filmic Post-Process Shader
 *  4. Wireframe / Joint / Cloth Debug Line Shader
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
        "uniform float u_Time;\n" +
        "\n" +
        "vec3 evalSky(vec3 rd) {\n" +
        "    float y = clamp(rd.y, -1.0, 1.0);\n" +
        "    vec3 zenith = vec3(0.055, 0.135, 0.34);\n" +
        "    vec3 horizon = vec3(0.42, 0.62, 0.86);\n" +
        "    vec3 nadir = vec3(0.05, 0.06, 0.09);\n" +
        "    vec3 col = (y >= 0.0) ? mix(horizon, zenith, pow(y, 0.55)) : mix(horizon * 0.55, nadir, pow(-y, 0.45));\n" +
        "    float sunAmt = max(dot(rd, u_SunDir), 0.0);\n" +
        "    col += vec3(1.0, 0.72, 0.38) * pow(sunAmt, 8.0) * 0.38;\n" +
        "    col += vec3(1.0, 0.94, 0.82) * pow(sunAmt, 380.0) * 3.2;\n" +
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
        "    mat3 nMat = mat3(u_Model);\n" +
        "    v_WorldNormal = normalize(nMat * a_Normal);\n" +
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
        "// Material uniforms\n" +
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
        "// Custom Technology Toggles & Proxy Buffer (LiteRay™, HyperOpt™, NanoGI™, MicroShadow™)\n" +
        "uniform int u_LiteRayEnabled;\n" +
        "uniform int u_HyperOptEnabled;\n" +
        "uniform int u_NanoGIEnabled;\n" +
        "uniform int u_MicroShadowEnabled;\n" +
        "uniform int u_BuoyancyWaterEnabled;\n" +
        "uniform float u_WaterLevelY;\n" +
        "uniform int u_ProxyCount;\n" +
        "uniform vec4 u_ProxyPosRad[16];    // xyz = center, w = boundingRadius\n" +
        "uniform vec4 u_ProxyColorMeta[16]; // rgb = albedo, w = float(entityId)\n" +
        "\n" +
        "const float PI = 3.14159265359;\n" +
        "\n" +
        "// Compact 3D procedural value noise for veined marble & surface micro-detail\n" +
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
        "    vec3 zenith = vec3(0.055, 0.14, 0.36);\n" +
        "    vec3 horizon = vec3(0.45, 0.65, 0.88);\n" +
        "    vec3 ground = vec3(0.09, 0.10, 0.13);\n" +
        "    vec3 c = (y >= 0.0) ? mix(horizon, zenith, pow(y, 0.55)) : mix(horizon * 0.45, ground, pow(-y, 0.5));\n" +
        "    float sunAmt = max(dot(rd, u_SunDir), 0.0);\n" +
        "    c += vec3(1.0, 0.74, 0.40) * pow(sunAmt, 10.0) * 0.42;\n" +
        "    c += vec3(1.0, 0.95, 0.84) * pow(sunAmt, 320.0) * 2.8;\n" +
        "    return c;\n" +
        "}\n" +
        "\n" +
        "// MicroShadow™: Analytical soft penumbra shadow ray against proxy spheres (0 VRAM cost!)\n" +
        "float traceSoftShadow(vec3 ro, vec3 rd, int ignoreId) {\n" +
        "    if (u_MicroShadowEnabled == 0) return 1.0;\n" +
        "    float shadow = 1.0;\n" +
        "    for (int i = 0; i < 16; i++) {\n" +
        "        if (i >= u_ProxyCount) break;\n" +
        "        int pid = int(u_ProxyColorMeta[i].w + 0.5);\n" +
        "        if (pid == ignoreId) continue;\n" +
        "        vec3 oc = u_ProxyPosRad[i].xyz - ro;\n" +
        "        float r = u_ProxyPosRad[i].w;\n" +
        "        float proj = dot(oc, rd);\n" +
        "        if (proj <= 0.0) continue;\n" +
        "        float d2 = dot(oc, oc) - proj * proj;\n" +
        "        float r2 = r * r;\n" +
        "        if (d2 < r2) {\n" +
        "            shadow = min(shadow, 0.12);\n" +
        "        } else {\n" +
        "            float penumbra = clamp((sqrt(d2) - r) * 5.5 / max(0.35, proj), 0.0, 1.0);\n" +
        "            shadow = min(shadow, mix(0.16, 1.0, penumbra));\n" +
        "        }\n" +
        "    }\n" +
        "    return shadow;\n" +
        "}\n" +
        "\n" +
        "vec3 evalStudioFloorColor(vec3 p) {\n" +
        "    vec2 g = floor(p.xz * 1.5);\n" +
        "    float chk = mod(g.x + g.y, 2.0);\n" +
        "    vec3 cA = vec3(0.16, 0.18, 0.23);\n" +
        "    vec3 cB = vec3(0.30, 0.34, 0.41);\n" +
        "    vec3 base = mix(cA, cB, chk);\n" +
        "    vec2 gridLine = abs(fract(p.xz * 1.5 - 0.5) - 0.5) / 0.03;\n" +
        "    float line = 1.0 - clamp(min(gridLine.x, gridLine.y), 0.0, 1.0);\n" +
        "    base = mix(base, vec3(0.28, 0.58, 0.92), line * 0.28);\n" +
        "    float radialFade = clamp(1.0 - length(p.xz) / 8.5, 0.0, 1.0);\n" +
        "    float sh = traceSoftShadow(p + vec3(0.0, 0.015, 0.0), u_SunDir, -999);\n" +
        "    vec3 lit = base * (0.35 + 0.75 * max(u_SunDir.y, 0.15) * sh);\n" +
        "    return mix(vec3(0.12, 0.16, 0.24), lit, radialFade);\n" +
        "}\n" +
        "\n" +
        "// LiteRay™: Single-Bounce Analytical GPU Ray Tracer (minimal CPU load <0.05ms!)\n" +
        "vec3 traceLiteRay(vec3 ro, vec3 rd, float rough) {\n" +
        "    vec3 skyCol = evalSkyEnv(rd);\n" +
        "    if (u_LiteRayEnabled == 0) {\n" +
        "        return mix(skyCol, vec3(0.22, 0.28, 0.38), rough * 0.65);\n" +
        "    }\n" +
        "    // HyperOpt™ Lobe Culling: skip secondary intersection checks on very rough matte pixels\n" +
        "    if (u_HyperOptEnabled == 1 && rough > 0.58) {\n" +
        "        return mix(skyCol, vec3(0.22, 0.28, 0.38), 0.55);\n" +
        "    }\n" +
        "\n" +
        "    float bestT = 1e20;\n" +
        "    vec3 hitColor = skyCol;\n" +
        "\n" +
        "    // 1. Intersect dynamic scene proxy spheres\n" +
        "    for (int i = 0; i < 16; i++) {\n" +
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
        "                vec3 hp = ro + rd * t;\n" +
        "                vec3 hn = normalize(hp - center);\n" +
        "                vec3 pAlbedo = u_ProxyColorMeta[i].rgb;\n" +
        "                float ndl = max(dot(hn, u_SunDir), 0.0);\n" +
        "                vec3 hVec = normalize(u_SunDir - rd);\n" +
        "                float spec = pow(max(dot(hn, hVec), 0.0), 48.0);\n" +
        "                hitColor = pAlbedo * (0.28 + 0.85 * ndl) + vec3(1.0, 0.96, 0.9) * spec * 0.55;\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    // 2. Intersect reflective studio floor plane\n" +
        "    if (rd.y < -0.002 && u_CurrentEntityId != -100) {\n" +
        "        float tFloor = (u_FloorY - ro.y) / rd.y;\n" +
        "        if (tFloor > 0.015 && tFloor < bestT && tFloor < 20.0) {\n" +
        "            bestT = tFloor;\n" +
        "            vec3 fp = ro + rd * tFloor;\n" +
        "            hitColor = evalStudioFloorColor(fp);\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    // Roughness cone blur approximation\n" +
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
        "void main() {\n" +
        "    vec3 N = normalize(v_WorldNormal);\n" +
        "    vec3 V = normalize(u_CamPos - v_WorldPos);\n" +
        "    float NdotV = max(dot(N, V), 0.001);\n" +
        "\n" +
        "    vec3 baseColor = u_Albedo;\n" +
        "    float rough = clamp(u_Roughness, 0.02, 1.0);\n" +
        "    float metal = clamp(u_Metallic, 0.0, 1.0);\n" +
        "\n" +
        "    // Procedural 3D Material Patterns\n" +
        "    if (u_PatternType == 1) {\n" +
        "        // Studio Checkerboard Floor\n" +
        "        vec2 g = floor(v_WorldPos.xz * 1.5);\n" +
        "        float chk = mod(g.x + g.y, 2.0);\n" +
        "        baseColor = mix(vec3(0.15, 0.17, 0.22), vec3(0.28, 0.32, 0.39), chk);\n" +
        "        vec2 gridLine = abs(fract(v_WorldPos.xz * 1.5 - 0.5) - 0.5) / 0.028;\n" +
        "        float line = 1.0 - clamp(min(gridLine.x, gridLine.y), 0.0, 1.0);\n" +
        "        baseColor = mix(baseColor, vec3(0.24, 0.56, 0.95), line * 0.34);\n" +
        "        float edgeFade = clamp(1.0 - length(v_WorldPos.xz) / 8.2, 0.0, 1.0);\n" +
        "        rough = mix(0.65, rough, edgeFade);\n" +
        "    } else if (u_PatternType == 2) {\n" +
        "        // 3D Veined Marble\n" +
        "        float n = noise3D(v_LocalPos * 4.2) + 0.5 * noise3D(v_LocalPos * 8.6);\n" +
        "        float vein = abs(sin((v_LocalPos.x + v_LocalPos.y * 0.7) * 7.5 + n * 4.5));\n" +
        "        vein = pow(1.0 - vein, 5.0);\n" +
        "        baseColor = mix(baseColor, vec3(0.18, 0.22, 0.29), clamp(vein, 0.0, 0.85));\n" +
        "    } else if (u_PatternType == 3) {\n" +
        "        // Brushed Metal Micro-grooves\n" +
        "        float groove = sin(v_LocalPos.y * 95.0 + noise3D(v_LocalPos * 18.0) * 2.0) * 0.03;\n" +
        "        rough = clamp(rough + groove, 0.03, 0.45);\n" +
        "    } else if (u_PatternType == 4) {\n" +
        "        // Thin-film Iridescent Hologram\n" +
        "        float phase = NdotV * 6.2831 + u_Time * 1.2;\n" +
        "        vec3 irid = 0.55 + 0.45 * cos(phase + vec3(0.0, 2.094, 4.188));\n" +
        "        baseColor = mix(baseColor, irid, 0.78);\n" +
        "    } else if (u_PatternType == 5) {\n" +
        "        // Cyber Neon Grid\n" +
        "        vec2 cg = abs(fract(v_UV * 12.0 - 0.5) - 0.5) / 0.06;\n" +
        "        float gl = 1.0 - clamp(min(cg.x, cg.y), 0.0, 1.0);\n" +
        "        baseColor = mix(vec3(0.05, 0.08, 0.12), u_Albedo, gl);\n" +
        "    } else if (u_PatternType == 6) {\n" +
        "        // Animated Buoyancy Water Plane\n" +
        "        float w1 = sin(v_WorldPos.x * 4.5 + u_Time * 2.6) * cos(v_WorldPos.z * 4.2 - u_Time * 2.1);\n" +
        "        N = normalize(N + vec3(w1 * 0.09, 0.0, -w1 * 0.09));\n" +
        "    }\n" +
        "\n" +
        "    // Cook-Torrance Direct Sun PBR\n" +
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
        "    vec3 sunRadiance = vec3(2.55, 2.42, 2.25) * shadow;\n" +
        "    vec3 directLo = (kD * baseColor / PI + specDirect) * sunRadiance * NdotL;\n" +
        "\n" +
        "    // LiteRay™ Reflection & Crystal Glass Refraction\n" +
        "    vec3 R = reflect(-V, N);\n" +
        "    vec3 F_env = fresnelSchlickRoughness(NdotV, F0, rough);\n" +
        "    vec3 reflCol = traceLiteRay(v_WorldPos + N * 0.025, R, rough);\n" +
        "\n" +
        "    // NanoGI™ Analytical Hemisphere Bounce + Ground Color Bleeding\n" +
        "    vec3 ambientGI;\n" +
        "    if (u_NanoGIEnabled == 1) {\n" +
        "        float hemi = N.y * 0.5 + 0.5;\n" +
        "        vec3 skyIrr = mix(vec3(0.16, 0.19, 0.25), vec3(0.38, 0.52, 0.78), hemi);\n" +
        "        float floorProx = clamp(1.0 - (v_WorldPos.y - u_FloorY) * 0.55, 0.0, 1.0);\n" +
        "        skyIrr += vec3(0.08, 0.12, 0.18) * floorProx * max(-N.y, 0.0);\n" +
        "        ambientGI = kD * baseColor * skyIrr;\n" +
        "    } else {\n" +
        "        ambientGI = kD * baseColor * vec3(0.20);\n" +
        "    }\n" +
        "\n" +
        "    // Analytical Contact AO near studio floor\n" +
        "    float contactAO = 1.0;\n" +
        "    if (u_CurrentEntityId != -100) {\n" +
        "        float hAbove = max(0.0, v_WorldPos.y - u_FloorY);\n" +
        "        contactAO = mix(0.55, 1.0, clamp(hAbove * 1.8 + N.y * 0.35 + 0.35, 0.0, 1.0));\n" +
        "    }\n" +
        "\n" +
        "    vec3 color;\n" +
        "    if (u_Transmission > 0.05) {\n" +
        "        // Refractive Crystal Glass with subtle chromatic dispersion\n" +
        "        float eta = 1.0 / max(1.05, u_IOR);\n" +
        "        vec3 T_g = refract(-V, N, eta);\n" +
        "        if (length(T_g) < 0.01) T_g = R;\n" +
        "        vec3 refrCol = traceLiteRay(v_WorldPos - N * 0.03, normalize(T_g), rough * 0.5);\n" +
        "        if (u_HyperOptEnabled == 0 && u_LiteRayEnabled == 1) {\n" +
        "            vec3 T_r = refract(-V, N, eta * 0.985);\n" +
        "            vec3 T_b = refract(-V, N, eta * 1.015);\n" +
        "            refrCol.r = traceLiteRay(v_WorldPos - N * 0.03, normalize(T_r), rough * 0.5).r;\n" +
        "            refrCol.b = traceLiteRay(v_WorldPos - N * 0.03, normalize(T_b), rough * 0.5).b;\n" +
        "        }\n" +
        "        vec3 glassFresnel = vec3(0.05) + 0.95 * pow(clamp(1.0 - NdotV, 0.0, 1.0), 4.2);\n" +
        "        color = mix(refrCol * baseColor, reflCol, glassFresnel) + specDirect * sunRadiance * NdotL;\n" +
        "    } else {\n" +
        "        vec3 specIBL = reflCol * F_env;\n" +
        "        if (u_Clearcoat > 0.01 && (u_HyperOptEnabled == 0 || NdotV > 0.25)) {\n" +
        "            float ccF = 0.04 + 0.96 * pow(1.0 - NdotV, 5.0);\n" +
        "            specIBL += reflCol * ccF * u_Clearcoat * 0.28;\n" +
        "        }\n" +
        "        color = (ambientGI + specIBL) * contactAO + directLo;\n" +
        "    }\n" +
        "\n" +
        "    color += u_Emissive;\n" +
        "\n" +
        "    // Subtle atmospheric horizon fog on distant floor\n" +
        "    float camDist = length(v_WorldPos - u_CamPos);\n" +
        "    float fog = clamp((camDist - 7.5) / 9.0, 0.0, 1.0);\n" +
        "    color = mix(color, evalSkyEnv(normalize(v_WorldPos - u_CamPos)), fog * 0.65);\n" +
        "\n" +
        "    float alpha = (u_PatternType == 6) ? 0.58 : 1.0;\n" +
        "    fragColor = vec4(max(color, vec3(0.0)), alpha);\n" +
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

    /**
     * HyperOpt™ Contrast Adaptive Sharpening (CAS) + ACES Filmic Tone Mapping + sRGB Gamma.
     * Reconstructs crisp detail from dynamic-resolution FBO buffers at ultra-low GPU cost.
     */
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
        "    float a = 2.51;\n" +
        "    float b = 0.03;\n" +
        "    float c = 2.43;\n" +
        "    float d = 0.59;\n" +
        "    float e = 0.14;\n" +
        "    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);\n" +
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
        "    // Subtle studio vignette\n" +
        "    vec2 d = v_UV - 0.5;\n" +
        "    c *= 1.0 - dot(d, d) * 0.22;\n" +
        "    c = acesFilmic(c);\n" +
        "    c = pow(c, vec3(1.0 / 2.2));\n" +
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
