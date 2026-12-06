#define UNICODE
#define _UNICODE
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <windows.h>
#include <windowsx.h>
#include <mmsystem.h>
#include <intrin.h>
#include <psapi.h>

#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cwchar>
#include <algorithm>
#include <vector>
#include <string>

#include "gl_loader.hpp"
#include "opengl_gpu_timer.hpp"
#include "frame_statistics.hpp"
#include "profiler_report.hpp"
#include "glass_sort.hpp"
#include "bench_shaders.hpp"

// Force NVIDIA Optimus & AMD SmartShift laptops to select the discrete high-performance GPU!
extern "C" {
    __declspec(dllexport) DWORD NvOptimusEnablement = 0x00000001;
    __declspec(dllexport) int AmdPowerXpressRequestHighPerformance = 1;
}

static constexpr float PI_F = 3.14159265358979323846f;

#include "meshes_and_audio.hpp"
#ifdef ASTRA_PROJECT_BUILD
#include "project_texture_wic.hpp"
#include "../engine/native/project_sphere_physics.hpp"
static GLuint projectTextures[ASTRA_PROJECT_MESH_COUNT > 0 ? ASTRA_PROJECT_MESH_COUNT : 1]{};
static float projectWorld[ASTRA_PROJECT_COUNT > 0 ? ASTRA_PROJECT_COUNT : 1][16];
static double projectTime = 0.0;
static AstraProjectSpherePhysics projectPhysics;
#ifdef ASTRA_PROJECT_SCRIPT_RUNTIME
#include "../engine/native/script_physics_query.hpp"
static AstraProjectScriptScene projectScriptScene;
static uint32_t reportedScriptFailures=0;
static const wchar_t* projectScriptStatus(astra_script::Status status) {
    switch(status) {
        case astra_script::Status::Interrupted:return L"execution limit";
        case astra_script::Status::ScriptError:return L"script error";
        case astra_script::Status::InvalidInput:return L"invalid input";
        case astra_script::Status::NotReady:return L"not ready";
        default:return L"unknown error";
    }
}
#endif
static MeshGL projectMeshes[ASTRA_PROJECT_MESH_COUNT > 0 ? ASTRA_PROJECT_MESH_COUNT : 1];
static MeshGL projectPrimitives[6];
#endif


// Current render-thread CPU time (kernel + user), not GPU or total process time.
static bool readRenderThreadCpuMs(double& result) {
    FILETIME created{},exited{},kernel{},user{};
    if (!GetThreadTimes(GetCurrentThread(), &created, &exited, &kernel, &user)) return false;
    ULARGE_INTEGER k{},u{};
    k.LowPart=kernel.dwLowDateTime; k.HighPart=kernel.dwHighDateTime;
    u.LowPart=user.dwLowDateTime; u.HighPart=user.dwHighDateTime;
    result=(double)(k.QuadPart+u.QuadPart)/10000.0;
    return true;
}

static inline float halton(int index, int base) {
    float f = 1.0f, r = 0.0f;
    int i = index;
    while (i > 0) {
        f /= (float)base;
        r += f * (float)(i % base);
        i /= base;
    }
    return r;
}

// ============================================================================
// Hardware Detection & Multi-Threaded CPU FluxPhys™ Benchmark
// ============================================================================
struct HardwareSpecs {
    char cpuName[128] = "x86_64 Processor";
    int cpuThreads = 4;
    double ramGB = 8.0;
    char gpuName[128] = "OpenGL 3.3 GPU";
    char gpuVendor[64] = "";
    char glVersion[64] = "";
    int vramMB = 0;
    double cpuScore = 0.0;     // Multi-thread FluxPhys + Matrix SIMD score
    double cpuGflops = 0.0;
};

static void detectCPUAndRAM(HardwareSpecs& hw) {
    int cpuInfo[4] = {0};
    __cpuid(cpuInfo, 0x80000000);
    unsigned int nExIds = (unsigned int)cpuInfo[0];
    if (nExIds >= 0x80000004) {
        char brand[64] = {0};
        __cpuid((int*)(brand + 0),  0x80000002);
        __cpuid((int*)(brand + 16), 0x80000003);
        __cpuid((int*)(brand + 32), 0x80000004);
        const char* p = brand;
        while (*p == ' ') ++p;
        std::snprintf(hw.cpuName, sizeof(hw.cpuName), "%s", p);
    }
    SYSTEM_INFO si{};
    GetSystemInfo(&si);
    hw.cpuThreads = std::max(1, (int)si.dwNumberOfProcessors);

    MEMORYSTATUSEX ms{};
    ms.dwLength = sizeof(ms);
    if (GlobalMemoryStatusEx(&ms)) {
        hw.ramGB = (double)ms.ullTotalPhys / (1024.0 * 1024.0 * 1024.0);
    }
}

struct CpuBenchWorkerArg {
    int threadIdx;
    int iterations;
    double sink;
};

static DWORD WINAPI cpuBenchWorkerProc(LPVOID param) {
    CpuBenchWorkerArg* arg = (CpuBenchWorkerArg*)param;
    // Simulate FluxPhys™ 3D rigid-body aerodynamic + Magnus + 4x4 matrix transforms
    Vec3 pos(1.2f + arg->threadIdx * 0.1f, 4.5f, -2.1f);
    Vec3 vel(6.4f, 2.2f, -3.8f);
    Vec3 omega(0.7f, 2.4f, -1.1f);
    Mat4 m = Mat4::trs(pos, omega * 0.1f, Vec3(1.0f, 1.0f, 1.0f));
    const float dt = 0.0016f;
    for (int i = 0; i < arg->iterations; ++i) {
        Vec3 rel = vel - Vec3(3.5f, 0.0f, -1.2f);
        float sp = std::sqrt(rel.x * rel.x + rel.y * rel.y + rel.z * rel.z + 1e-5f);
        Vec3 drag = rel * (-0.28f * sp);
        Vec3 magnus = cross3(omega, rel) * 0.045f;
        Vec3 acc = Vec3(0.0f, -9.81f, 0.0f) + drag + magnus;
        vel = vel + acc * dt;
        pos = pos + vel * dt;
        if (pos.y < -1.2f) { pos.y = -1.2f; vel.y = -vel.y * 0.78f; }
        // 4x4 transform accumulation (~64 FLOPs)
        float nx = m.m[0] * pos.x + m.m[4] * pos.y + m.m[8] * pos.z + m.m[12];
        float ny = m.m[1] * pos.x + m.m[5] * pos.y + m.m[9] * pos.z + m.m[13];
        m.m[12] = (nx - pos.x) * 0.001f;
        m.m[13] = (ny - pos.y) * 0.001f;
    }
    arg->sink = (double)(pos.x + pos.y + pos.z + m.m[12]);
    return 0;
}

static void runMultiCoreCpuBenchmark(HardwareSpecs& hw) {
    LARGE_INTEGER freq{}, t0{}, t1{};
    QueryPerformanceFrequency(&freq);
    int nThreads = std::min(64, std::max(1, hw.cpuThreads));
    const int itersPerThread = 420000; // ~120 FLOPs/iter -> fast ~60-180ms burst across all cores!

    std::vector<HANDLE> handles(nThreads);
    std::vector<CpuBenchWorkerArg> args(nThreads);
    QueryPerformanceCounter(&t0);
    for (int i = 0; i < nThreads; ++i) {
        args[i].threadIdx = i;
        args[i].iterations = itersPerThread;
        args[i].sink = 0.0;
        handles[i] = CreateThread(nullptr, 0, cpuBenchWorkerProc, &args[i], 0, nullptr);
    }
    WaitForMultipleObjects(nThreads, handles.data(), TRUE, INFINITE);
    QueryPerformanceCounter(&t1);
    for (int i = 0; i < nThreads; ++i) {
        if (handles[i]) CloseHandle(handles[i]);
    }
    double sec = std::max(1e-5, (double)(t1.QuadPart - t0.QuadPart) / (double)freq.QuadPart);
    double totalFlops = (double)nThreads * (double)itersPerThread * 112.0;
    hw.cpuGflops = (totalFlops / sec) / 1e9;
    hw.cpuScore = std::round(hw.cpuGflops * 85.0);
}

// ============================================================================
// OpenGL Shader & Procedural Mesh / Texture Builders
// ============================================================================
struct GLProgram {
    GLuint id = 0;
    bool compile(const char* vsSrc, const char* fsSrc, char* errBuf, size_t errCap) {
        auto compOne = [&](GLenum type, const char* src) -> GLuint {
            GLuint s = glfn::CreateShader(type);
            glfn::ShaderSource(s, 1, &src, nullptr);
            glfn::CompileShader(s);
            GLint ok = 0;
            glfn::GetShaderiv(s, GL_COMPILE_STATUS, &ok);
            if (!ok) {
                if (errBuf && errCap > 0) glfn::GetShaderInfoLog(s, (GLsizei)errCap, nullptr, errBuf);
                glfn::DeleteShader(s);
                return 0;
            }
            return s;
        };
        GLuint vs = compOne(GL_VERTEX_SHADER, vsSrc);
        if (!vs) return false;
        GLuint fs = compOne(GL_FRAGMENT_SHADER, fsSrc);
        if (!fs) { glfn::DeleteShader(vs); return false; }

        id = glfn::CreateProgram();
        glfn::AttachShader(id, vs);
        glfn::AttachShader(id, fs);
        glfn::LinkProgram(id);
        glfn::DeleteShader(vs);
        glfn::DeleteShader(fs);
        GLint linked = 0;
        glfn::GetProgramiv(id, GL_LINK_STATUS, &linked);
        if (!linked) {
            if (errBuf && errCap > 0) glfn::GetProgramInfoLog(id, (GLsizei)errCap, nullptr, errBuf);
            glfn::DeleteProgram(id);
            id = 0;
            return false;
        }
        return true;
    }
    void use() const { glfn::UseProgram(id); }
    GLint loc(const char* name) const { return glfn::GetUniformLocation(id, name); }
    void setInt(const char* n, int v) const { glfn::Uniform1i(loc(n), v); }
    void setFloat(const char* n, float v) const { glfn::Uniform1f(loc(n), v); }
    void setVec2(const char* n, float x, float y) const { glfn::Uniform2f(loc(n), x, y); }
    void setVec3(const char* n, float x, float y, float z) const { glfn::Uniform3f(loc(n), x, y, z); }
    void setVec4(const char* n, float x, float y, float z, float w) const { glfn::Uniform4f(loc(n), x, y, z, w); }
    void setMat4(const char* n, const Mat4& m) const { glfn::UniformMatrix4fv(loc(n), 1, GL_FALSE, m.m); }
};

static GLuint createAstraTexCarbon4K() {
    const int S = 1024;
    std::vector<uint8_t> data((size_t)S * S * 4);
    for (int y = 0; y < S; ++y) {
        for (int x = 0; x < S; ++x) {
            int cx = (x / 8) & 3;
            int cy = (y / 8) & 3;
            bool diag = ((cx + cy) & 1) == 0;
            float fx = (x & 7) / 7.0f;
            float fy = (y & 7) / 7.0f;
            float arch = std::sin((diag ? fx : fy) * PI_F);
            float base = diag ? (38.0f + 58.0f * arch) : (22.0f + 42.0f * arch);
            // Subtle Damascus / titanium metallic sheen wave
            float wave = 0.5f + 0.5f * std::sin(x * 0.045f + std::sin(y * 0.035f) * 3.2f);
            uint8_t r = (uint8_t)std::min(255.0f, base + wave * 28.0f);
            uint8_t g = (uint8_t)std::min(255.0f, base + wave * 34.0f + 4.0f);
            uint8_t b = (uint8_t)std::min(255.0f, base + wave * 44.0f + 10.0f);
            uint8_t h = (uint8_t)std::min(255.0f, 90.0f + arch * 155.0f);
            size_t idx = ((size_t)y * S + x) * 4;
            data[idx + 0] = r;
            data[idx + 1] = g;
            data[idx + 2] = b;
            data[idx + 3] = h;
        }
    }
    GLuint tex = 0;
    glGenTextures(1, &tex);
    glBindTexture(GL_TEXTURE_2D, tex);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, S, S, 0, GL_RGBA, GL_UNSIGNED_BYTE, data.data());
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_REPEAT);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_REPEAT);
    glfn::GenerateMipmap(GL_TEXTURE_2D);
    return tex;
}

// ============================================================================
// Scene Entities, Traffic, Dynamic Rigid Bodies & AstraVFX™ Explosions
// ============================================================================
struct Building {
    Vec3 pos, scale, color;
};

struct TrafficCar {
    bool alongX;
    float laneCoord;
    float posAlong;
    float speed;
    float y;
    Vec3 scale;
    Vec3 color;
};

struct RigidBody {
    Vec3 pos, vel, rot, omega;
    float radius;
    Vec3 color;
    int shape; // 0 = sphere, 1 = cube
    float metallic, roughness;
};

struct VfxParticle {
    bool active = false;
    int kind = 0; // 0=smoke, 1=fire/spark, 2=shockwave
    Vec3 pos, vel;
    float size = 0.4f, endSize = 1.6f;
    float life = 0.0f, maxLife = 1.0f;
    Vec3 col;
    float phase = 0.0f;
};

// ============================================================================
// Upscaler Presets & 6-Stage PC Benchmark Controller
// ============================================================================
struct UpscalerPreset {
    const wchar_t* labelW;
    const char* labelUtf8;
    int dlssGen; // 0=Native, 15=DLSS 1.5, 20=DLSS 2.0
    float scale;
    float sharpness;
    float temporalBlend;
};

static const UpscalerPreset kUpscalers[5] = {
    { L"Native 100%",        "Native 100%",               20, 1.00f, 0.16f, 0.12f },
    { L"DLSS 2.0 Qual 75%",  "Astra DLSS 2.0 Quality 75%",20, 0.75f, 0.58f, 0.18f },
    { L"DLSS 2.0 Perf 54%",  "Astra DLSS 2.0 Perf 54%",   20, 0.54f, 0.74f, 0.22f },
    { L"DLSS 1.5 Qual 60%",  "Astra DLSS 1.5 Quality 60%",15, 0.60f, 0.70f, 0.17f },
    { L"DLSS 1.5 Ultra 34%", "Astra DLSS 1.5 Ultra 34%",  15, 0.34f, 0.88f, 0.22f }
};

struct BenchStageDef {
    const wchar_t* titleW;
    const char* titleUtf8;
    int upscalerIdx;
    int heroMat;       // 0=Mirror, 1=Snell Glass, 2=Diamond, 3=Gold
    int trafficCount;
    int rigidBodyCount;
    bool waterOn;
    bool useTex4K;
    bool autoExplosions;
};

static const BenchStageDef kBenchStages[6] = {
    { L"1/6 Native 100% HDR + Зеркало LiteRay™",        "1/6 Native 100% HDR + Mirror LiteRay",     0, 0, 140,  30, false, false, false },
    { L"2/6 Astra DLSS 2.0 Quality (75% Bicubic TAAU)", "2/6 Astra DLSS 2.0 Quality (75% TAAU)",    1, 0, 140,  30, false, false, false },
    { L"3/6 Astra DLSS 1.5 Quality (60% Fast-CAS)",     "3/6 Astra DLSS 1.5 Quality (60% Fast-CAS)",3, 0, 140,  30, false, false, false },
    { L"4/6 Стекло Снеллиуса + 3D-Вода + 4K AstraTex",  "4/6 Snell Glass + 3D Water + 4K AstraTex", 1, 1, 160,  50, true,  true,  false },
    { L"5/6 Экстрим Взрывы AstraVFX™ + 320 Машин",      "5/6 Extreme AstraVFX Explosions + 320 Cars",1, 0, 320,  90, false, true,  true  },
    { L"6/6 Стресс Физики FluxPhys™ (500 3D-Тел)",      "6/6 FluxPhys Stress Test (500 3D Bodies)", 1, 3, 280, 500, true,  true,  true  }
};

struct StageResult {
    bool completed = false;
    double avgFps = 0.0;
    double low1Fps = 0.0;
    double low01Fps = 0.0;
    double avgMs = 0.0;
    int frames = 0;
};

// ============================================================================
// Offscreen HDR FBO Pair + Backdrop Refraction Texture
// ============================================================================
struct HdrPipelineFBO {
    int w = 0, h = 0;
    GLuint fbos[2] = {0, 0};
    GLuint colorTex[2] = {0, 0};
    GLuint depthRb = 0;
    GLuint backdropTex = 0;

    void destroy() {
        if (fbos[0]) glfn::DeleteFramebuffers(2, fbos);
        if (colorTex[0]) glDeleteTextures(2, colorTex);
        if (backdropTex) glDeleteTextures(1, &backdropTex);
        if (depthRb) glfn::DeleteRenderbuffers(1, &depthRb);
        fbos[0] = fbos[1] = colorTex[0] = colorTex[1] = backdropTex = depthRb = 0;
        w = h = 0;
    }

    void ensureSize(int targetW, int targetH) {
        int qw = std::max(64, (targetW + 15) & ~15);
        int qh = std::max(64, (targetH + 15) & ~15);
        if (qw == w && qh == h && fbos[0] != 0) return;
        destroy();
        w = qw; h = qh;

        glfn::GenRenderbuffers(1, &depthRb);
        glfn::BindRenderbuffer(GL_RENDERBUFFER, depthRb);
        glfn::RenderbufferStorage(GL_RENDERBUFFER, GL_DEPTH_COMPONENT24, w, h);

        glfn::GenFramebuffers(2, fbos);
        glGenTextures(2, colorTex);

        for (int i = 0; i < 2; ++i) {
            glBindTexture(GL_TEXTURE_2D, colorTex[i]);
            glTexImage2D(GL_TEXTURE_2D, 0, GL_R11F_G11F_B10F, w, h, 0, GL_RGB, GL_UNSIGNED_INT_10F_11F_11F_REV, nullptr);
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);

            glfn::BindFramebuffer(GL_FRAMEBUFFER, fbos[i]);
            glfn::FramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, colorTex[i], 0);
            glfn::FramebufferRenderbuffer(GL_FRAMEBUFFER, GL_DEPTH_ATTACHMENT, GL_RENDERBUFFER, depthRb);
            if (glfn::CheckFramebufferStatus(GL_FRAMEBUFFER) != GL_FRAMEBUFFER_COMPLETE) {
                glBindTexture(GL_TEXTURE_2D, colorTex[i]);
                glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA16F, w, h, 0, GL_RGBA, GL_HALF_FLOAT, nullptr);
                glfn::FramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, colorTex[i], 0);
            }
        }

        glGenTextures(1, &backdropTex);
        glBindTexture(GL_TEXTURE_2D, backdropTex);
        glTexImage2D(GL_TEXTURE_2D, 0, GL_RGB, w, h, 0, GL_RGB, GL_UNSIGNED_BYTE, nullptr);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);

        glfn::BindFramebuffer(GL_FRAMEBUFFER, 0);
    }
};

// ============================================================================
// Crisp Win32 GDI ClearType -> OpenGL RGBA HUD Overlay Engine
// ============================================================================
struct HudButton {
    int id;
    RECT rc;
    std::wstring label;
    bool active;
    bool accent; // Highlighted benchmark CTA button
};

struct HudOverlay {
    int w = 0, h = 0;
    std::vector<uint32_t> pixels; // GL_RGBA (R,G,B,A bytes -> 0xAABBGGRR in little-endian uint32_t)
    GLuint tex = 0;

    // Small reusable GDI text rasterizer surface (1024 x 48)
    HDC memDC = nullptr;
    HBITMAP dib = nullptr;
    uint32_t* dibBits = nullptr;
    HFONT fontSmall = nullptr;
    HFONT fontMed = nullptr;
    HFONT fontBig = nullptr;
    HFONT fontTitle = nullptr;
    static constexpr int TEXT_W = 1024;
    static constexpr int TEXT_H = 48;

    void initGDI() {
        HDC screenDC = GetDC(nullptr);
        memDC = CreateCompatibleDC(screenDC);
        BITMAPINFO bmi{};
        bmi.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
        bmi.bmiHeader.biWidth = TEXT_W;
        bmi.bmiHeader.biHeight = -TEXT_H; // top-down
        bmi.bmiHeader.biPlanes = 1;
        bmi.bmiHeader.biBitCount = 32;
        bmi.bmiHeader.biCompression = BI_RGB;
        dib = CreateDIBSection(memDC, &bmi, DIB_RGB_COLORS, (void**)&dibBits, nullptr, 0);
        SelectObject(memDC, dib);
        SetBkMode(memDC, TRANSPARENT);
        SetTextColor(memDC, RGB(255, 255, 255));

        fontSmall = CreateFontW(-13, 0, 0, 0, FW_SEMIBOLD, FALSE, FALSE, FALSE, DEFAULT_CHARSET,
                                OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, ANTIALIASED_QUALITY, DEFAULT_PITCH, L"Segoe UI");
        fontMed   = CreateFontW(-15, 0, 0, 0, FW_BOLD,     FALSE, FALSE, FALSE, DEFAULT_CHARSET,
                                OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, ANTIALIASED_QUALITY, DEFAULT_PITCH, L"Segoe UI");
        fontTitle = CreateFontW(-19, 0, 0, 0, FW_EXTRABOLD,FALSE, FALSE, FALSE, DEFAULT_CHARSET,
                                OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, ANTIALIASED_QUALITY, DEFAULT_PITCH, L"Segoe UI");
        fontBig   = CreateFontW(-32, 0, 0, 0, FW_HEAVY,    FALSE, FALSE, FALSE, DEFAULT_CHARSET,
                                OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, ANTIALIASED_QUALITY, DEFAULT_PITCH, L"Consolas");
        ReleaseDC(nullptr, screenDC);

        glGenTextures(1, &tex);
        glBindTexture(GL_TEXTURE_2D, tex);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
    }

    void ensureSize(int nw, int nh) {
        if (nw <= 0 || nh <= 0) return;
        if (nw == w && nh == h) return;
        w = nw; h = nh;
        pixels.assign((size_t)w * h, 0u);
        glBindTexture(GL_TEXTURE_2D, tex);
        glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, w, h, 0, GL_RGBA, GL_UNSIGNED_BYTE, pixels.data());
    }

    void clear() {
        std::fill(pixels.begin(), pixels.end(), 0u);
    }

    static inline uint32_t packRGBA(uint8_t r, uint8_t g, uint8_t b, uint8_t a) {
        return ((uint32_t)a << 24) | ((uint32_t)b << 16) | ((uint32_t)g << 8) | (uint32_t)r;
    }

    inline void blendPixel(int x, int y, uint8_t r, uint8_t g, uint8_t b, uint8_t a) {
        if ((unsigned)x >= (unsigned)w || (unsigned)y >= (unsigned)h || a == 0) return;
        uint32_t& dst = pixels[(size_t)y * w + x];
        if (a == 255 || dst == 0) {
            dst = packRGBA(r, g, b, a);
            return;
        }
        uint8_t dr = dst & 0xFF;
        uint8_t dg = (dst >> 8) & 0xFF;
        uint8_t db = (dst >> 16) & 0xFF;
        uint8_t da = (dst >> 24) & 0xFF;
        uint32_t invA = 255 - a;
        uint8_t nr = (uint8_t)((r * a + dr * invA) / 255);
        uint8_t ng = (uint8_t)((g * a + dg * invA) / 255);
        uint8_t nb = (uint8_t)((b * a + db * invA) / 255);
        uint8_t na = (uint8_t)std::min(255u, (uint32_t)a + (da * invA) / 255);
        dst = packRGBA(nr, ng, nb, na);
    }

    void fillRect(int x0, int y0, int x1, int y1, uint8_t r, uint8_t g, uint8_t b, uint8_t a) {
        int sx = std::max(0, x0), sy = std::max(0, y0);
        int ex = std::min(w, x1), ey = std::min(h, y1);
        for (int y = sy; y < ey; ++y) {
            for (int x = sx; x < ex; ++x) blendPixel(x, y, r, g, b, a);
        }
    }

    void strokeRect(int x0, int y0, int x1, int y1, uint8_t r, uint8_t g, uint8_t b, uint8_t a) {
        fillRect(x0, y0, x1, y0 + 1, r, g, b, a);
        fillRect(x0, y1 - 1, x1, y1, r, g, b, a);
        fillRect(x0, y0, x0 + 1, y1, r, g, b, a);
        fillRect(x1 - 1, y0, x1, y1, r, g, b, a);
    }

    void drawText(int x, int y, const wchar_t* str, HFONT font, uint8_t r, uint8_t g, uint8_t b, bool centerInRectW = false, int rectW = 0) {
        if (!str || !*str || !memDC || !dibBits) return;
        int len = (int)std::wcslen(str);
        SelectObject(memDC, font);
        SIZE sz{};
        GetTextExtentPoint32W(memDC, str, len, &sz);
        int tw = std::min(TEXT_W, (int)sz.cx + 4);
        int th = std::min(TEXT_H, (int)sz.cy + 2);
        if (tw <= 0 || th <= 0) return;

        for (int py = 0; py < th; ++py) {
            std::memset(dibBits + py * TEXT_W, 0, (size_t)tw * sizeof(uint32_t));
        }
        TextOutW(memDC, 0, 0, str, len);
        GdiFlush();

        int drawX = centerInRectW ? (x + std::max(0, (rectW - (int)sz.cx) / 2)) : x;
        int drawY = centerInRectW ? (y - sz.cy / 2) : y;

        for (int py = 0; py < th; ++py) {
            const uint32_t* srcRow = dibBits + py * TEXT_W;
            for (int px = 0; px < tw; ++px) {
                uint32_t p = srcRow[px];
                uint32_t cov = (((p >> 16) & 0xFF) + ((p >> 8) & 0xFF) * 2 + (p & 0xFF)) >> 2;
                if (cov > 4 && (!centerInRectW || drawX + px < x + rectW - 2)) {
                    blendPixel(drawX + px, drawY + py, r, g, b, (uint8_t)std::min(255u, cov));
                }
            }
        }
    }

    void uploadToGL() {
        glBindTexture(GL_TEXTURE_2D, tex);
        glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, w, h, GL_RGBA, GL_UNSIGNED_BYTE, pixels.data());
    }
};

// ============================================================================
// Main Benchmark Application State
// ============================================================================
enum ButtonID {
    BTN_START_BENCH = 1,
    BTN_SR_NATIVE,
    BTN_SR_DLSS20_Q,
    BTN_SR_DLSS20_P,
    BTN_SR_DLSS15_Q,
    BTN_SR_DLSS15_U,
    BTN_MAT_MIRROR,
    BTN_MAT_GLASS,
    BTN_MAT_GOLD,
    BTN_WATER,
    BTN_EXPLODE,
    BTN_LOAD_CYCLE,
    BTN_VSYNC,
    BTN_SAVE_REPORT,
    BTN_CLOSE_MODAL
};

struct BenchmarkApp {
    HWND hwnd = nullptr;
    HDC hdc = nullptr;
    HGLRC hglrc = nullptr;
    int winW = 1360, winH = 800;
    bool running = true;
    bool isFullscreen = false;
    WINDOWPLACEMENT wpPrev{ sizeof(WINDOWPLACEMENT) };

    HardwareSpecs hw;
    GLProgram skyProg, pbrProg, waterProg, vfxProg, postProg, hudProg;
    GLuint emptyVao = 0;
    GLuint vfxVao = 0, vfxVbo = 0;
    GLuint carbonTex4K = 0;
    MeshGL boxMesh, sphereMesh, knotMesh, floorMesh, waterMesh;
    MeshGL heroMeshes[9], importedMesh;
    ProceduralAudioEngine audio;
    int tab = 0, heroShape = 2, map = 0, timeMode = 0, texPreset = 0, texTier = 1, panelScroll = 0;
    bool imported = false, slow = false, blackHole = false, cannon = false, wire = false, screenshot = false, fly = false, meteorStorm = false;
    struct Meteor { Vec3 pos, vel; };
    std::vector<Meteor> meteors;
    float meteorTimer = 0.0f;
    float heroScale = 1.0f;
    int shotCursor = 0;
    Vec3 cameraTarget = Vec3(0, 0.25f, 0);

    HdrPipelineFBO fbo;
    HudOverlay hud;

    // Scene state
    std::vector<Building> buildings;
    std::vector<TrafficCar> cars;
    std::vector<RigidBody> bodies;
    std::vector<VfxParticle> particles;
    std::vector<float> vfxSmokeVerts, vfxAddVerts;

    int activeUpscaler = 1; // Default: Astra DLSS 2.0 Quality (75%)
    int heroMaterial = 0;   // 0=Mirror, 1=Snell Glass, 3=Gold
    int activeTrafficCount = 0;
    int activeBodyCount = 0;
    bool waterEnabled = false;
    bool useTex4K = false;
    bool autoExplosions = false;
    bool vsyncEnabled = false;

    // Camera & Jitter
    float camYaw = 0.65f, camPitch = 0.34f, camDist = 8.4f;
    float prevYaw = 0.65f, prevPitch = 0.34f;
    bool draggingLMB = false;
    POINT lastMouse{0, 0};
    int hoverBtnId = 0;
    std::vector<HudButton> buttons;

    int frameIndex = 0;
    int pingIdx = 0;
    bool hasHistory = false;
    float prevJitterUVX = 0.0f, prevJitterUVY = 0.0f;

    // Explosions & Trauma
    Vec3 flashPos = Vec3(0, 1.5f, 0);
    Vec3 flashCol = Vec3(1.0f, 0.72f, 0.35f);
    float flashIntensity = 0.0f;
    float flashRadius = 10.0f;
    float camShake = 0.0f;
    float autoExplodeTimer = 0.0f;

    // Telemetry & 6-Stage Benchmark
    float simTime = 0.0f;
    double liveFps = -1.0;
    double liveLow1Fps = 0.0;
    double liveMs = 0.0;
    OpenGLGpuQueryBackend gpuQueryBackend;
    AsyncGpuTimer<OpenGLGpuQueryBackend> gpuTimer;
    double gpuRenderMs = -1.0;
    double renderThreadCpuMs = -1.0;
    double frameWorkWallMs = -1.0;
    double processWorkingSetMiB = -1.0;
    double projectPhysicsWallMs = -1.0;
    double demoPhysicsWallMs = -1.0;
    int lastDrawCalls = 0;
    int lastTriangles = 0;
    bool hasRenderedProfile = false;
    float hudRefreshAccum = 1.0f;
    std::wstring statusToast;
    float toastTimer = 0.0f;

    static constexpr int GRAPH_LEN = 180;
    float frameMsRing[GRAPH_LEN] = {0};
    int ringHead = 0;
    int ringCount = 0;

    bool benchRunning = false;
    bool showResultsModal = false;
    bool autoExitAfterBench = false;
    int benchStage = 0;
    double stageElapsed = 0.0;
    static constexpr double STAGE_WARMUP_SEC = 0.45;
    static constexpr double STAGE_MEASURE_SEC = 4.55; // 5.0s total per stage -> 30s full benchmark!
    std::vector<double> stageFrameTimes;
    StageResult results[6];
    int totalAstraMarkScore = 0;
    int gpuSubScore = 0;

    void initWorld() {
        buildings.clear();
        const float coords[6] = { -25.0f, -15.0f, -5.2f, 5.2f, 15.0f, 25.0f };
        uint32_t seed = 1337u;
        auto rnd = [&]() -> float {
            seed = seed * 1664525u + 1013904223u;
            return (float)((seed >> 8) & 0xFFFF) / 65535.0f;
        };
        for (int ix = 0; ix < 6; ++ix) {
            for (int iz = 0; iz < 6; ++iz) {
                if (std::fabs(coords[ix]) < 7.0f && std::fabs(coords[iz]) < 7.0f) continue;
                float h = 4.5f + rnd() * 14.5f;
                float w = 2.4f + rnd() * 1.4f;
                float d = 2.4f + rnd() * 1.4f;
                Building b;
                b.pos = Vec3(coords[ix], -1.2f + h * 0.5f, coords[iz]);
                b.scale = Vec3(w, h, d);
                float tint = 0.22f + rnd() * 0.22f;
                b.color = Vec3(tint * 0.92f, tint * 0.96f, tint * 1.06f);
                buildings.push_back(b);
            }
        }

        cars.resize(360);
        const float lanes[6] = { -19.5f, -10.5f, 0.0f, 10.5f, 19.5f, -19.5f };
        for (int i = 0; i < (int)cars.size(); ++i) {
            TrafficCar& c = cars[i];
            c.alongX = (i & 1) == 0;
            float lane = lanes[i % 5] + ((i % 2 == 0) ? 0.65f : -0.65f);
            if (std::fabs(lane) < 2.2f) lane = (i % 2 == 0) ? 10.5f + 0.65f : -10.5f - 0.65f;
            c.laneCoord = lane;
            c.posAlong = -34.0f + rnd() * 68.0f;
            c.speed = (6.5f + rnd() * 11.0f) * ((i % 4 < 2) ? 1.0f : -1.0f);
            c.y = (i % 9 == 0) ? (2.5f + rnd() * 5.0f) : -0.96f; // Occasional aerial drone!
            c.scale = (i % 7 == 0) ? Vec3(1.55f, 0.55f, 0.72f) : Vec3(0.95f, 0.36f, 0.52f);
            int pal = i % 5;
            if (pal == 0) c.color = Vec3(0.88f, 0.16f, 0.14f);
            else if (pal == 1) c.color = Vec3(0.14f, 0.52f, 0.92f);
            else if (pal == 2) c.color = Vec3(0.94f, 0.72f, 0.14f);
            else if (pal == 3) c.color = Vec3(0.88f, 0.90f, 0.94f);
            else c.color = Vec3(0.14f, 0.78f, 0.55f);
        }

        bodies.resize(500);
        respawnBodies(500);

        particles.resize(640);
    }

    void respawnBodies(int count) {
        uint32_t seed = 9001u;
        auto rnd = [&]() -> float {
            seed = seed * 1664525u + 1013904223u;
            return (float)((seed >> 8) & 0xFFFF) / 65535.0f;
        };
        for (int i = 0; i < count && i < (int)bodies.size(); ++i) {
            RigidBody& rb = bodies[i];
            float ang = i * 0.43f;
            float dist = 2.4f + (i % 25) * 0.52f;
            rb.pos = Vec3(std::cos(ang) * dist, 0.5f + (i / 25) * 0.65f, std::sin(ang) * dist);
            rb.vel = Vec3((rnd() - 0.5f) * 3.0f, rnd() * 2.0f, (rnd() - 0.5f) * 3.0f);
            rb.rot = Vec3(rnd() * 3.0f, rnd() * 3.0f, 0.0f);
            rb.omega = Vec3((rnd() - 0.5f) * 3.5f, (rnd() - 0.5f) * 3.5f, (rnd() - 0.5f) * 3.5f);
            rb.radius = 0.24f + (i % 4) * 0.06f;
            rb.shape = i & 1;
            rb.metallic = (i % 3 == 0) ? 0.92f : 0.12f;
            rb.roughness = (i % 3 == 0) ? 0.12f : 0.38f;
            float h = (float)(i % 12) / 12.0f;
            rb.color = Vec3(
                0.55f + 0.42f * std::cos(6.28318f * (h + 0.0f)),
                0.55f + 0.42f * std::cos(6.28318f * (h + 0.33f)),
                0.55f + 0.42f * std::cos(6.28318f * (h + 0.67f))
            );
        }
    }

    void triggerExplosion(const Vec3& center) {
        flashPos = center + Vec3(0, 0.6f, 0);
        flashCol = Vec3(1.0f, 0.68f, 0.28f);
        flashIntensity = 14.5f;
        flashRadius = 15.0f;
        camShake = std::min(1.0f, camShake + 0.55f);

        // Blast impulse on nearby FluxPhys™ rigid bodies!
        for (int i = 0; i < activeBodyCount; ++i) {
            Vec3 d = bodies[i].pos - center;
            float dist = std::max(0.4f, len3(d));
            if (dist < 13.5f) {
                float imp = (1.0f - dist / 13.5f) * 14.0f;
                bodies[i].vel = bodies[i].vel + (d * (1.0f / dist)) * imp + Vec3(0, imp * 0.55f, 0);
            }
        }

        // Spawn multi-stage AstraVFX™ particles (Shockwave + Fireball + Sparks + Smoke)
        int spawned = 0;
        for (size_t i = 0; i < particles.size() && spawned < 95; ++i) {
            if (particles[i].active) continue;
            VfxParticle& p = particles[i];
            p.active = true;
            float u = (float)((i * 73) % 100) / 100.0f;
            float v = (float)((i * 137) % 100) / 100.0f;
            float theta = u * 2.0f * PI_F;
            float phi = std::acos(2.0f * v - 1.0f);
            Vec3 dir(std::sin(phi) * std::cos(theta), std::fabs(std::cos(phi)), std::sin(phi) * std::sin(theta));

            if (spawned == 0) {
                p.kind = 2; // Shockwave ring
                p.pos = center + Vec3(0, 0.25f, 0);
                p.vel = Vec3(0, 0.2f, 0);
                p.size = 0.6f; p.endSize = 9.5f;
                p.life = 0.0f; p.maxLife = 0.55f;
                p.col = Vec3(1.0f, 0.82f, 0.52f);
            } else if (spawned < 36) {
                p.kind = 1; // Blackbody Fireball & Sparks
                p.pos = center + dir * 0.35f;
                p.vel = dir * (4.5f + (spawned % 7) * 2.1f);
                p.size = 0.55f; p.endSize = 1.95f;
                p.life = 0.0f; p.maxLife = 0.65f + (spawned % 5) * 0.14f;
                p.col = (spawned % 3 == 0) ? Vec3(1.0f, 0.88f, 0.45f) : Vec3(1.0f, 0.42f, 0.12f);
            } else {
                p.kind = 0; // Billowing Smoke Plume
                p.pos = center + dir * 0.5f;
                p.vel = dir * 2.4f + Vec3(0, 2.8f, 0);
                p.size = 0.75f; p.endSize = 3.1f;
                p.life = 0.0f; p.maxLife = 1.4f + (spawned % 6) * 0.22f;
                p.col = Vec3(0.18f, 0.20f, 0.23f);
            }
            p.phase = u * 10.0f;
            ++spawned;
        }
    }

    MeshGL& heroMesh() { return imported ? importedMesh : heroMeshes[heroShape]; }
    void openObj() {
        wchar_t path[32768] = {};
        OPENFILENAMEW ofn{}; ofn.lStructSize = sizeof(ofn); ofn.hwndOwner = hwnd;
        ofn.lpstrFilter = L"Wavefront OBJ (*.obj)\0*.obj\0\0";
        ofn.lpstrFile = path; ofn.nMaxFile = 32768;
        ofn.Flags = OFN_FILEMUSTEXIST | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR;
        if (GetOpenFileNameW(&ofn)) {
            if (loadObjMeshFromFileW(path, importedMesh)) { imported = true; statusToast = L"Модель OBJ загружена"; }
            else statusToast = L"Не удалось загрузить OBJ";
            toastTimer = 4; hudRefreshAccum = 1;
        }
    }
    void makeTower() {
        activeBodyCount = 120; respawnBodies(activeBodyCount);
        for (int i = 0; i < activeBodyCount; ++i) {
            RigidBody& b = bodies[i]; int layer = i / 9, j = i % 9;
            b.pos = Vec3((j % 3 - 1) * 0.66f, -0.88f + layer * 0.65f, (j / 3 - 1) * 0.66f);
            b.vel = b.rot = b.omega = Vec3(0,0,0); b.radius = 0.32f; b.shape = 1;
        }
        audio.play(audio.wavChime);
    }
    void shoot(int mx, int my, bool bomb) {
        Vec3 eye = cameraTarget + Vec3(std::cos(camPitch)*std::sin(camYaw)*camDist, std::sin(camPitch)*camDist, std::cos(camPitch)*std::cos(camYaw)*camDist);
        Vec3 aimTarget=cameraTarget;
        float tangent=0.4877f;
#ifdef ASTRA_PROJECT_BUILD
        if (ASTRA_PROJECT_HAS_CAMERA) {
            eye=Vec3(ASTRA_PROJECT_CAMERA[0],ASTRA_PROJECT_CAMERA[1],ASTRA_PROJECT_CAMERA[2]);
            aimTarget=Vec3(ASTRA_PROJECT_CAMERA[3],ASTRA_PROJECT_CAMERA[4],ASTRA_PROJECT_CAMERA[5]);
            tangent=std::tan(ASTRA_PROJECT_CAMERA[6] * PI_F / 360.0f);
        }
#endif
        Vec3 forward = norm3(aimTarget-eye), right = norm3(cross3(forward, Vec3(0,1,0))), up = cross3(right,forward);
        float x = (2.0f*mx/std::max(1,winW)-1.0f) * ((float)winW/std::max(1,winH)) * tangent;
        float y = (1.0f-2.0f*my/std::max(1,winH))*tangent;
        Vec3 dir = norm3(forward + right*x + up*y);
        if (bomb) { triggerExplosion(eye + dir * std::min(camDist, 10.0f)); audio.play(audio.wavExplosion); return; }
        if (activeBodyCount < 499) ++activeBodyCount;
        int n = (shotCursor++) % activeBodyCount;
        RigidBody& b = bodies[n]; b.pos=eye+dir*1.2f; b.vel=dir*24.0f;
        b.radius=0.35f; b.shape=0; b.color=Vec3(0.1f,0.75f,1.0f); b.rot=b.omega=Vec3(0,0,0);
        audio.play(audio.wavCannon);
    }
    void setVsync(bool on) {
        vsyncEnabled = on;
        if (glfn::wglSwapIntervalEXT) glfn::wglSwapIntervalEXT(on ? 1 : 0);
    }

    void applyStage(int idx) {
        const BenchStageDef& st = kBenchStages[idx];
        activeUpscaler = st.upscalerIdx;
        heroMaterial = st.heroMat;
        activeTrafficCount = st.trafficCount;
        activeBodyCount = st.rigidBodyCount;
        waterEnabled = st.waterOn;
        useTex4K = st.useTex4K;
        autoExplosions = st.autoExplosions;
        hasHistory = false;
        respawnBodies(activeBodyCount);
        if (autoExplosions) triggerExplosion(Vec3(0.0f, 0.4f, 0.0f));
        hudRefreshAccum = 1.0f;
    }

    void startBenchmark() {
        setVsync(false); // Always uncap FPS during benchmark!
        benchRunning = true;
        showResultsModal = false;
        benchStage = 0;
        stageElapsed = 0.0;
        stageFrameTimes.clear();
        for (int i = 0; i < 6; ++i) results[i] = StageResult{};
        applyStage(0);
    }

    void finalizeStageMetrics(int idx) {
        StageResult& r = results[idx];
        r.frames = (int)stageFrameTimes.size();
        const FrameStatistics stats=measureFrameStatistics(stageFrameTimes);
        if (!stats.available) return;
        r.avgMs=stats.frameMs;r.avgFps=stats.fps;
        r.low1Fps=stats.low1Fps;r.low01Fps=stats.low01Fps;
        r.completed = true;
    }

    void finishBenchmark() {
        benchRunning = false;
        double weightedFps =
            results[0].avgFps * 1.25 +
            results[1].avgFps * 1.10 +
            results[2].avgFps * 0.90 +
            results[3].avgFps * 1.35 +
            results[4].avgFps * 1.25 +
            results[5].avgFps * 1.35;
        gpuSubScore = (int)std::round(weightedFps * 14.5);
        totalAstraMarkScore = gpuSubScore + (int)std::round(hw.cpuScore * 0.45);
        showResultsModal = true;
        saveReportToFile();
        hudRefreshAccum = 1.0f;
    }

    const wchar_t* getRankLabelW() const {
        if (totalAstraMarkScore >= 22000) return L"S+ TITAN ULTRA (4K Энтузиаст)";
        if (totalAstraMarkScore >= 13500) return L"S  HIGH-END GAMING (2K Ультра)";
        if (totalAstraMarkScore >= 7500)  return L"A  OPTIMAL GAMING (1080p Высокие)";
        if (totalAstraMarkScore >= 3800)  return L"B  BALANCED PC (Комфортный FPS)";
        return L"C  ENTRY / Офисный GPU (Реком. DLSS 1.5)";
    }

    bool saveProfilerJson() const {
        ProfilerReport report;
        if(liveFps>=0) {report.fps=liveFps;report.frameMs=liveMs;}
        report.renderThreadCpuMs=renderThreadCpuMs;report.frameWorkWallMs=frameWorkWallMs;report.gpuRenderMs=gpuRenderMs;
        report.physicsWallMs=demoPhysicsWallMs;report.projectPhysicsWallMs=projectPhysicsWallMs;
        if(processWorkingSetMiB>=0)report.processWorkingSetBytes=processWorkingSetMiB*1048576.0;
        if(hasRenderedProfile){report.drawCalls=lastDrawCalls;report.triangles=lastTriangles;report.renderWidth=fbo.w;report.renderHeight=fbo.h;}
        const std::string json=profilerReportJson(report);
        FILE* f=std::fopen("AstraForge3D-Profiler.json","wb");if(!f)return false;
        const bool wrote=std::fwrite(json.data(),1,json.size(),f)==json.size();
        return std::fclose(f)==0 && wrote;
    }

    void saveReportToFile() {
        FILE* f = std::fopen("AstraForge3D-Benchmark-Report.txt", "wb");
        if (!f) {statusToast=L"Не удалось сохранить отчёт";toastTimer=4.0f;return;}
        std::fprintf(f, "========================================================================\r\n");
        std::fprintf(f, "  ASTRAFORGE 3D ENGINE v3.3.0 — ОТЧЁТ ТЕСТА ПРОИЗВОДИТЕЛЬНОСТИ ПК\r\n");
        std::fprintf(f, "========================================================================\r\n");
        std::fprintf(f, "Процессор (CPU) : %s (%d потоков)\r\n", hw.cpuName, hw.cpuThreads);
        std::fprintf(f, "Видеокарта (GPU): %s (%s)\r\n", hw.gpuName, hw.glVersion);
        if (hw.vramMB > 0) std::fprintf(f, "Видеопамять VRAM: %d МБ\r\n", hw.vramMB);
        std::fprintf(f, "ОЗУ (RAM)       : %.1f ГБ\r\n", hw.ramGB);
        std::fprintf(f, "Разрешение окна : %d x %d\r\n", winW, winH);
        std::fprintf(f, "CPU FluxPhys    : %.0f очков (%.1f GFLOPS на %d потоках)\r\n", hw.cpuScore, hw.cpuGflops, hw.cpuThreads);
        if (totalAstraMarkScore > 0) {
            std::fprintf(f, "GPU Graphics    : %d очков\r\n", gpuSubScore);
            std::fprintf(f, "ИТОГ ASTRAMARK  : %d очков\r\n", totalAstraMarkScore);
            std::fprintf(f, "------------------------------------------------------------------------\r\n");
            for (int i = 0; i < 6; ++i) {
                if (!results[i].completed) continue;
                std::fprintf(f, "%-46s | Avg: %6.1f FPS | 1%% Low: %6.1f FPS | %5.2f ms\r\n",
                             kBenchStages[i].titleUtf8, results[i].avgFps, results[i].low1Fps, results[i].avgMs);
            }
            if (results[0].avgFps > 0.1) {
                double boost20 = ((results[1].avgFps - results[0].avgFps) / results[0].avgFps) * 100.0;
                double boost15 = ((results[2].avgFps - results[0].avgFps) / results[0].avgFps) * 100.0;
                std::fprintf(f, "------------------------------------------------------------------------\r\n");
                std::fprintf(f, "Прирост Astra DLSS 2.0 Quality vs Native 100%% : %+.1f%%\r\n", boost20);
                std::fprintf(f, "Прирост Astra DLSS 1.5 Quality vs Native 100%% : %+.1f%%\r\n", boost15);
            }
        } else if (liveFps >= 0) {
            std::fprintf(f, "Текущий FPS     : %.1f FPS (1%% Low: %.1f FPS, %.2f ms)\r\n", liveFps, liveLow1Fps, liveMs);
        } else std::fprintf(f, "Текущий FPS     : unavailable\r\n");
        if (gpuRenderMs >= 0) std::fprintf(f, "GPU render time : %.3f ms (asynchronous query)\r\n", gpuRenderMs);
        else std::fprintf(f, "GPU render time : unavailable\r\n");
        if (renderThreadCpuMs >= 0) std::fprintf(f, "Render thread CPU: %.3f ms\r\n", renderThreadCpuMs);
        else std::fprintf(f, "Render thread CPU: unavailable\r\n");
        if (frameWorkWallMs >= 0) std::fprintf(f, "Frame work wall : %.3f ms (includes waits)\r\n", frameWorkWallMs);
        else std::fprintf(f, "Frame work wall : unavailable\r\n");
        if (processWorkingSetMiB >= 0) std::fprintf(f, "Working set     : %.1f MiB\r\n", processWorkingSetMiB);
        else std::fprintf(f, "Working set     : unavailable\r\n");
        if (demoPhysicsWallMs >= 0) std::fprintf(f, "Demo body physics wall: %.3f ms\r\n", demoPhysicsWallMs);
        else std::fprintf(f, "Demo body physics wall: unavailable\r\n");
        if (projectPhysicsWallMs >= 0) std::fprintf(f, "Project sphere physics wall: %.3f ms\r\n", projectPhysicsWallMs);
        else std::fprintf(f, "Project physics timing: unavailable\r\n");
        std::fprintf(f, "========================================================================\r\n");
        const bool txtWrote=std::ferror(f)==0;
        const bool txtOk=std::fclose(f)==0 && txtWrote;
        const bool jsonOk=saveProfilerJson();
        statusToast = txtOk && jsonOk ? L"Сохранены TXT и JSON профайлера" : L"Ошибка записи одного из отчётов";
        toastTimer = 4.0f;
    }

    void stepSimulation(float dt, double frameInterval) {
        float cdt = std::min(0.05f, dt) * (slow && !benchRunning ? 0.2f : 1.0f);
        simTime += cdt;
        if (fly && GetForegroundWindow() == hwnd && !benchRunning) {
            Vec3 forward(-std::sin(camYaw),0,-std::cos(camYaw));
            Vec3 right = norm3(cross3(forward, Vec3(0,1,0)));
            Vec3 move(0,0,0);
            if(GetAsyncKeyState('W') & 0x8000) move=move+forward;
            if(GetAsyncKeyState('S') & 0x8000) move=move-forward;
            if(GetAsyncKeyState('D') & 0x8000) move=move+right;
            if(GetAsyncKeyState('A') & 0x8000) move=move-right;
            if(GetAsyncKeyState(VK_SPACE) & 0x8000) move.y+=1;
            if(GetAsyncKeyState(VK_SHIFT) & 0x8000) move.y-=1;
            if(len3(move)>0.01f) { cameraTarget=cameraTarget+norm3(move)*(8.0f*cdt); hasHistory=false; }
        }
        if (meteorStorm && !benchRunning) {
            meteorTimer += cdt;
            if (meteorTimer > 1.0f) {
                meteorTimer=0; float a=simTime*2.17f;
                meteors.push_back({Vec3(std::sin(a)*10, 17, std::cos(a*1.3f)*10),Vec3(-2,-14,1)});
            }
        }
        for(size_t i=0;i<meteors.size();) {
            meteors[i].vel.y-=9.81f*cdt; meteors[i].pos=meteors[i].pos+meteors[i].vel*cdt;
            if(meteors[i].pos.y < -0.8f) { Vec3 impact=meteors[i].pos; meteors.erase(meteors.begin()+i); triggerExplosion(impact); }
            else ++i;
        }

        if (benchRunning) {
            camYaw += cdt * 0.42f;
            camPitch = 0.30f + 0.08f * std::sin(simTime * 0.55f);
            if(frameInterval>0) {
                stageElapsed += frameInterval;
                if(stageElapsed > STAGE_WARMUP_SEC)stageFrameTimes.push_back(frameInterval);
            }
            if (stageElapsed >= (STAGE_WARMUP_SEC + STAGE_MEASURE_SEC)) {
                finalizeStageMetrics(benchStage);
                ++benchStage;
                if (benchStage >= 6) {
                    finishBenchmark();
                    if (autoExitAfterBench) running = false;
                } else {
                    stageElapsed = 0.0;
                    stageFrameTimes.clear();
                    applyStage(benchStage);
                }
            }
        }

        if (toastTimer > 0.0f) toastTimer = std::max(0.0f, toastTimer - cdt);

        // Step city traffic
        for (int i = 0; i < activeTrafficCount && i < (int)cars.size(); ++i) {
            cars[i].posAlong += cars[i].speed * cdt;
            if (cars[i].posAlong > 35.0f) cars[i].posAlong = -35.0f;
            if (cars[i].posAlong < -35.0f) cars[i].posAlong = 35.0f;
        }

        // Measure only the demo body integration and collision loops; traffic,
        // explosions, particles and project physics are reported separately.
        LARGE_INTEGER physStart{},physEnd{},physFreq{};
        bool physClock=QueryPerformanceFrequency(&physFreq) && physFreq.QuadPart>0 && QueryPerformanceCounter(&physStart);
        // Step FluxPhys™ dynamic rigid bodies (Gravity + Aerodynamics + Magnus + Buoyancy + Floor Bounce)
        const float waterY = -0.55f;
        for (int i = 0; i < activeBodyCount && i < (int)bodies.size(); ++i) {
            RigidBody& b = bodies[i];
            Vec3 acc(0.0f, -9.81f, 0.0f);
            if (blackHole) { Vec3 d = Vec3(0,1,0)-b.pos; float r=std::max(1.0f,len3(d)); acc=acc+norm3(d)*(35.0f/(1.0f+r*0.3f)); }
            float sp = len3(b.vel);
            if (sp > 0.01f) {
                acc = acc + b.vel * (-0.08f * sp) + cross3(b.omega, b.vel) * 0.03f;
            }
            if (waterEnabled && b.pos.y - b.radius < waterY) {
                float sub = std::min(1.0f, (waterY - (b.pos.y - b.radius)) / (2.0f * b.radius));
                acc.y += 22.0f * sub;
                b.vel = b.vel * (1.0f - 1.8f * cdt);
            }
            b.vel = b.vel + acc * cdt;
            b.pos = b.pos + b.vel * cdt;
            b.rot = b.rot + b.omega * cdt;

            float minY = -1.2f + b.radius;
            if (b.pos.y < minY) {
                b.pos.y = minY;
                if (b.vel.y < -0.8f) b.vel.y = -b.vel.y * 0.72f;
                else b.vel.y = 0.0f;
                b.vel.x *= (1.0f - 1.5f * cdt);
                b.vel.z *= (1.0f - 1.5f * cdt);
            }
            if (std::fabs(b.pos.x) > 22.0f) { b.pos.x = (b.pos.x > 0 ? 22.0f : -22.0f); b.vel.x = -b.vel.x * 0.8f; }
            if (std::fabs(b.pos.z) > 22.0f) { b.pos.z = (b.pos.z > 0 ? 22.0f : -22.0f); b.vel.z = -b.vel.z * 0.8f; }
        }

        // Approximate sphere collision response for the sandbox bodies.
        if (!benchRunning) for (int i=0;i<activeBodyCount;i++) for(int j=i+1;j<activeBodyCount;j++) {
            RigidBody &a=bodies[i], &b=bodies[j]; Vec3 d=b.pos-a.pos; float dist=len3(d), minDist=a.radius+b.radius;
            if (dist > 0.0001f && dist < minDist) {
                Vec3 n=d*(1.0f/dist); float overlap=(minDist-dist)*0.5f;
                a.pos=a.pos-n*overlap; b.pos=b.pos+n*overlap;
                float v=dot3(b.vel-a.vel,n); if(v<0) { float impulse=-v*0.65f; a.vel=a.vel-n*impulse; b.vel=b.vel+n*impulse; }
            }
        }
        demoPhysicsWallMs=physClock && QueryPerformanceCounter(&physEnd) && physEnd.QuadPart>=physStart.QuadPart
            ? 1000.0*(physEnd.QuadPart-physStart.QuadPart)/(double)physFreq.QuadPart : -1.0;
        // Auto-detonations during explosion stress mode
        if (autoExplosions) {
            autoExplodeTimer += cdt;
            if (autoExplodeTimer >= 0.85f) {
                autoExplodeTimer = 0.0f;
                float a = simTime * 2.3f;
                triggerExplosion(Vec3(std::cos(a) * 4.2f, -0.4f, std::sin(a * 1.3f) * 4.2f));
            }
        }

        flashIntensity = std::max(0.0f, flashIntensity - cdt * 18.0f);
        camShake = std::max(0.0f, camShake - cdt * 2.2f);

        // Step AstraVFX™ 3D particles
        for (VfxParticle& p : particles) {
            if (!p.active) continue;
            p.life += cdt;
            if (p.life >= p.maxLife) { p.active = false; continue; }
            if (p.kind == 1) p.vel.y -= 6.5f * cdt;
            p.vel = p.vel * (1.0f - 0.9f * cdt);
            p.pos = p.pos + p.vel * cdt;
            if (p.pos.y < -1.12f && p.kind == 1) { p.pos.y = -1.12f; p.vel.y = -p.vel.y * 0.55f; }
        }
    }

    void renderFrame() {
        if (winW < 64 || winH < 64) return;
        gpuRenderMs = gpuTimer.poll();
        gpuTimer.begin();
        lastDrawCalls = 0;
        lastTriangles = 0;

        const UpscalerPreset& sr = kUpscalers[activeUpscaler];
        bool srActive = (sr.scale < 0.999f) || (sr.temporalBlend > 0.01f);
        int rw = std::max(64, (int)std::round(winW * sr.scale));
        int rh = std::max(64, (int)std::round(winH * sr.scale));
        fbo.ensureSize(rw, rh);
        rw = fbo.w; rh = fbo.h;

        ++frameIndex;
        int phaseCount = (sr.dlssGen == 15) ? 8 : 16;
        int phase = (frameIndex % phaseCount) + 1;
        float jx = srActive ? ((halton(phase, 2) - 0.5f) * 1.65f / (float)rw) : 0.0f;
        float jy = srActive ? ((halton(phase, 3) - 0.5f) * 1.65f / (float)rh) : 0.0f;
        float currJitterUVX = jx * 0.5f;
        float currJitterUVY = jy * 0.5f;

        float aspect = (float)winW / (float)std::max(1, winH);
        Vec3 shakeOff(0, 0, 0);
        if (camShake > 0.005f) {
            shakeOff = Vec3(std::sin(simTime * 57.0f) * 0.12f * camShake,
                            std::cos(simTime * 63.0f) * 0.10f * camShake, 0.0f);
        }
        Vec3 target = cameraTarget + shakeOff;
        Vec3 camPos(
            target.x + std::cos(camPitch) * std::sin(camYaw) * camDist,
            target.y + std::sin(camPitch) * camDist,
            target.z + std::cos(camPitch) * std::cos(camYaw) * camDist
        );
        float cameraFov=52.0f;
#ifdef ASTRA_PROJECT_BUILD
        if (ASTRA_PROJECT_HAS_CAMERA) {
            camPos=Vec3(ASTRA_PROJECT_CAMERA[0],ASTRA_PROJECT_CAMERA[1],ASTRA_PROJECT_CAMERA[2]);
            target=Vec3(ASTRA_PROJECT_CAMERA[3],ASTRA_PROJECT_CAMERA[4],ASTRA_PROJECT_CAMERA[5]);
            cameraFov=ASTRA_PROJECT_CAMERA[6];
        }
#endif
        Mat4 view = Mat4::lookAt(camPos, target, Vec3(0, 1, 0));
        Mat4 proj = Mat4::perspective(cameraFov * PI_F / 180.0f, aspect, 0.15f, 160.0f);
        Mat4 vp = Mat4::mul(proj, view);
        Mat4 invVP = Mat4::invert(vp);

        float motionU = (camYaw - prevYaw) * 0.32f;
        float motionV = -(camPitch - prevPitch) * 0.32f;
#ifdef ASTRA_PROJECT_BUILD
        if (ASTRA_PROJECT_HAS_CAMERA) motionU=motionV=0.0f;
#endif
        prevYaw = camYaw;
        prevPitch = camPitch;

        float elev = timeMode == 0 ? 0.46f : timeMode == 1 ? 0.05f : timeMode == 2 ? -0.50f : std::sin(simTime*0.08f);
        Vec3 sunDir = norm3(Vec3(0.54f, elev, 0.70f));
#ifdef ASTRA_PROJECT_BUILD
        { float az = ASTRA_PROJECT_AZ * PI_F / 180.0f, el = ASTRA_PROJECT_EL * PI_F / 180.0f;
          sunDir = Vec3(std::cos(az)*std::cos(el), std::sin(el), std::sin(az)*std::cos(el)); }
#endif

        int currIdx = pingIdx;
        int prevIdx = 1 - pingIdx;

        // Bind Offscreen HDR FBO
        glfn::BindFramebuffer(GL_FRAMEBUFFER, fbo.fbos[currIdx]);
        glViewport(0, 0, rw, rh);
        glEnable(GL_DEPTH_TEST);
        glDepthFunc(GL_LESS);
        glDepthMask(GL_TRUE);
        glEnable(GL_CULL_FACE);
        glCullFace(GL_BACK);
        glDisable(GL_BLEND);
        glClear(GL_DEPTH_BUFFER_BIT);

        // Gather closest 12 proxy spheres for LiteRay™ reflections, PCSS soft shadows & NanoGI™
        float proxyPosRad[48] = {0};
        float proxyColMeta[48] = {0};
        int pCount = 0;
        // Slot 0: Hero object
        proxyPosRad[0] = 0.0f; proxyPosRad[1] = 0.35f; proxyPosRad[2] = 0.0f; proxyPosRad[3] = 1.05f;
        proxyColMeta[0] = 0.85f; proxyColMeta[1] = 0.88f; proxyColMeta[2] = 0.95f; proxyColMeta[3] = 1.0f;
#ifdef ASTRA_PROJECT_BUILD
        pCount = 0; // The showcase hero is not drawn in project builds.
#else
        pCount = 1;
#endif
        for (int i = 0; i < activeBodyCount && pCount < 12; i += std::max(1, activeBodyCount / 11)) {
            const RigidBody& rb = bodies[i];
            proxyPosRad[pCount * 4 + 0] = rb.pos.x;
            proxyPosRad[pCount * 4 + 1] = rb.pos.y;
            proxyPosRad[pCount * 4 + 2] = rb.pos.z;
            proxyPosRad[pCount * 4 + 3] = rb.radius * 1.15f;
            proxyColMeta[pCount * 4 + 0] = rb.color.x;
            proxyColMeta[pCount * 4 + 1] = rb.color.y;
            proxyColMeta[pCount * 4 + 2] = rb.color.z;
            proxyColMeta[pCount * 4 + 3] = (float)(10 + i);
            ++pCount;
        }

        // 1. Opaque PBR + LiteRay™ 2.0 Pass (Early-Z Front-to-Back!)
        pbrProg.use();
        pbrProg.setVec3("u_CamPos", camPos.x, camPos.y, camPos.z);
        pbrProg.setVec3("u_SunDir", sunDir.x, sunDir.y, sunDir.z);
        pbrProg.setFloat("u_Time", simTime);
        pbrProg.setMat4("u_VP", vp);
        pbrProg.setVec2("u_JitterOffset", jx, jy);
        pbrProg.setInt("u_FloorPattern", map == 0 ? 1 : map == 1 ? 6 : 7);
        pbrProg.setFloat("u_FloorY", -1.2f);
        pbrProg.setInt("u_WaterEnabled", waterEnabled ? 1 : 0);
        pbrProg.setFloat("u_WaterLevel", -0.55f);
        pbrProg.setVec4("u_FlashPosRad", flashPos.x, flashPos.y, flashPos.z, flashRadius);
        pbrProg.setVec4("u_FlashColorInt", flashCol.x, flashCol.y, flashCol.z, flashIntensity);
        pbrProg.setInt("u_ProxyCount", pCount);
        glfn::Uniform4fv(pbrProg.loc("u_ProxyPosRad"), pCount, proxyPosRad);
        glfn::Uniform4fv(pbrProg.loc("u_ProxyColorMeta"), pCount, proxyColMeta);
        pbrProg.setInt("u_UseBackdropRefraction", 0);
        pbrProg.setFloat("u_Transmission", 0.0f);
        pbrProg.setFloat("u_IOR", 1.50f);
        pbrProg.setFloat("u_DispersionStrength", 1.0f);
        pbrProg.setVec3("u_Emissive", 0, 0, 0);

        glfn::ActiveTexture(GL_TEXTURE0);
        glBindTexture(GL_TEXTURE_2D, carbonTex4K);
        pbrProg.setInt("u_AlbedoMap", 0);
        pbrProg.setInt("u_ProjectGltfMaterial", 0);
        pbrProg.setFloat("u_TexDetailScale", 4.0f);

        bool heroIsGlass = (heroMaterial == 1 || heroMaterial == 2);

        // Draw Hero TorusKnot first if opaque (Mirror / Gold) for maximum Early-Z occlusion!
        auto drawHero = [&](bool glassPass) {
            pbrProg.setInt("u_CurrentEntityId", 1);
            pbrProg.setInt("u_PatternType", 0);
            pbrProg.setInt("u_UseAlbedoMap", useTex4K ? 1 : 0);
            Mat4 heroM = Mat4::trs(Vec3(0.0f, 0.35f, 0.0f), Vec3(simTime * 0.25f, simTime * 0.45f, 0.0f), Vec3(heroScale, heroScale, heroScale));
            pbrProg.setMat4("u_Model", heroM);
            if (glassPass) {
                pbrProg.setVec3("u_Albedo", 0.86f, 0.95f, 1.0f);
                pbrProg.setFloat("u_Metallic", 0.0f);
                pbrProg.setFloat("u_Roughness", 0.025f);
                pbrProg.setFloat("u_Clearcoat", 1.0f);
                pbrProg.setFloat("u_Transmission", 0.96f);
                pbrProg.setFloat("u_IOR", heroMaterial == 2 ? 2.42f : 1.54f);
                pbrProg.setInt("u_UseBackdropRefraction", 1);
            } else if (heroMaterial == 3) { // Brushed Gold
                pbrProg.setVec3("u_Albedo", 1.0f, 0.78f, 0.34f);
                pbrProg.setFloat("u_Metallic", 1.0f);
                pbrProg.setFloat("u_Roughness", 0.14f);
                pbrProg.setFloat("u_Clearcoat", 0.35f);
            } else if (heroMaterial == 4 || heroMaterial == 5 || heroMaterial == 6) {
                pbrProg.setVec3("u_Albedo", heroMaterial==4 ? 0.85f : 0.16f, heroMaterial==5 ? 0.65f : 0.18f, heroMaterial==6 ? 0.8f : 0.2f);
                pbrProg.setFloat("u_Metallic", heroMaterial==4 ? 0.1f : 0.8f);
                pbrProg.setFloat("u_Roughness", 0.24f); pbrProg.setFloat("u_Clearcoat", 0.65f);
                pbrProg.setInt("u_PatternType", heroMaterial==4 ? 2 : heroMaterial==5 ? 4 : 5);
            } else { // Pure Optical Chrome Mirror
                pbrProg.setVec3("u_Albedo", 0.95f, 0.97f, 1.0f);
                pbrProg.setFloat("u_Metallic", 1.0f);
                pbrProg.setFloat("u_Roughness", 0.02f);
                pbrProg.setFloat("u_Clearcoat", 0.6f);
            }
            if (wire) glPolygonMode(GL_FRONT_AND_BACK, GL_LINE);
            heroMesh().draw();
            if (wire) glPolygonMode(GL_FRONT_AND_BACK, GL_FILL);
            ++lastDrawCalls; lastTriangles += heroMesh().triCount;
            pbrProg.setInt("u_UseBackdropRefraction", 0);
            pbrProg.setFloat("u_Transmission", 0.0f);
            pbrProg.setInt("u_UseAlbedoMap", 0);
        };

#ifdef ASTRA_PROJECT_BUILD
        std::vector<AstraGlassItem> projectGlass;
        for(int i=0;i<ASTRA_PROJECT_COUNT;++i) {
            const AstraProjectObject& o=ASTRA_PROJECT_OBJECTS[i];
            const AstraProjectMesh* pm=o.asset>=0 ? &ASTRA_PROJECT_MESHES[o.asset] : nullptr;
            if(!o.visible || (pm && pm->hasMaterial) || ASTRA_PROJECT_PRESETS[o.material].transmission<=0.05f)continue;
            const float* m=(ASTRA_PROJECT_ANIM || ASTRA_PHYSICS_COUNT || ASTRA_PROJECT_SCRIPT_COUNT) ? projectWorld[i] : o.model;
            const double x=(double)m[12]-camPos.x,y=(double)m[13]-camPos.y,z=(double)m[14]-camPos.z;
            projectGlass.push_back({i,x*x+y*y+z*z});
        }
        astraSortGlass(projectGlass);
        auto drawProject = [&](bool glassPass) {
            const int count=glassPass ? (int)projectGlass.size() : ASTRA_PROJECT_COUNT;
            for (int j=0; j<count; ++j) {
                const int i=glassPass ? projectGlass[j].index : j;
                if(glassPass && j>0 && j<4) {
                    glfn::ActiveTexture(GL_TEXTURE1);glBindTexture(GL_TEXTURE_2D,fbo.backdropTex);
                    glCopyTexSubImage2D(GL_TEXTURE_2D,0,0,0,0,0,rw,rh);
                }
                const AstraProjectObject& o = ASTRA_PROJECT_OBJECTS[i];
                const AstraProjectMesh* pm=o.asset>=0 ? &ASTRA_PROJECT_MESHES[o.asset] : nullptr;
                const bool gltf=pm && pm->hasMaterial;
                const AstraProjectPreset& preset=ASTRA_PROJECT_PRESETS[o.material];
                const bool glass = !gltf && preset.transmission > 0.05f;
                if (!o.visible || glass != glassPass) continue;
                pbrProg.setInt("u_CurrentEntityId", 5000+i);
                pbrProg.setInt("u_PatternType", preset.pattern);
                pbrProg.setInt("u_UseAlbedoMap",0);
                pbrProg.setVec3("u_Albedo",preset.albedo[0],preset.albedo[1],preset.albedo[2]);
                pbrProg.setFloat("u_Metallic",preset.metallic);pbrProg.setFloat("u_Roughness",preset.roughness);
                pbrProg.setFloat("u_Clearcoat",preset.clearcoat);
                pbrProg.setFloat("u_Transmission",preset.transmission);pbrProg.setFloat("u_IOR",preset.ior);
                pbrProg.setInt("u_UseBackdropRefraction",glass?1:0);
                pbrProg.setInt("u_ProjectGltfMaterial",gltf?1:0);
                if(gltf) {
                    pbrProg.setInt("u_PatternType",0);
                    pbrProg.setVec3("u_Albedo",pm->color[0],pm->color[1],pm->color[2]);
                    pbrProg.setFloat("u_Metallic",pm->metallic);pbrProg.setFloat("u_Roughness",pm->roughness);
                    pbrProg.setFloat("u_Clearcoat",0);pbrProg.setFloat("u_Transmission",0);
                    pbrProg.setVec3("u_Emissive",pm->emissive[0],pm->emissive[1],pm->emissive[2]);
                    if(pm->image) {glfn::ActiveTexture(GL_TEXTURE0);glBindTexture(GL_TEXTURE_2D,projectTextures[o.asset]);pbrProg.setInt("u_UseAlbedoMap",2);}
                } else pbrProg.setVec3("u_Emissive",preset.emissive[0],preset.emissive[1],preset.emissive[2]);
                Mat4 model{};
                std::memcpy(model.m, (ASTRA_PROJECT_ANIM || ASTRA_PHYSICS_COUNT || ASTRA_PROJECT_SCRIPT_COUNT) ? projectWorld[i] : o.model, sizeof(model.m));
                pbrProg.setMat4("u_Model", model);
                MeshGL* mesh=o.asset>=0 ? &projectMeshes[o.asset] : &projectPrimitives[o.shape];
                const bool twoSided=o.asset>=0 && (!gltf || pm->doubleSided);
                if(twoSided)glDisable(GL_CULL_FACE);
                mesh->draw(); ++lastDrawCalls; lastTriangles+=mesh->triCount;
                if(twoSided)glEnable(GL_CULL_FACE);
            }
            pbrProg.setFloat("u_Transmission",0); pbrProg.setInt("u_UseBackdropRefraction",0);
            pbrProg.setInt("u_ProjectGltfMaterial",0);pbrProg.setInt("u_UseAlbedoMap",0);pbrProg.setVec3("u_Emissive",0,0,0);
        };
        drawProject(false);
#else
        if (!heroIsGlass) drawHero(false);
#endif

        // Secondary Polished Reference Spheres flanking the Hero
#ifndef ASTRA_PROJECT_BUILD
        for (int s = -1; s <= 1; s += 2) {
            pbrProg.setInt("u_CurrentEntityId", 2 + (s > 0 ? 1 : 0));
            pbrProg.setInt("u_PatternType", 0);
            Mat4 sm = Mat4::trs(Vec3(s * 2.55f, -0.35f, -0.6f), Vec3(0, 0, 0), Vec3(0.82f, 0.82f, 0.82f));
            pbrProg.setMat4("u_Model", sm);
            if (s < 0) {
                pbrProg.setVec3("u_Albedo", 0.92f, 0.18f, 0.22f); // Clearcoat automotive crimson
                pbrProg.setFloat("u_Metallic", 0.15f);
                pbrProg.setFloat("u_Roughness", 0.18f);
                pbrProg.setFloat("u_Clearcoat", 1.0f);
            } else {
                pbrProg.setVec3("u_Albedo", 0.95f, 0.96f, 0.99f); // Chrome mirror probe
                pbrProg.setFloat("u_Metallic", 1.0f);
                pbrProg.setFloat("u_Roughness", 0.025f);
                pbrProg.setFloat("u_Clearcoat", 0.4f);
            }
            sphereMesh.draw();
            ++lastDrawCalls; lastTriangles += sphereMesh.triCount;
        }

#endif
        // Dynamic FluxPhys™ Rigid Bodies
        pbrProg.setFloat("u_Clearcoat", 0.25f);
        for (int i = 0; i < activeBodyCount && i < (int)bodies.size(); ++i) {
            const RigidBody& rb = bodies[i];
            pbrProg.setInt("u_CurrentEntityId", 10 + i);
            pbrProg.setVec3("u_Albedo", rb.color.x, rb.color.y, rb.color.z);
            pbrProg.setFloat("u_Metallic", rb.metallic);
            pbrProg.setFloat("u_Roughness", rb.roughness);
            float d = rb.radius * 2.0f;
            pbrProg.setMat4("u_Model", Mat4::trs(rb.pos, rb.rot, Vec3(d, d, d)));
            if (rb.shape == 0) {
                sphereMesh.draw();
                lastTriangles += sphereMesh.triCount;
            } else {
                boxMesh.draw();
                lastTriangles += boxMesh.triCount;
            }
            ++lastDrawCalls;
        }

        // Moving City Vehicles & Aerial Drones
        pbrProg.setFloat("u_Metallic", 0.65f);
        pbrProg.setFloat("u_Roughness", 0.22f);
        pbrProg.setFloat("u_Clearcoat", 0.85f);
        for (int i = 0; i < activeTrafficCount && i < (int)cars.size(); ++i) {
            const TrafficCar& c = cars[i];
            Vec3 p = c.alongX ? Vec3(c.posAlong, c.y, c.laneCoord) : Vec3(c.laneCoord, c.y, c.posAlong);
            Vec3 rot(0.0f, c.alongX ? 0.0f : (PI_F * 0.5f), 0.0f);
            pbrProg.setInt("u_CurrentEntityId", 1000 + i);
            pbrProg.setVec3("u_Albedo", c.color.x, c.color.y, c.color.z);
            pbrProg.setMat4("u_Model", Mat4::trs(p, rot, c.scale));
            boxMesh.draw();
            ++lastDrawCalls; lastTriangles += boxMesh.triCount;
        }

        // Megapolis Curtain-Wall Skyscrapers
        pbrProg.setInt("u_PatternType", map == 4 ? 9 : 8);
        pbrProg.setFloat("u_Clearcoat", 0.0f);
        for (size_t i = 0; (map == 2 || map == 4) && i < buildings.size(); ++i) {
            const Building& b = buildings[i];
            pbrProg.setInt("u_CurrentEntityId", 2000 + (int)i);
            pbrProg.setVec3("u_Albedo", b.color.x, b.color.y, b.color.z);
            pbrProg.setMat4("u_Model", Mat4::trs(b.pos, Vec3(0, 0, 0), b.scale));
            boxMesh.draw();
            ++lastDrawCalls; lastTriangles += boxMesh.triCount;
        }

        if (map == 3) {
            pbrProg.setInt("u_PatternType", 0); pbrProg.setVec3("u_Albedo",0.3f,0.48f,0.7f);
            for(int i=0;i<8;i++) {
                float a=i*PI_F/4; Vec3 pos(std::sin(a)*9,-0.35f,std::cos(a)*9);
                pbrProg.setMat4("u_Model",Mat4::trs(pos,Vec3(0,a,0.3f),Vec3(5,0.4f,2)));
                boxMesh.draw(); ++lastDrawCalls; lastTriangles+=boxMesh.triCount;
            }
        }
        for (const Meteor& m : meteors) {
            pbrProg.setInt("u_PatternType",0); pbrProg.setVec3("u_Albedo",0.8f,0.18f,0.03f);
            pbrProg.setVec3("u_Emissive",1.0f,0.15f,0.02f);
            pbrProg.setMat4("u_Model",Mat4::trs(m.pos,Vec3(0,0,0),Vec3(1.4f,1.4f,1.4f)));
            sphereMesh.draw(); ++lastDrawCalls; lastTriangles+=sphereMesh.triCount;
        }
        pbrProg.setVec3("u_Emissive",0,0,0);

        // Architectural Megapolis Road & Concrete Plaza Floor
        pbrProg.setInt("u_CurrentEntityId", -100);
        pbrProg.setInt("u_PatternType", map == 0 ? 1 : map == 1 ? 6 : 7);
        pbrProg.setVec3("u_Albedo", 0.32f, 0.34f, 0.37f);
        pbrProg.setFloat("u_Metallic", 0.0f);
        pbrProg.setFloat("u_Roughness", 0.48f);
        pbrProg.setMat4("u_Model", Mat4::trs(Vec3(0.0f, -1.2f, 0.0f), Vec3(0, 0, 0), Vec3(1, 1, 1)));
        floorMesh.draw();
        ++lastDrawCalls; lastTriangles += floorMesh.triCount;

        // 2. Hardware Early-Z Sky Pass at z = 0.9999 (GL_LEQUAL) -> skips occluded sky pixels behind city!
        glDepthFunc(GL_LEQUAL);
        glDepthMask(GL_FALSE);
        glDisable(GL_CULL_FACE);
        skyProg.use();
        skyProg.setMat4("u_InvVP", invVP);
        skyProg.setVec3("u_CamPos", camPos.x, camPos.y, camPos.z);
        skyProg.setVec3("u_SunDir", sunDir.x, sunDir.y, sunDir.z);
        skyProg.setFloat("u_Time", simTime);
        skyProg.setVec2("u_JitterOffset", jx, jy);
        skyProg.setVec4("u_FlashColorInt", flashCol.x, flashCol.y, flashCol.z, flashIntensity);
        glfn::BindVertexArray(emptyVao);
        glDrawArrays(GL_TRIANGLES, 0, 3);
        ++lastDrawCalls; ++lastTriangles;
        glDepthFunc(GL_LESS);

        // 3. 3D Gerstner Ocean Water Pass
        if (waterEnabled) {
            glEnable(GL_BLEND);
            glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
            waterProg.use();
            waterProg.setMat4("u_VP", vp);
            waterProg.setFloat("u_Time", simTime);
            waterProg.setFloat("u_WaterLevel", -0.55f);
            waterProg.setVec2("u_JitterOffset", jx, jy);
            waterProg.setVec3("u_CamPos", camPos.x, camPos.y, camPos.z);
            waterProg.setVec3("u_SunDir", sunDir.x, sunDir.y, sunDir.z);
            waterMesh.draw();
            ++lastDrawCalls; lastTriangles += waterMesh.triCount;
            glDisable(GL_BLEND);
        }

        // 4. True See-Through Snell Optical Glass Pass (VRAM Backdrop Copy!)
#ifdef ASTRA_PROJECT_BUILD
        if (!projectGlass.empty()) {
#else
        if (heroIsGlass) {
#endif
            glBindTexture(GL_TEXTURE_2D, fbo.backdropTex);
            glCopyTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, 0, 0, rw, rh);
            glDepthMask(GL_TRUE);
            glEnable(GL_CULL_FACE);
            pbrProg.use();
            glfn::ActiveTexture(GL_TEXTURE1);
            glBindTexture(GL_TEXTURE_2D, fbo.backdropTex);
            pbrProg.setInt("u_BackdropTex", 1);
#ifdef ASTRA_PROJECT_BUILD
            drawProject(true);
#else
            drawHero(true);
#endif
        }

        // 5. Volumetric 3D AstraVFX™ Explosions Pass (Smoke Alpha + Fire/Shockwave Additive)
        renderVfxPass(vp, camPos, target, jx, jy);

        // 6. Post-Process Pass: Astra DLSS 2.0 / 1.5 + HDR Bloom + Solar Aperture Glow + 3x3 Matrix ACES
        glfn::BindFramebuffer(GL_FRAMEBUFFER, 0);
        glViewport(0, 0, winW, winH);
        glDisable(GL_DEPTH_TEST);
        glDisable(GL_CULL_FACE);
        glDisable(GL_BLEND);

        postProg.use();
        glfn::ActiveTexture(GL_TEXTURE0);
        glBindTexture(GL_TEXTURE_2D, fbo.colorTex[currIdx]);
        postProg.setInt("u_SceneTex", 0);

        glfn::ActiveTexture(GL_TEXTURE1);
        glBindTexture(GL_TEXTURE_2D, hasHistory ? fbo.colorTex[prevIdx] : fbo.colorTex[currIdx]);
        postProg.setInt("u_HistoryTex", 1);

        postProg.setVec2("u_TexelSize", 1.0f / (float)rw, 1.0f / (float)rh);
        postProg.setVec2("u_RenderRes", (float)rw, (float)rh);
        postProg.setVec4("u_JitterUV",
            currJitterUVX, currJitterUVY,
            hasHistory ? prevJitterUVX : currJitterUVX,
            hasHistory ? prevJitterUVY : currJitterUVY
        );
        postProg.setFloat("u_Sharpness", sr.sharpness);
        postProg.setFloat("u_TemporalBlend", hasHistory ? sr.temporalBlend : 0.0f);
        postProg.setInt("u_DlssGen", sr.dlssGen);
        postProg.setVec2("u_MotionVec", motionU, motionV);
        postProg.setFloat("u_BloomStrength", 0.38f);
        postProg.setFloat("u_FlareStrength", 0.32f);
        postProg.setFloat("u_Aspect", aspect);

        auto projScreen = [&](const Vec3& wp, float visScale) -> Vec3 {
            float cx = vp.m[0]*wp.x + vp.m[4]*wp.y + vp.m[8]*wp.z  + vp.m[12];
            float cy = vp.m[1]*wp.x + vp.m[5]*wp.y + vp.m[9]*wp.z  + vp.m[13];
            float cw = vp.m[3]*wp.x + vp.m[7]*wp.y + vp.m[11]*wp.z + vp.m[15];
            if (cw <= 0.05f) return Vec3(0.5f, 0.5f, 0.0f);
            float u = (cx / cw) * 0.5f + 0.5f;
            float v = (cy / cw) * 0.5f + 0.5f;
            float edge = (u > -0.2f && u < 1.2f && v > -0.2f && v < 1.2f) ? visScale : 0.0f;
            return Vec3(u, v, edge);
        };
        Vec3 sunScr = projScreen(camPos + sunDir * 80.0f, 1.0f);
        Vec3 flsScr = projScreen(flashPos, flashIntensity);
        postProg.setVec3("u_SunScreenPos", sunScr.x, sunScr.y, sunScr.z);
        postProg.setVec3("u_FlashScreenPos", flsScr.x, flsScr.y, flsScr.z);

        glfn::BindVertexArray(emptyVao);
        glDrawArrays(GL_TRIANGLES, 0, 3);

        prevJitterUVX = currJitterUVX;
        prevJitterUVY = currJitterUVY;
        pingIdx = 1 - pingIdx;
        hasHistory = true;

        // 7. Composite Cached ClearType HUD Overlay (1 triangle, <0.02 ms GPU!)
        if (hudRefreshAccum >= 0.10f) {
            hudRefreshAccum = 0.0f;
            rebuildHudBitmap(rw, rh);
        }
        glEnable(GL_BLEND);
        glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
        hudProg.use();
        glfn::ActiveTexture(GL_TEXTURE0);
        glBindTexture(GL_TEXTURE_2D, hud.tex);
        hudProg.setInt("u_HudTex", 0);
        glfn::BindVertexArray(emptyVao);
        glDrawArrays(GL_TRIANGLES, 0, 3);
        glDisable(GL_BLEND);

        gpuTimer.end();
        hasRenderedProfile=true;
        if (screenshot) { std::wstring name; screenshot=false; if (saveScreenshotBMP(winW,winH,name)) { statusToast=L"Скриншот: "+name; } else statusToast=L"Не удалось сохранить скриншот"; toastTimer=4; }
        SwapBuffers(hdc);
    }

    void renderVfxPass(const Mat4& vp, const Vec3& camPos, const Vec3& viewTarget, float jx, float jy) {
        vfxSmokeVerts.clear();
        vfxAddVerts.clear();
        Vec3 fwd = norm3(viewTarget - camPos);
        Vec3 right = norm3(cross3(fwd, Vec3(0, 1, 0)));
        Vec3 up = cross3(right, fwd);

        auto pushQuad = [&](std::vector<float>& buf, const VfxParticle& p, float alpha, float radius) {
            Vec3 rVec = (p.kind == 2) ? Vec3(radius, 0, 0) : (right * radius);
            Vec3 uVec = (p.kind == 2) ? Vec3(0, 0, radius) : (up * radius);
            Vec3 c0 = p.pos - rVec - uVec;
            Vec3 c1 = p.pos + rVec - uVec;
            Vec3 c2 = p.pos + rVec + uVec;
            Vec3 c3 = p.pos - rVec + uVec;
            auto emitV = [&](const Vec3& wp, float u, float v) {
                buf.insert(buf.end(), { wp.x, wp.y, wp.z, u, v, p.col.x, p.col.y, p.col.z, alpha, (float)p.kind, p.phase });
            };
            emitV(c0, 0, 0); emitV(c1, 1, 0); emitV(c2, 1, 1);
            emitV(c0, 0, 0); emitV(c2, 1, 1); emitV(c3, 0, 1);
        };

        for (const VfxParticle& p : particles) {
            if (!p.active) continue;
            float t = p.life / std::max(0.01f, p.maxLife);
            float sz = p.size + (p.endSize - p.size) * t;
            float a = (1.0f - t) * ((p.kind == 0) ? 0.55f : 0.95f);
            pushQuad((p.kind == 0) ? vfxSmokeVerts : vfxAddVerts, p, a, sz);
        }

        if (blackHole) {
            VfxParticle hole; hole.kind=3; hole.pos=Vec3(0,1.0f,0); hole.col=Vec3(1.0f,0.45f,0.1f); hole.phase=simTime;
            pushQuad(vfxSmokeVerts,hole,1.0f,2.0f);
        }
        if (vfxSmokeVerts.empty() && vfxAddVerts.empty()) return;

        glEnable(GL_BLEND);
        glDepthMask(GL_FALSE);
        vfxProg.use();
        vfxProg.setMat4("u_VP", vp);
        vfxProg.setVec2("u_JitterOffset", jx, jy);
        glfn::BindVertexArray(vfxVao);
        glfn::BindBuffer(GL_ARRAY_BUFFER, vfxVbo);

        if (!vfxSmokeVerts.empty()) {
            glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
            glfn::BufferData(GL_ARRAY_BUFFER, vfxSmokeVerts.size() * sizeof(float), vfxSmokeVerts.data(), GL_DYNAMIC_DRAW);
            int cnt = (int)(vfxSmokeVerts.size() / 11);
            glDrawArrays(GL_TRIANGLES, 0, cnt);
            ++lastDrawCalls; lastTriangles += cnt / 3;
        }
        if (!vfxAddVerts.empty()) {
            glBlendFunc(GL_SRC_ALPHA, GL_ONE);
            glfn::BufferData(GL_ARRAY_BUFFER, vfxAddVerts.size() * sizeof(float), vfxAddVerts.data(), GL_DYNAMIC_DRAW);
            int cnt = (int)(vfxAddVerts.size() / 11);
            glDrawArrays(GL_TRIANGLES, 0, cnt);
            ++lastDrawCalls; lastTriangles += cnt / 3;
        }
        glDepthMask(GL_TRUE);
        glDisable(GL_BLEND);
    }

    void rebuildHudBitmap(int rw, int rh) {
        hud.ensureSize(winW, winH);
        hud.clear();
        buttons.clear();

        int panelW = std::min(310, std::max(220, winW / 3));
        hud.fillRect(8, 8, panelW, winH - 8, 10, 15, 28, 225);
        hud.strokeRect(8, 8, panelW, winH - 8, 56, 189, 248, 150);
        hud.drawText(20, 16, L"ASTRAFORGE 3D  •  PC STUDIO", hud.fontMed, 125, 211, 252);
        wchar_t info[128];
        if(liveFps>=0) std::swprintf(info,128,L"%.0f FPS  |  F11: экран  •  F12: снимок",liveFps);
        else std::swprintf(info,128,L"FPS: н/д  |  F11: экран  •  F12: снимок");
        hud.drawText(20, 43, info, hud.fontSmall, 180, 210, 235);
        auto button = [&](int id, int x, int y, int w, int h, const wchar_t* label, bool on=false) {
            if ((y < 140 && id >= 200) || y+h > winH-40) return;
            buttons.push_back(HudButton{id,{x,y,x+w,y+h},label,on,false});
            bool hover = hoverBtnId==id;
            hud.fillRect(x,y,x+w,y+h,on?16:(hover?38:23),on?104:(hover?53:33),on?165:(hover?78:51),235);
            hud.strokeRect(x,y,x+w,y+h,on?80:65,on?194:90,on?245:125,190);
            hud.drawText(x,y+h/2,label,hud.fontSmall,235,245,255,true,w);
        };
        const wchar_t* tabs[] = {L"3D",L"Материалы",L"VFX",L"Мир",L"Физика",L"Тест ПК"};
        int gap=3, tw=(panelW-28-2*gap)/3;
        for(int i=0;i<6;i++) button(100+i,18+(i%3)*(tw+gap),72+(i/3)*33,tw,29,tabs[i],tab==i);
        int y=145-panelScroll, w=panelW-36;
        auto row = [&](int id,const wchar_t* text,bool on=false) { button(id,18,y,w,30,text,on); y+=35; };
        if(tab==0) {
            const wchar_t* names[]={L"Сфера",L"Куб",L"Узел",L"Тор",L"Цилиндр",L"Пирамида",L"Кристалл",L"НЛО",L"ДНК"};
            for(int i=0;i<9;i++) { int col=i%3, rr=i/3; button(200+i,18+col*(tw+gap),y+rr*33,tw,29,names[i],!imported&&heroShape==i); }
            y+=104; row(210,L"Открыть модель .OBJ",imported); row(211,L"Размер −"); row(212,L"Размер +");
        } else if(tab==1) {
            const wchar_t* mats[]={L"Зеркало",L"Стекло",L"Алмаз",L"Золото",L"Мрамор",L"Хамелеон",L"Кибер-карбон"};
            for(int i=0;i<7;i++) row(220+i,mats[i],heroMaterial==i);
            row(228,L"Текстура: переключить",useTex4K);
            const wchar_t* textures[]={L"Без текстуры",L"Карбон",L"Дамаск",L"Гранит",L"Кирпич",L"Кибер-плата",L"Лава"};
            hud.drawText(20,y,textures[texPreset],hud.fontSmall,125,211,252); y+=22;
            const wchar_t* sizes[]={L"Размер текстуры: 512",L"Размер текстуры: 1024",L"Размер текстуры: 2048",L"Размер текстуры: 4096"};
            row(229,sizes[texTier]);
        } else if(tab==2) {
            row(BTN_EXPLODE,L"Взрыв!  (E)"); row(230,L"Автоматические взрывы",autoExplosions); row(231,L"Звук",audio.enabled); row(232,L"Метеоритный дождь",meteorStorm);
        } else if(tab==3) {
            const wchar_t* maps[]={L"Студия",L"Деревня",L"Мегаполис",L"Паркур",L"Кибер-ночь"};
            for(int i=0;i<5;i++) row(240+i,maps[i],map==i);
            const wchar_t* times[]={L"День",L"Закат",L"Ночь",L"Авто-сутки"};
            for(int i=0;i<4;i++) row(270+i,times[i],timeMode==i);
            row(248,L"Трафик: 0 / 60 / 160 / 360",activeTrafficCount>0);
        } else if(tab==4) {
            row(250,L"Физ-пушка: ЛКМ / ПКМ",cannon); row(251,L"Построить башню");
            row(252,L"Чёрная дыра: притяжение",blackHole); row(253,L"Slow motion 0.2x",slow);
            row(BTN_WATER,L"Вода и плавучесть",waterEnabled); row(254,L"Очистить тела");
            row(255,L"Добавить 40 тел"); row(256,L"Полёт: WASD + Space / Shift",fly);
        } else {
            row(BTN_START_BENCH,benchRunning?L"Остановить тест":L"Тест производительности ПК",benchRunning);
            row(BTN_SAVE_REPORT,L"Сохранить отчёт TXT"); row(260,L"Режим масштабирования");
            hud.drawText(22,y, kUpscalers[activeUpscaler].labelW,hud.fontSmall,125,211,252); y+=25;
            row(BTN_VSYNC,L"VSync",vsyncEnabled); row(261,L"Каркас фигуры",wire); row(262,L"Скриншот BMP (F12)");
            wchar_t metric[128];
            if (renderThreadCpuMs >= 0) std::swprintf(metric,128,L"CPU поток: %.2f мс",renderThreadCpuMs);
            else std::swprintf(metric,128,L"CPU поток: н/д");
            if (y >= 140 && y < winH-40) hud.drawText(22,y,metric,hud.fontSmall,180,210,235); y+=22;
            if (processWorkingSetMiB >= 0) std::swprintf(metric,128,L"Память процесса: %.1f МиБ",processWorkingSetMiB);
            else std::swprintf(metric,128,L"Память процесса: н/д");
            if (y >= 140 && y < winH-40) hud.drawText(22,y,metric,hud.fontSmall,180,210,235); y+=22;
            if (gpuRenderMs >= 0) std::swprintf(metric,128,L"GPU: %.2f мс (с задержкой)",gpuRenderMs);
            else std::swprintf(metric,128,L"GPU: н/д");
            if (y >= 140 && y < winH-40) hud.drawText(22,y,metric,hud.fontSmall,180,210,235); y+=22;
            if (demoPhysicsWallMs >= 0) std::swprintf(metric,128,L"Физика демо: %.2f мс",demoPhysicsWallMs);
            else std::swprintf(metric,128,L"Физика демо: н/д");
            if (y >= 140 && y < winH-40) hud.drawText(22,y,metric,hud.fontSmall,180,210,235); y+=22;
            if (projectPhysicsWallMs >= 0) std::swprintf(metric,128,L"Физика сфер: %.2f мс",projectPhysicsWallMs);
            else std::swprintf(metric,128,L"Физика проекта: н/д");
            if (y >= 140 && y < winH-40) hud.drawText(22,y,metric,hud.fontSmall,180,210,235);
        }
        hud.drawText(20,winH-32,L"Колесо: прокрутка / масштаб",hud.fontSmall,160,185,210);

        // Active Benchmark Stage Progress Banner
        if (benchRunning) {
            int bw = 560, bh2 = 66;
            int bx0 = (winW - bw) / 2, by0 = 102;
            hud.fillRect(bx0, by0, bx0 + bw, by0 + bh2, 12, 19, 36, 232);
            hud.strokeRect(bx0, by0, bx0 + bw, by0 + bh2, 250, 190, 45, 225);
            hud.drawText(bx0 + 16, by0 + 10, kBenchStages[benchStage].titleW, hud.fontMed, 254, 215, 102);

            double totalProg = ((double)benchStage + stageElapsed / (STAGE_WARMUP_SEC + STAGE_MEASURE_SEC)) / 6.0;
            int pw = bw - 32;
            hud.fillRect(bx0 + 16, by0 + 40, bx0 + 16 + pw, by0 + 54, 24, 34, 56, 230);
            hud.fillRect(bx0 + 16, by0 + 40, bx0 + 16 + (int)(pw * std::min(1.0, totalProg)), by0 + 54, 56, 189, 248, 245);
        }

        if (toastTimer > 0.01f && !statusToast.empty()) {
            int tw = 430, th = 34;
            int tx = winW - tw - 14, ty = winH - th - 14;
            hud.fillRect(tx, ty, tx + tw, ty + th, 14, 95, 68, 235);
            hud.strokeRect(tx, ty, tx + tw, ty + th, 74, 222, 128, 235);
            hud.drawText(tx + 14, ty + 8, statusToast.c_str(), hud.fontSmall, 240, 253, 244);
        }

        // Final Benchmark Score Modal Card!
        if (showResultsModal) {
            int mw = std::min(winW - 40, 760);
            int mh = std::min(winH - 120, 430);
            int mx = (winW - mw) / 2;
            int my = (winH - mh) / 2 + 24;
            hud.fillRect(mx, my, mx + mw, my + mh, 9, 14, 26, 244);
            hud.strokeRect(mx, my, mx + mw, my + mh, 56, 189, 248, 235);

            hud.drawText(mx + 24, my + 16, L"РЕЗУЛЬТАТЫ БЕНЧМАРКА ASTRAFORGE 3D v3.3.0", hud.fontTitle, 125, 211, 252);

            wchar_t scoreStr[128];
            std::swprintf(scoreStr, 128, L"ИТОГ: %d ASTRAMARK", totalAstraMarkScore);
            hud.drawText(mx + 24, my + 46, scoreStr, hud.fontBig, 253, 224, 71);

            wchar_t rankStr[180];
            std::swprintf(rankStr, 180, L"Ранг ПК: %ls   |   GPU: %d   |   CPU: %.0f", getRankLabelW(), gpuSubScore, hw.cpuScore);
            hud.drawText(mx + 24, my + 86, rankStr, hud.fontMed, 74, 222, 128);

            int rowY = my + 122;
            for (int i = 0; i < 6; ++i) {
                const StageResult& r = results[i];
                hud.fillRect(mx + 20, rowY, mx + mw - 20, rowY + 32, (i & 1) ? 18 : 14, (i & 1) ? 26 : 20, 42, 220);
                hud.drawText(mx + 28, rowY + 7, kBenchStages[i].titleW, hud.fontSmall, 226, 232, 240);
                wchar_t rLine[128];
                std::swprintf(rLine, 128, L"Avg: %5.1f FPS   |   1%% Low: %5.1f FPS   |   %4.2f мс", r.avgFps, r.low1Fps, r.avgMs);
                hud.drawText(mx + mw - 355, rowY + 7, rLine, hud.fontSmall, 125, 211, 252);
                rowY += 35;
            }

            if (results[0].avgFps > 0.1) {
                double b20 = ((results[1].avgFps - results[0].avgFps) / results[0].avgFps) * 100.0;
                double b15 = ((results[2].avgFps - results[0].avgFps) / results[0].avgFps) * 100.0;
                wchar_t cmpLine[200];
                std::swprintf(cmpLine, 200, L"Ускорение DLSS 2.0 Quality: %+.1f%% к Native   |   Ускорение DLSS 1.5 Quality: %+.1f%% к Native!", b20, b15);
                hud.drawText(mx + 24, rowY + 8, cmpLine, hud.fontMed, 250, 204, 21);
            }

            int closeW = 240, closeH = 36;
            int closeX = mx + mw - closeW - 24, closeY = my + mh - closeH - 16;
            HudButton cb{ BTN_CLOSE_MODAL, { closeX, closeY, closeX + closeW, closeY + closeH }, L"Закрыть окно (ESC)", true, false };
            buttons.push_back(cb);
            hud.fillRect(closeX, closeY, closeX + closeW, closeY + closeH, 14, 116, 184, 240);
            hud.strokeRect(closeX, closeY, closeX + closeW, closeY + closeH, 125, 211, 252, 245);
            hud.drawText(closeX, closeY + closeH / 2, cb.label.c_str(), hud.fontSmall, 255, 255, 255, true, closeW);
        }

        hud.uploadToGL();
    }

    void handleButtonClick(int id) {
        if (id>=100 && id<106) { tab=id-100; panelScroll=0; }
        else if (id>=200 && id<209) { heroShape=id-200; imported=false; }
        else if (id>=220 && id<227) heroMaterial=id-220;
        else if (id>=240 && id<245) { map=id-240; if(map==4) timeMode=2; }
        else if (id>=270 && id<274) timeMode=id-270;
        else switch (id) {
            case 210: openObj(); break;
            case 211: heroScale=std::max(0.3f,heroScale-0.2f); break;
            case 212: heroScale=std::min(3.0f,heroScale+0.2f); break;
            case 228: texPreset=(texPreset+1)%7; useTex4K=texPreset!=0; if(useTex4K) buildAstraTexGL(carbonTex4K,texPreset,texTier); break;
            case 229: texTier=(texTier+1)%4; if(useTex4K) buildAstraTexGL(carbonTex4K,texPreset,texTier); break;
            case 230: autoExplosions=!autoExplosions; break;
            case 231: audio.enabled=!audio.enabled; break;
            case 232: meteorStorm=!meteorStorm; break;
            case 248: activeTrafficCount=activeTrafficCount==0?60:activeTrafficCount==60?160:activeTrafficCount==160?360:0; break;
            case 250: cannon=!cannon; break;
            case 251: makeTower(); break;
            case 252: blackHole=!blackHole; if(blackHole) audio.play(audio.wavBlackHole); break;
            case 253: slow=!slow; break;
            case 254: activeBodyCount=0; break;
            case 255: activeBodyCount=40; respawnBodies(activeBodyCount); break;
            case 256: fly=!fly; break;
            case 260: activeUpscaler=(activeUpscaler+1)%5; hasHistory=false; break;
            case 261: wire=!wire; break;
            case 262: screenshot=true; break;
            case BTN_START_BENCH:
                if (benchRunning) { benchRunning = false; }
                else startBenchmark();
                break;
            case BTN_SR_NATIVE:   activeUpscaler = 0; hasHistory = false; break;
            case BTN_SR_DLSS20_Q: activeUpscaler = 1; hasHistory = false; break;
            case BTN_SR_DLSS20_P: activeUpscaler = 2; hasHistory = false; break;
            case BTN_SR_DLSS15_Q: activeUpscaler = 3; hasHistory = false; break;
            case BTN_SR_DLSS15_U: activeUpscaler = 4; hasHistory = false; break;
            case BTN_MAT_MIRROR:  heroMaterial = 0; break;
            case BTN_MAT_GLASS:   heroMaterial = 1; break;
            case BTN_MAT_GOLD:    heroMaterial = 3; break;
            case BTN_WATER:       waterEnabled = !waterEnabled; break;
            case BTN_EXPLODE: triggerExplosion(Vec3(0.0f, 0.2f, 0.0f)); audio.play(audio.wavExplosion); break;
            case BTN_LOAD_CYCLE:
                if (activeBodyCount < 150) { activeTrafficCount = 240; activeBodyCount = 200; }
                else if (activeBodyCount < 450) { activeTrafficCount = 340; activeBodyCount = 500; }
                else { activeTrafficCount = 140; activeBodyCount = 40; }
                respawnBodies(activeBodyCount);
                break;
            case BTN_VSYNC:       setVsync(!vsyncEnabled); break;
            case BTN_SAVE_REPORT: saveReportToFile(); break;
            case BTN_CLOSE_MODAL: showResultsModal = false; break;
        }
        hudRefreshAccum = 1.0f;
    }

    void toggleFullscreen() {
        DWORD style = (DWORD)GetWindowLongPtrW(hwnd, GWL_STYLE);
        if (!isFullscreen) {
            MONITORINFO mi{ sizeof(mi) };
            if (GetWindowPlacement(hwnd, &wpPrev) && GetMonitorInfoW(MonitorFromWindow(hwnd, MONITOR_DEFAULTTOPRIMARY), &mi)) {
                SetWindowLongPtrW(hwnd, GWL_STYLE, style & ~WS_OVERLAPPEDWINDOW);
                SetWindowPos(hwnd, HWND_TOP, mi.rcMonitor.left, mi.rcMonitor.top,
                             mi.rcMonitor.right - mi.rcMonitor.left, mi.rcMonitor.bottom - mi.rcMonitor.top,
                             SWP_NOOWNERZORDER | SWP_FRAMECHANGED);
                isFullscreen = true;
            }
        } else {
            SetWindowLongPtrW(hwnd, GWL_STYLE, style | WS_OVERLAPPEDWINDOW);
            SetWindowPlacement(hwnd, &wpPrev);
            SetWindowPos(hwnd, nullptr, 0, 0, 0, 0,
                         SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOOWNERZORDER | SWP_FRAMECHANGED);
            isFullscreen = false;
        }
        hasHistory = false;
        hudRefreshAccum = 1.0f;
    }
};

static BenchmarkApp g_App;

static LRESULT CALLBACK WndProc(HWND hWnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    switch (msg) {
        case WM_SIZE: {
            g_App.winW = std::max(1, (int)LOWORD(lParam));
            g_App.winH = std::max(1, (int)HIWORD(lParam));
            g_App.hasHistory = false;
            g_App.hudRefreshAccum = 1.0f;
            return 0;
        }
        case WM_LBUTTONDOWN: {
            int mx = GET_X_LPARAM(lParam), my = GET_Y_LPARAM(lParam);
            for (const HudButton& b : g_App.buttons) {
                if (g_App.showResultsModal && b.id != BTN_CLOSE_MODAL) continue;
                if (mx >= b.rc.left && mx <= b.rc.right && my >= b.rc.top && my <= b.rc.bottom) {
                    g_App.handleButtonClick(b.id);
                    return 0;
                }
            }
            if (g_App.showResultsModal || mx < std::min(310, std::max(220, g_App.winW / 3))) return 0;
            if (g_App.cannon) { g_App.shoot(mx,my,false); return 0; }
            g_App.draggingLMB = true;
            g_App.lastMouse = { mx, my };
            SetCapture(hWnd);
            return 0;
        }
        case WM_RBUTTONDOWN: {
            if (g_App.cannon && GET_X_LPARAM(lParam) > std::min(310,std::max(220,g_App.winW/3))) g_App.shoot(GET_X_LPARAM(lParam),GET_Y_LPARAM(lParam),true);
            return 0;
        }
        case WM_LBUTTONUP: {
            g_App.draggingLMB = false;
            ReleaseCapture();
            return 0;
        }
        case WM_MOUSEMOVE: {
            int mx = GET_X_LPARAM(lParam), my = GET_Y_LPARAM(lParam);
            int newHover = 0;
            for (const HudButton& b : g_App.buttons) {
                if (mx >= b.rc.left && mx <= b.rc.right && my >= b.rc.top && my <= b.rc.bottom) {
                    newHover = b.id; break;
                }
            }
            if (newHover != g_App.hoverBtnId) {
                g_App.hoverBtnId = newHover;
                g_App.hudRefreshAccum = 1.0f;
            }
            if (g_App.draggingLMB) {
                int dx = mx - g_App.lastMouse.x;
                int dy = my - g_App.lastMouse.y;
                g_App.lastMouse = { mx, my };
                g_App.camYaw -= dx * 0.0065f;
                g_App.camPitch = std::max(-0.15f, std::min(1.35f, g_App.camPitch + dy * 0.0065f));
            }
            return 0;
        }
        case WM_MOUSEWHEEL: {
            short delta = GET_WHEEL_DELTA_WPARAM(wParam);
            POINT pt{GET_X_LPARAM(lParam), GET_Y_LPARAM(lParam)}; ScreenToClient(hWnd,&pt);
            if (pt.x < std::min(310,std::max(220,g_App.winW/3))) {
                int contentEnd = g_App.tab == 3 ? 495 : g_App.tab == 4 ? 425 : g_App.tab == 1 ? 510 : 400;
                int maxScroll = std::max(0, contentEnd - (g_App.winH-50));
                g_App.panelScroll=std::max(0,std::min(maxScroll,g_App.panelScroll-(delta/120)*70));
                g_App.hudRefreshAccum=1; return 0;
            }
            g_App.camDist = std::max(3.2f, std::min(24.0f, g_App.camDist - (delta / 120.0f) * 0.65f));
            return 0;
        }
        case WM_KEYDOWN: {
            if (wParam == VK_ESCAPE) {
                if (g_App.showResultsModal) { g_App.showResultsModal = false; g_App.hudRefreshAccum = 1.0f; }
                else if (g_App.benchRunning) { g_App.benchRunning = false; g_App.hudRefreshAccum = 1.0f; }
                else { g_App.running = false; }
            } else if (wParam == 'B') {
                g_App.handleButtonClick(BTN_START_BENCH);
            } else if (wParam == 'E') {
                g_App.handleButtonClick(BTN_EXPLODE);
            } else if (wParam == 'W' && !g_App.fly) {
                g_App.handleButtonClick(BTN_WATER);
            } else if (wParam == 'V') {
                g_App.handleButtonClick(BTN_VSYNC);
            } else if (wParam >= '1' && wParam <= '5') {
                g_App.activeUpscaler = (int)(wParam - '1');
                g_App.hasHistory = false;
                g_App.hudRefreshAccum = 1.0f;
            } else if (wParam == VK_F12) {
                g_App.screenshot = true;
            } else if (wParam == VK_F11) {
                g_App.toggleFullscreen();
            }
            return 0;
        }
        case WM_DESTROY:
        case WM_CLOSE:
            g_App.running = false;
            PostQuitMessage(0);
            return 0;
    }
    return DefWindowProcW(hWnd, msg, wParam, lParam);
}

static bool initOpenGL33Context(HWND hwnd, HDC& outDC, HGLRC& outRC) {
    outDC = GetDC(hwnd);
    PIXELFORMATDESCRIPTOR pfd{};
    pfd.nSize = sizeof(pfd);
    pfd.nVersion = 1;
    pfd.dwFlags = PFD_DRAW_TO_WINDOW | PFD_SUPPORT_OPENGL | PFD_DOUBLEBUFFER;
    pfd.iPixelType = PFD_TYPE_RGBA;
    pfd.cColorBits = 32;
    pfd.cDepthBits = 24;
    pfd.cStencilBits = 8;
    pfd.iLayerType = PFD_MAIN_PLANE;

    int pf = ChoosePixelFormat(outDC, &pfd);
    if (!pf || !SetPixelFormat(outDC, pf, &pfd)) return false;

    HGLRC legacyRC = wglCreateContext(outDC);
    if (!legacyRC || !wglMakeCurrent(outDC, legacyRC)) return false;

    auto wglCreateContextAttribsARB =
        (PFNWGLCREATECONTEXTATTRIBSARBPROC)wglGetProcAddress("wglCreateContextAttribsARB");

    if (wglCreateContextAttribsARB) {
        const int attribs[] = {
            WGL_CONTEXT_MAJOR_VERSION_ARB, 3,
            WGL_CONTEXT_MINOR_VERSION_ARB, 3,
            WGL_CONTEXT_PROFILE_MASK_ARB,  WGL_CONTEXT_CORE_PROFILE_BIT_ARB,
            0
        };
        HGLRC coreRC = wglCreateContextAttribsARB(outDC, nullptr, attribs);
        if (coreRC) {
            wglMakeCurrent(nullptr, nullptr);
            wglDeleteContext(legacyRC);
            wglMakeCurrent(outDC, coreRC);
            outRC = coreRC;
            return glfn::loadAll();
        }
    }
    outRC = legacyRC;
    return glfn::loadAll();
}

static void enablePerMonitorDPI() {
    HMODULE u32 = GetModuleHandleA("user32.dll");
    if (u32) {
        typedef BOOL(WINAPI* SetDpiCtxFn)(HANDLE);
        auto fn = (SetDpiCtxFn)GetProcAddress(u32, "SetProcessDpiAwarenessContext");
        if (fn && fn((HANDLE)-4)) return; // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2
        typedef BOOL(WINAPI* SetDpiAwareFn)(void);
        auto fn2 = (SetDpiAwareFn)GetProcAddress(u32, "SetProcessDPIAware");
        if (fn2) fn2();
    }
}

int WINAPI WinMain(HINSTANCE hInst, HINSTANCE, LPSTR lpCmdLine, int nCmdShow) {
    timeBeginPeriod(1);
    enablePerMonitorDPI();

    detectCPUAndRAM(g_App.hw);
    runMultiCoreCpuBenchmark(g_App.hw);

    bool cliMode = (lpCmdLine && std::strstr(lpCmdLine, "--cli") != nullptr);
    bool autoBench = (lpCmdLine && std::strstr(lpCmdLine, "--auto") != nullptr);
    if (cliMode) {
        g_App.totalAstraMarkScore = (int)std::round(g_App.hw.cpuScore);
        g_App.saveReportToFile();
        timeEndPeriod(1);
        return 0;
    }

    WNDCLASSEXW wc{};
    wc.cbSize = sizeof(wc);
    wc.style = CS_HREDRAW | CS_VREDRAW | CS_OWNDC;
    wc.lpfnWndProc = WndProc;
    wc.hInstance = hInst;
    wc.hIcon = LoadIconW(hInst, MAKEINTRESOURCEW(1));
    wc.hCursor = LoadCursor(nullptr, IDC_ARROW);
    wc.lpszClassName = L"AstraForge3DBenchmarkWnd";
    RegisterClassExW(&wc);

    RECT wr{ 0, 0, g_App.winW, g_App.winH };
    AdjustWindowRect(&wr, WS_OVERLAPPEDWINDOW, FALSE);
    g_App.hwnd = CreateWindowExW(
        0, wc.lpszClassName,
        L"AstraForge 3D — PC Studio & Sandbox",
        WS_OVERLAPPEDWINDOW | WS_VISIBLE,
        CW_USEDEFAULT, CW_USEDEFAULT,
        wr.right - wr.left, wr.bottom - wr.top,
        nullptr, nullptr, hInst, nullptr
    );
    if (!g_App.hwnd) return 1;

    if (!initOpenGL33Context(g_App.hwnd, g_App.hdc, g_App.hglrc)) {
        MessageBoxW(g_App.hwnd,
                    L"Не удалось инициализировать OpenGL 3.3 Core Profile.\nОбновите драйвер видеокарты NVIDIA / AMD / Intel.",
                    L"AstraForge 3D Benchmark", MB_ICONERROR | MB_OK);
        return 2;
    }

    const char* rend = (const char*)glGetString(GL_RENDERER);
    const char* vend = (const char*)glGetString(GL_VENDOR);
    const char* ver  = (const char*)glGetString(GL_VERSION);
    if (rend) std::snprintf(g_App.hw.gpuName, sizeof(g_App.hw.gpuName), "%s", rend);
    if (vend) std::snprintf(g_App.hw.gpuVendor, sizeof(g_App.hw.gpuVendor), "%s", vend);
    if (ver)  std::snprintf(g_App.hw.glVersion, sizeof(g_App.hw.glVersion), "%s", ver);
    if (g_App.gpuQueryBackend.load(ver)) g_App.gpuTimer.init(g_App.gpuQueryBackend);

    // Query Dedicated VRAM (NVIDIA / AMD)
    GLint vramKB = 0;
    glGetIntegerv(GL_GPU_MEMORY_INFO_TOTAL_AVAILABLE_MEMORY_NVX, &vramKB);
    if (glGetError() == GL_NO_ERROR && vramKB > 0) {
        g_App.hw.vramMB = vramKB / 1024;
    } else {
        GLint atiMem[4] = {0};
        glGetIntegerv(GL_VBO_FREE_MEMORY_ATI, atiMem);
        if (glGetError() == GL_NO_ERROR && atiMem[0] > 0) g_App.hw.vramMB = atiMem[0] / 1024;
    }

    char shaderErr[2048] = {0};
    if (!g_App.skyProg.compile(AstraPCShaders::SKY_VERT, AstraPCShaders::SKY_FRAG, shaderErr, sizeof(shaderErr)) ||
        !g_App.pbrProg.compile(AstraPCShaders::PBR_LITERAY_VERT, AstraPCShaders::PBR_LITERAY_FRAG, shaderErr, sizeof(shaderErr)) ||
        !g_App.waterProg.compile(AstraPCShaders::WATER_VERT, AstraPCShaders::WATER_FRAG, shaderErr, sizeof(shaderErr)) ||
        !g_App.vfxProg.compile(AstraPCShaders::VFX_VERT, AstraPCShaders::VFX_FRAG, shaderErr, sizeof(shaderErr)) ||
        !g_App.postProg.compile(AstraPCShaders::POST_CAS_VERT, AstraPCShaders::POST_CAS_FRAG, shaderErr, sizeof(shaderErr)) ||
        !g_App.hudProg.compile(AstraPCShaders::HUD_VERT, AstraPCShaders::HUD_FRAG, shaderErr, sizeof(shaderErr))) {
        wchar_t wErr[2200];
        std::swprintf(wErr, 2200, L"Ошибка компиляции шейдера GLSL 330:\n%hs", shaderErr);
        MessageBoxW(g_App.hwnd, wErr, L"AstraForge 3D Shader Error", MB_ICONERROR | MB_OK);
        return 3;
    }

    glfn::GenVertexArrays(1, &g_App.emptyVao);

    glfn::GenVertexArrays(1, &g_App.vfxVao);
    glfn::GenBuffers(1, &g_App.vfxVbo);
    glfn::BindVertexArray(g_App.vfxVao);
    glfn::BindBuffer(GL_ARRAY_BUFFER, g_App.vfxVbo);
    glfn::EnableVertexAttribArray(0);
    glfn::VertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, 11 * sizeof(float), (void*)0);
    glfn::EnableVertexAttribArray(1);
    glfn::VertexAttribPointer(1, 2, GL_FLOAT, GL_FALSE, 11 * sizeof(float), (void*)(3 * sizeof(float)));
    glfn::EnableVertexAttribArray(2);
    glfn::VertexAttribPointer(2, 4, GL_FLOAT, GL_FALSE, 11 * sizeof(float), (void*)(5 * sizeof(float)));
    glfn::EnableVertexAttribArray(3);
    glfn::VertexAttribPointer(3, 2, GL_FLOAT, GL_FALSE, 11 * sizeof(float), (void*)(9 * sizeof(float)));
    glfn::BindVertexArray(0);

    buildBoxMesh(g_App.boxMesh);
    buildSphereMesh(g_App.sphereMesh, 0.5f, 48, 28);
    buildTorusKnotMesh(g_App.knotMesh, 168, 32);
    buildGridMesh(g_App.floorMesh, 38.0f, 2);
    buildGridMesh(g_App.waterMesh, 36.0f, 84);
    buildSphereMesh(g_App.heroMeshes[0],1.0f,64,36);
    buildBoxMesh(g_App.heroMeshes[1],0.8f,0.8f,0.8f);
    buildTorusKnotMesh(g_App.heroMeshes[2]);
    buildTorusMesh(g_App.heroMeshes[3]); buildCylinderMesh(g_App.heroMeshes[4]);
    buildPyramidCrystalMesh(g_App.heroMeshes[5],false); buildPyramidCrystalMesh(g_App.heroMeshes[6],true);
    buildUfoSaucerMesh(g_App.heroMeshes[7]); buildDnaHelixMesh(g_App.heroMeshes[8]);
    g_App.carbonTex4K = createAstraTexCarbon4K(); g_App.audio.init();
    g_App.hud.initGDI();
    g_App.initWorld();
#ifdef ASTRA_PROJECT_BUILD
    g_App.map = ASTRA_PROJECT_MAP;
    g_App.activeTrafficCount = 0;
    if(!projectPhysics.initialize(ASTRA_PHYSICS_BODIES,ASTRA_PHYSICS_ENTITIES,ASTRA_PHYSICS_COUNT,ASTRA_PHYSICS_TYPES,ASTRA_PHYSICS_STATICS,ASTRA_PHYSICS_STATIC_COUNT,ASTRA_PHYSICS_MATERIALS,ASTRA_PHYSICS_STATIC_ENTITIES)) {
        MessageBoxW(g_App.hwnd,L"Project physics inputs are invalid.",L"AstraForge",MB_OK|MB_ICONERROR);timeEndPeriod(1);return 1;
    }
    for(int i=0;i<ASTRA_PROJECT_COUNT;i++)std::memcpy(projectWorld[i],ASTRA_PROJECT_OBJECTS[i].model,sizeof(projectWorld[i]));
#ifdef ASTRA_PROJECT_SCRIPT_RUNTIME
    if(MessageBoxW(g_App.hwnd,L"This scene contains JavaScript. Scripts are not an OS security sandbox. Run only code you trust. Continue?",L"AstraForge Script Warning",MB_YESNO|MB_ICONWARNING|MB_DEFBUTTON2)!=IDYES){timeEndPeriod(1);return 1;}
    if(!projectScriptScene.initialize(ASTRA_PROJECT_NODES,ASTRA_PROJECT_COUNT,ASTRA_PROJECT_SCRIPTS,ASTRA_PROJECT_SCRIPT_COUNT) || !projectScriptScene.copy(projectWorld)) {
        const auto failure=projectScriptScene.lastFailure();wchar_t message[256];
        if(failure.phase==AstraProjectScriptScene::Phase::Script && failure.node>=0 && failure.scene==astra_scene::Status::ScriptFailure)
            std::swprintf(message,256,L"Failed to load script %d on object %d: %ls. Check the source and runtime limits.",failure.script+1,failure.node+1,projectScriptStatus(failure.detail));
        else std::swprintf(message,256,L"Script scene could not initialize (stage %d, object %d, runtime status %d).",(int)failure.phase,failure.node+1,(int)failure.scene);
        MessageBoxW(g_App.hwnd,message,L"AstraForge",MB_OK|MB_ICONERROR);timeEndPeriod(1);return 1;
    }
#endif
    for(int i=0;i<6;++i) {
        const AstraPrimitiveMesh& m=ASTRA_PRIMITIVES[i];
        if(m.vertices)projectPrimitives[i].upload(std::vector<float>(m.vertices,m.vertices+m.vertexValues),
                                                  std::vector<uint32_t>(m.indices,m.indices+m.indexCount));
    }
    for(int i=0;i<ASTRA_PROJECT_MESH_COUNT;++i) {
        const AstraProjectMesh& m=ASTRA_PROJECT_MESHES[i];
        projectMeshes[i].upload(std::vector<float>(m.vertices,m.vertices+m.vertexValues),
                                std::vector<uint32_t>(m.indices,m.indices+m.indexCount));
        if(m.image && !(projectTextures[i]=astraLoadProjectTexture(m))) {
            MessageBoxW(g_App.hwnd,L"Failed to decode or upload a project texture.",L"AstraForge",MB_OK|MB_ICONERROR);
            timeEndPeriod(1);return 1;
        }
    }
#endif
    g_App.setVsync(false); // Uncap FPS immediately so user sees real GPU performance!

    ShowWindow(g_App.hwnd, nCmdShow);
    RECT rcClient{};
    GetClientRect(g_App.hwnd, &rcClient);
    g_App.winW = std::max(64, (int)(rcClient.right - rcClient.left));
    g_App.winH = std::max(64, (int)(rcClient.bottom - rcClient.top));

    if (autoBench) {
        g_App.autoExitAfterBench = (std::strstr(lpCmdLine, "--exit") != nullptr);
        g_App.startBenchmark();
    }

    LARGE_INTEGER qpcFreq{}, nowCounter{};
    FrameIntervalClock frameClock;
    if(!QueryPerformanceFrequency(&qpcFreq) || qpcFreq.QuadPart<=0)qpcFreq.QuadPart=0;
    // The first frame establishes a start baseline; it is not an interval.

    double statAccumSec = 0.0;
    double memorySampleSec = 1.0;
    std::vector<double> rollingWindow;
    rollingWindow.reserve(512);

    MSG msg{};
    while (g_App.running) {
        while (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
            if (msg.message == WM_QUIT) g_App.running = false;
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        if (!g_App.running) break;

        if(qpcFreq.QuadPart<=0 && !QueryPerformanceFrequency(&qpcFreq))qpcFreq.QuadPart=0;
        const bool clockOk=qpcFreq.QuadPart>0 && QueryPerformanceCounter(&nowCounter);
        double frameInterval=0;
        const bool hasInterval=frameClock.sample(clockOk,nowCounter.QuadPart,qpcFreq.QuadPart,frameInterval);
        // A fallback keeps simulation responsive but never becomes an FPS sample.
        const double dt=hasInterval ? std::min(frameInterval,0.25) : 1.0/60.0;
        g_App.hudRefreshAccum += (float)dt;
        if(hasInterval) {
            float ms=(float)(frameInterval*1000.0);
            g_App.frameMsRing[g_App.ringHead]=ms;
            g_App.ringHead=(g_App.ringHead+1)%BenchmarkApp::GRAPH_LEN;
            if(g_App.ringCount<BenchmarkApp::GRAPH_LEN)++g_App.ringCount;
            statAccumSec+=frameInterval;rollingWindow.push_back(frameInterval);
            if(statAccumSec>=0.25) {
                const FrameStatistics stats=measureFrameStatistics(rollingWindow);
                g_App.liveFps=stats.available?stats.fps:-1.0;
                g_App.liveMs=stats.frameMs;g_App.liveLow1Fps=stats.low1Fps;
                rollingWindow.clear();statAccumSec=0.0;
            }
        } else {
            // Do not display a previous window after a lost/invalid clock.
            statAccumSec=0.0;rollingWindow.clear();g_App.ringHead=0;g_App.ringCount=0;
            g_App.liveFps=-1.0;g_App.liveMs=0.0;g_App.liveLow1Fps=0.0;
        }

        LARGE_INTEGER workStart{}, workEnd{};
        bool workClock=qpcFreq.QuadPart>0 && QueryPerformanceCounter(&workStart);
        double cpuStart=0, cpuEnd=0;
        bool cpuAvailable=readRenderThreadCpuMs(cpuStart);
#ifdef ASTRA_PROJECT_BUILD
        // Physics first on both Windows and Android. Script queries observe the
        // completed fixed steps for this frame; there is no interpolated state.
        if(ASTRA_PHYSICS_COUNT) {
            LARGE_INTEGER physicsStart{},physicsEnd{};
            bool projectClock=qpcFreq.QuadPart>0 && QueryPerformanceCounter(&physicsStart);
            if(!projectPhysics.advance(dt)) {MessageBoxW(g_App.hwnd,L"Project physics failed due to invalid state.",L"AstraForge",MB_OK|MB_ICONERROR);break;}
            g_App.projectPhysicsWallMs=projectClock && QueryPerformanceCounter(&physicsEnd) && physicsEnd.QuadPart>=physicsStart.QuadPart
                ? 1000.0*(physicsEnd.QuadPart-physicsStart.QuadPart)/(double)qpcFreq.QuadPart : -1.0;
        }
#ifdef ASTRA_PROJECT_SCRIPT_RUNTIME
        auto scriptRaycaster=astra_script_physics::project(projectPhysics);
        if(!projectScriptScene.advance(dt,projectWorld,ASTRA_PHYSICS_STATIC_COUNT?&scriptRaycaster:nullptr)) {
            MessageBoxW(g_App.hwnd,L"Script scene transform exceeded runtime limits.",L"AstraForge",MB_OK|MB_ICONERROR);break;
        }
        for(int i=0;i<ASTRA_PROJECT_SCRIPT_COUNT;i++) {
            astra_scene::ScriptResult result{};
            if(projectScriptScene.scriptResult(i,result) && !result.enabled && !(reportedScriptFailures & (1u<<i))) {
                reportedScriptFailures|=1u<<i;wchar_t message[160];
                std::swprintf(message,160,L"Script %d on object %d disabled: %ls",i+1,result.node+1,projectScriptStatus(result.status));
                g_App.statusToast=message;g_App.toastTimer=6;g_App.hudRefreshAccum=1;
            }
        }
#else
        if (ASTRA_PROJECT_ANIM) {
            projectTime += dt;
            astraAnimate(ASTRA_PROJECT_NODES, ASTRA_PROJECT_COUNT, projectTime, projectWorld);
        }
#endif
        if(ASTRA_PHYSICS_COUNT) {
            LARGE_INTEGER applyStart{},applyEnd{};
            bool applyClock=qpcFreq.QuadPart>0 && QueryPerformanceCounter(&applyStart);
            if(!projectPhysics.apply(projectWorld,ASTRA_PROJECT_COUNT)) {MessageBoxW(g_App.hwnd,L"Project physics node mapping is invalid.",L"AstraForge",MB_OK|MB_ICONERROR);break;}
            if(g_App.projectPhysicsWallMs>=0 && applyClock && QueryPerformanceCounter(&applyEnd) && applyEnd.QuadPart>=applyStart.QuadPart)
                g_App.projectPhysicsWallMs+=1000.0*(applyEnd.QuadPart-applyStart.QuadPart)/(double)qpcFreq.QuadPart;
            else g_App.projectPhysicsWallMs=-1.0;
        }
#endif
        g_App.stepSimulation((float)dt,frameInterval);
        g_App.renderFrame();
        g_App.frameWorkWallMs=workClock && QueryPerformanceCounter(&workEnd) && workEnd.QuadPart>=workStart.QuadPart
            ? 1000.0*(workEnd.QuadPart-workStart.QuadPart)/(double)qpcFreq.QuadPart : -1.0;
        g_App.renderThreadCpuMs=cpuAvailable && readRenderThreadCpuMs(cpuEnd) && cpuEnd>=cpuStart ? cpuEnd-cpuStart : -1.0;
        memorySampleSec+=dt;
        if(memorySampleSec>=0.5) {
            PROCESS_MEMORY_COUNTERS pm{}; pm.cb=sizeof(pm);
            g_App.processWorkingSetMiB=GetProcessMemoryInfo(GetCurrentProcess(),&pm,sizeof(pm)) ? (double)pm.WorkingSetSize/(1024.0*1024.0) : -1.0;
            memorySampleSec=0.0;
        }
    }

#ifdef ASTRA_PROJECT_BUILD
    for(int i=0;i<6;i++) projectPrimitives[i].destroy();
    for(int i=0;i<ASTRA_PROJECT_MESH_COUNT;i++) {projectMeshes[i].destroy();if(projectTextures[i])glDeleteTextures(1,&projectTextures[i]);}
#endif
    g_App.gpuTimer.shutdown();
    g_App.fbo.destroy();
    timeEndPeriod(1);
    return 0;
}
