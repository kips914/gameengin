#pragma once
#include "gl_loader.hpp"
#include <mmsystem.h>
#include <commdlg.h>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <vector>
#include <string>
#include <algorithm>

static constexpr float AF_PI = 3.14159265358979323846f;

struct Vec3 {
    float x, y, z;
    Vec3() : x(0), y(0), z(0) {}
    Vec3(float X, float Y, float Z) : x(X), y(Y), z(Z) {}
    Vec3 operator+(const Vec3& b) const { return Vec3(x + b.x, y + b.y, z + b.z); }
    Vec3 operator-(const Vec3& b) const { return Vec3(x - b.x, y - b.y, z - b.z); }
    Vec3 operator*(float s) const { return Vec3(x * s, y * s, z * s); }
};

static inline float dot3(const Vec3& a, const Vec3& b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline Vec3 cross3(const Vec3& a, const Vec3& b) {
    return Vec3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}
static inline float len3(const Vec3& v) { return std::sqrt(dot3(v, v)); }
static inline Vec3 norm3(const Vec3& v) {
    float l = len3(v);
    return (l > 1e-6f) ? Vec3(v.x / l, v.y / l, v.z / l) : Vec3(0, 1, 0);
}

struct Mat4 {
    float m[16];
    static Mat4 identity() {
        Mat4 r{};
        r.m[0] = r.m[5] = r.m[10] = r.m[15] = 1.0f;
        return r;
    }
    static Mat4 perspective(float fovRad, float aspect, float zn, float zf) {
        Mat4 r{};
        float f = 1.0f / std::tan(fovRad * 0.5f);
        r.m[0] = f / std::max(0.05f, aspect);
        r.m[5] = f;
        r.m[10] = (zf + zn) / (zn - zf);
        r.m[11] = -1.0f;
        r.m[14] = (2.0f * zf * zn) / (zn - zf);
        return r;
    }
    static Mat4 lookAt(const Vec3& eye, const Vec3& center, const Vec3& up) {
        Vec3 f = norm3(center - eye);
        Vec3 s = norm3(cross3(f, up));
        Vec3 u = cross3(s, f);
        Mat4 r = identity();
        r.m[0] = s.x;  r.m[4] = s.y;  r.m[8]  = s.z;
        r.m[1] = u.x;  r.m[5] = u.y;  r.m[9]  = u.z;
        r.m[2] = -f.x; r.m[6] = -f.y; r.m[10] = -f.z;
        r.m[12] = -dot3(s, eye);
        r.m[13] = -dot3(u, eye);
        r.m[14] =  dot3(f, eye);
        return r;
    }
    static Mat4 mul(const Mat4& a, const Mat4& b) {
        Mat4 r{};
        for (int c = 0; c < 4; ++c) {
            for (int row = 0; row < 4; ++row) {
                r.m[c * 4 + row] =
                    a.m[0 * 4 + row] * b.m[c * 4 + 0] +
                    a.m[1 * 4 + row] * b.m[c * 4 + 1] +
                    a.m[2 * 4 + row] * b.m[c * 4 + 2] +
                    a.m[3 * 4 + row] * b.m[c * 4 + 3];
            }
        }
        return r;
    }
    static Mat4 trs(const Vec3& pos, const Vec3& rotEuler, const Vec3& scl) {
        float cx = std::cos(rotEuler.x), sx = std::sin(rotEuler.x);
        float cy = std::cos(rotEuler.y), sy = std::sin(rotEuler.y);
        float cz = std::cos(rotEuler.z), sz = std::sin(rotEuler.z);
        Mat4 r = identity();
        r.m[0] = (cy * cz) * scl.x;
        r.m[1] = (cy * sz) * scl.x;
        r.m[2] = (-sy) * scl.x;
        r.m[4] = (sx * sy * cz - cx * sz) * scl.y;
        r.m[5] = (sx * sy * sz + cx * cz) * scl.y;
        r.m[6] = (sx * cy) * scl.y;
        r.m[8] = (cx * sy * cz + sx * sz) * scl.z;
        r.m[9] = (cx * sy * sz - sx * cz) * scl.z;
        r.m[10] = (cx * cy) * scl.z;
        r.m[12] = pos.x;
        r.m[13] = pos.y;
        r.m[14] = pos.z;
        return r;
    }
    static Mat4 invert(const Mat4& in) {
        float inv[16], det;
        const float* m = in.m;
        inv[0] = m[5]*m[10]*m[15] - m[5]*m[11]*m[14] - m[9]*m[6]*m[15] + m[9]*m[7]*m[14] + m[13]*m[6]*m[11] - m[13]*m[7]*m[10];
        inv[4] = -m[4]*m[10]*m[15] + m[4]*m[11]*m[14] + m[8]*m[6]*m[15] - m[8]*m[7]*m[14] - m[12]*m[6]*m[11] + m[12]*m[7]*m[10];
        inv[8] = m[4]*m[9]*m[15] - m[4]*m[11]*m[13] - m[8]*m[5]*m[15] + m[8]*m[7]*m[13] + m[12]*m[5]*m[11] - m[12]*m[7]*m[9];
        inv[12] = -m[4]*m[9]*m[14] + m[4]*m[10]*m[13] + m[8]*m[5]*m[14] - m[8]*m[6]*m[13] - m[12]*m[5]*m[10] + m[12]*m[6]*m[9];
        inv[1] = -m[1]*m[10]*m[15] + m[1]*m[11]*m[14] + m[9]*m[2]*m[15] - m[9]*m[3]*m[14] - m[13]*m[2]*m[11] + m[13]*m[3]*m[10];
        inv[5] = m[0]*m[10]*m[15] - m[0]*m[11]*m[14] - m[8]*m[2]*m[15] + m[8]*m[3]*m[14] + m[12]*m[2]*m[11] - m[12]*m[3]*m[10];
        inv[9] = -m[0]*m[9]*m[15] + m[0]*m[11]*m[13] + m[8]*m[1]*m[15] - m[8]*m[3]*m[13] - m[12]*m[1]*m[11] + m[12]*m[3]*m[9];
        inv[13] = m[0]*m[9]*m[14] - m[0]*m[10]*m[13] - m[8]*m[1]*m[14] + m[8]*m[2]*m[13] + m[12]*m[1]*m[10] - m[12]*m[2]*m[9];
        inv[2] = m[1]*m[6]*m[15] - m[1]*m[7]*m[14] - m[5]*m[2]*m[15] + m[5]*m[3]*m[14] + m[13]*m[2]*m[7] - m[13]*m[3]*m[6];
        inv[6] = -m[0]*m[6]*m[15] + m[0]*m[7]*m[14] + m[4]*m[2]*m[15] - m[4]*m[3]*m[14] - m[12]*m[2]*m[7] + m[12]*m[3]*m[6];
        inv[10] = m[0]*m[5]*m[15] - m[0]*m[7]*m[13] - m[4]*m[1]*m[15] + m[4]*m[3]*m[13] + m[12]*m[1]*m[7] - m[12]*m[3]*m[5];
        inv[14] = -m[0]*m[5]*m[14] + m[0]*m[6]*m[13] + m[4]*m[1]*m[14] - m[4]*m[2]*m[13] - m[12]*m[1]*m[6] + m[12]*m[2]*m[5];
        inv[3] = -m[1]*m[6]*m[11] + m[1]*m[7]*m[10] + m[5]*m[2]*m[11] - m[5]*m[3]*m[10] - m[9]*m[2]*m[7] + m[9]*m[3]*m[6];
        inv[7] = m[0]*m[6]*m[11] - m[0]*m[7]*m[10] - m[4]*m[2]*m[11] + m[4]*m[3]*m[10] + m[8]*m[2]*m[7] - m[8]*m[3]*m[6];
        inv[11] = -m[0]*m[5]*m[11] + m[0]*m[7]*m[9] + m[4]*m[1]*m[11] - m[4]*m[3]*m[9] - m[8]*m[1]*m[7] + m[8]*m[3]*m[5];
        inv[15] = m[0]*m[5]*m[10] - m[0]*m[6]*m[9] - m[4]*m[1]*m[10] + m[4]*m[2]*m[9] + m[8]*m[1]*m[6] - m[8]*m[2]*m[5];
        det = m[0]*inv[0] + m[1]*inv[4] + m[2]*inv[8] + m[3]*inv[12];
        Mat4 out = identity();
        if (std::fabs(det) < 1e-8f) return out;
        det = 1.0f / det;
        for (int i = 0; i < 16; ++i) out.m[i] = inv[i] * det;
        return out;
    }
};

// ============================================================================
// MeshGL with Solid Triangles + Wireframe Lines
// ============================================================================
struct MeshGL {
    GLuint vao = 0, vbo = 0, ebo = 0, wireVao = 0, wireEbo = 0;
    int indexCount = 0;
    int wireIndexCount = 0;
    int triCount = 0;

    void destroy() {
        if (vao) glfn::DeleteVertexArrays(1, &vao);
        if (wireVao) glfn::DeleteVertexArrays(1, &wireVao);
        if (vbo) glfn::DeleteBuffers(1, &vbo);
        if (ebo) glfn::DeleteBuffers(1, &ebo);
        if (wireEbo) glfn::DeleteBuffers(1, &wireEbo);
        vao = wireVao = vbo = ebo = wireEbo = 0;
        indexCount = wireIndexCount = triCount = 0;
    }

    void upload(const std::vector<float>& verts8, const std::vector<uint32_t>& idx) {
        destroy();
        indexCount = (int)idx.size();
        triCount = indexCount / 3;

        std::vector<uint32_t> wIdx;
        wIdx.reserve(idx.size() * 2);
        for (size_t i = 0; i + 2 < idx.size(); i += 3) {
            wIdx.insert(wIdx.end(), { idx[i], idx[i+1], idx[i+1], idx[i+2], idx[i+2], idx[i] });
        }
        wireIndexCount = (int)wIdx.size();

        glfn::GenVertexArrays(1, &vao);
        glfn::GenBuffers(1, &vbo);
        glfn::GenBuffers(1, &ebo);
        glfn::BindVertexArray(vao);
        glfn::BindBuffer(GL_ARRAY_BUFFER, vbo);
        glfn::BufferData(GL_ARRAY_BUFFER, verts8.size() * sizeof(float), verts8.data(), GL_STATIC_DRAW);
        glfn::BindBuffer(GL_ELEMENT_ARRAY_BUFFER, ebo);
        glfn::BufferData(GL_ELEMENT_ARRAY_BUFFER, idx.size() * sizeof(uint32_t), idx.data(), GL_STATIC_DRAW);
        glfn::EnableVertexAttribArray(0);
        glfn::VertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, 8 * sizeof(float), (void*)0);
        glfn::EnableVertexAttribArray(1);
        glfn::VertexAttribPointer(1, 3, GL_FLOAT, GL_FALSE, 8 * sizeof(float), (void*)(3 * sizeof(float)));
        glfn::EnableVertexAttribArray(2);
        glfn::VertexAttribPointer(2, 2, GL_FLOAT, GL_FALSE, 8 * sizeof(float), (void*)(6 * sizeof(float)));

        glfn::GenVertexArrays(1, &wireVao);
        glfn::GenBuffers(1, &wireEbo);
        glfn::BindVertexArray(wireVao);
        glfn::BindBuffer(GL_ARRAY_BUFFER, vbo);
        glfn::BindBuffer(GL_ELEMENT_ARRAY_BUFFER, wireEbo);
        glfn::BufferData(GL_ELEMENT_ARRAY_BUFFER, wIdx.size() * sizeof(uint32_t), wIdx.data(), GL_STATIC_DRAW);
        glfn::EnableVertexAttribArray(0);
        glfn::VertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, 8 * sizeof(float), (void*)0);
        glfn::BindVertexArray(0);
    }

    void draw() const {
        if (!vao || indexCount <= 0) return;
        glfn::BindVertexArray(vao);
        glDrawElements(GL_TRIANGLES, indexCount, GL_UNSIGNED_INT, nullptr);
    }

    void drawWire() const {
        if (!wireVao || wireIndexCount <= 0) return;
        glfn::BindVertexArray(wireVao);
        glDrawElements(GL_LINES, wireIndexCount, GL_UNSIGNED_INT, nullptr);
    }
};

// ============================================================================
// Procedural 3D Shapes (All Phone Shapes + PC Bonus UFO & DNA Helix!)
// ============================================================================
static inline void buildBoxMesh(MeshGL& out, float hx = 0.5f, float hy = 0.5f, float hz = 0.5f) {
    struct Face { Vec3 n, u, v; };
    const Face faces[6] = {
        { Vec3( 0, 0, 1), Vec3(1, 0, 0), Vec3(0, 1, 0) },
        { Vec3( 0, 0,-1), Vec3(-1,0, 0), Vec3(0, 1, 0) },
        { Vec3( 0, 1, 0), Vec3(1, 0, 0), Vec3(0, 0,-1) },
        { Vec3( 0,-1, 0), Vec3(1, 0, 0), Vec3(0, 0, 1) },
        { Vec3( 1, 0, 0), Vec3(0, 0,-1), Vec3(0, 1, 0) },
        { Vec3(-1, 0, 0), Vec3(0, 0, 1), Vec3(0, 1, 0) }
    };
    std::vector<float> v;
    std::vector<uint32_t> idx;
    for (int f = 0; f < 6; ++f) {
        uint32_t base = (uint32_t)(v.size() / 8);
        const float su[4] = {-1, 1, 1, -1};
        const float sv[4] = {-1, -1, 1, 1};
        for (int c = 0; c < 4; ++c) {
            Vec3 p = faces[f].n + faces[f].u * su[c] + faces[f].v * sv[c];
            v.insert(v.end(), { p.x * hx, p.y * hy, p.z * hz, faces[f].n.x, faces[f].n.y, faces[f].n.z,
                                su[c] * 0.5f + 0.5f, sv[c] * 0.5f + 0.5f });
        }
        idx.insert(idx.end(), { base, base + 1, base + 2, base, base + 2, base + 3 });
    }
    out.upload(v, idx);
}

static inline void buildSphereMesh(MeshGL& out, float rad, int segU = 64, int segV = 36) {
    std::vector<float> v;
    std::vector<uint32_t> idx;
    for (int y = 0; y <= segV; ++y) {
        float vv = (float)y / (float)segV;
        float phi = vv * AF_PI;
        for (int x = 0; x <= segU; ++x) {
            float uu = (float)x / (float)segU;
            float theta = uu * 2.0f * AF_PI;
            Vec3 n(std::sin(phi) * std::cos(theta), std::cos(phi), std::sin(phi) * std::sin(theta));
            v.insert(v.end(), { n.x * rad, n.y * rad, n.z * rad, n.x, n.y, n.z, uu * 2.0f, vv * 2.0f });
        }
    }
    for (int y = 0; y < segV; ++y) {
        for (int x = 0; x < segU; ++x) {
            uint32_t i0 = y * (segU + 1) + x, i1 = i0 + 1;
            uint32_t i2 = i0 + (segU + 1),   i3 = i2 + 1;
            idx.insert(idx.end(), { i0, i1, i2, i1, i3, i2 });
        }
    }
    out.upload(v, idx);
}

static inline void buildTorusMesh(MeshGL& out, float R = 0.72f, float r = 0.28f, int segU = 72, int segV = 36) {
    std::vector<float> v;
    std::vector<uint32_t> idx;
    for (int i = 0; i <= segU; ++i) {
        float uu = (float)i / (float)segU;
        float u = uu * 2.0f * AF_PI;
        for (int j = 0; j <= segV; ++j) {
            float vv = (float)j / (float)segV;
            float a = vv * 2.0f * AF_PI;
            Vec3 n(std::cos(u) * std::cos(a), std::sin(a), std::sin(u) * std::cos(a));
            Vec3 p((R + r * std::cos(a)) * std::cos(u), r * std::sin(a), (R + r * std::cos(a)) * std::sin(u));
            v.insert(v.end(), { p.x, p.y, p.z, n.x, n.y, n.z, uu * 4.0f, vv * 2.0f });
        }
    }
    for (int i = 0; i < segU; ++i) {
        for (int j = 0; j < segV; ++j) {
            uint32_t a = i * (segV + 1) + j, b = a + (segV + 1);
            idx.insert(idx.end(), { a, a + 1, b, a + 1, b + 1, b });
        }
    }
    out.upload(v, idx);
}

static inline void buildTorusKnotMesh(MeshGL& out, int segTubular = 168, int segRadial = 32) {
    std::vector<float> v;
    std::vector<uint32_t> idx;
    auto knotPt = [](float t) -> Vec3 {
        float p = 2.0f, q = 3.0f;
        float r = 0.68f + 0.28f * std::cos(q * t);
        return Vec3(r * std::cos(p * t), 0.32f * std::sin(q * t), r * std::sin(p * t));
    };
    const float tubeR = 0.20f;
    for (int i = 0; i <= segTubular; ++i) {
        float u = (float)i / (float)segTubular;
        float t = u * 2.0f * AF_PI;
        Vec3 p0 = knotPt(t), p1 = knotPt(t + 0.005f);
        Vec3 T = norm3(p1 - p0), N = norm3(p0 + p1);
        Vec3 B = norm3(cross3(T, N));
        N = norm3(cross3(B, T));
        for (int j = 0; j <= segRadial; ++j) {
            float vv = (float)j / (float)segRadial;
            float a = vv * 2.0f * AF_PI;
            Vec3 nrm = norm3(N * std::cos(a) + B * std::sin(a));
            Vec3 pos = p0 + nrm * tubeR;
            v.insert(v.end(), { pos.x, pos.y, pos.z, nrm.x, nrm.y, nrm.z, u * 8.0f, vv * 2.0f });
        }
    }
    for (int i = 0; i < segTubular; ++i) {
        for (int j = 0; j < segRadial; ++j) {
            uint32_t a = i * (segRadial + 1) + j, b = a + (segRadial + 1);
            idx.insert(idx.end(), { a, a + 1, b, a + 1, b + 1, b });
        }
    }
    out.upload(v, idx);
}

static inline void buildCylinderMesh(MeshGL& out, float rad = 0.62f, float h = 1.35f, int seg = 56) {
    std::vector<float> v;
    std::vector<uint32_t> idx;
    float hy = h * 0.5f;
    for (int i = 0; i <= seg; ++i) {
        float u = (float)i / (float)seg;
        float a = u * 2.0f * AF_PI;
        float cx = std::cos(a), sz = std::sin(a);
        v.insert(v.end(), { cx * rad, -hy, sz * rad, cx, 0, sz, u * 3.0f, 0.0f });
        v.insert(v.end(), { cx * rad,  hy, sz * rad, cx, 0, sz, u * 3.0f, 1.0f });
    }
    for (int i = 0; i < seg; ++i) {
        uint32_t b = i * 2;
        idx.insert(idx.end(), { b, b + 1, b + 2, b + 1, b + 3, b + 2 });
    }
    // Top & bottom caps
    for (int cap = -1; cap <= 1; cap += 2) {
        uint32_t centerIdx = (uint32_t)(v.size() / 8);
        v.insert(v.end(), { 0, cap * hy, 0, 0, (float)cap, 0, 0.5f, 0.5f });
        for (int i = 0; i <= seg; ++i) {
            float a = ((float)i / (float)seg) * 2.0f * AF_PI;
            float cx = std::cos(a), sz = std::sin(a);
            v.insert(v.end(), { cx * rad, cap * hy, sz * rad, 0, (float)cap, 0, cx * 0.5f + 0.5f, sz * 0.5f + 0.5f });
        }
        for (int i = 0; i < seg; ++i) {
            if (cap > 0) idx.insert(idx.end(), { centerIdx, centerIdx + 2 + i, centerIdx + 1 + i });
            else         idx.insert(idx.end(), { centerIdx, centerIdx + 1 + i, centerIdx + 2 + i });
        }
    }
    out.upload(v, idx);
}

static inline void buildPyramidCrystalMesh(MeshGL& out, bool doubleEnded) {
    std::vector<float> v;
    std::vector<uint32_t> idx;
    const int sides = doubleEnded ? 8 : 4;
    const float rad = doubleEnded ? 0.78f : 0.88f;
    const float topY = 0.98f;
    const float botY = doubleEnded ? -0.98f : -0.68f;

    auto addTri = [&](Vec3 a, Vec3 b, Vec3 c) {
        Vec3 n = norm3(cross3(b - a, c - a));
        uint32_t base = (uint32_t)(v.size() / 8);
        v.insert(v.end(), { a.x, a.y, a.z, n.x, n.y, n.z, 0.5f, 1.0f });
        v.insert(v.end(), { b.x, b.y, b.z, n.x, n.y, n.z, 0.0f, 0.0f });
        v.insert(v.end(), { c.x, c.y, c.z, n.x, n.y, n.z, 1.0f, 0.0f });
        idx.insert(idx.end(), { base, base + 1, base + 2 });
    };

    for (int i = 0; i < sides; ++i) {
        float a0 = (float)i / sides * 2.0f * AF_PI + 0.39f;
        float a1 = (float)(i + 1) / sides * 2.0f * AF_PI + 0.39f;
        float midY = doubleEnded ? 0.0f : botY;
        Vec3 p0(std::cos(a0) * rad, midY, std::sin(a0) * rad);
        Vec3 p1(std::cos(a1) * rad, midY, std::sin(a1) * rad);
        addTri(Vec3(0, topY, 0), p1, p0);
        if (doubleEnded) addTri(Vec3(0, botY, 0), p0, p1);
        else             addTri(Vec3(0, botY, 0), p0, p1);
    }
    out.upload(v, idx);
}

// Bonus PC Shape 7: Sci-Fi UFO Cruiser (Lathed Hull + Cockpit Dome)
static inline void buildUfoSaucerMesh(MeshGL& out) {
    // Profile (r, y) from top center down to bottom center
    const float prof[9][2] = {
        { 0.00f,  0.52f }, { 0.32f,  0.46f }, { 0.48f,  0.22f },
        { 0.96f,  0.06f }, { 1.12f,  0.00f }, { 0.94f, -0.08f },
        { 0.46f, -0.18f }, { 0.22f, -0.26f }, { 0.00f, -0.26f }
    };
    const int seg = 64;
    std::vector<float> v;
    std::vector<uint32_t> idx;
    for (int p = 0; p < 9; ++p) {
        float r0 = prof[p][0], y0 = prof[p][1];
        float dr = (p < 8 ? prof[p+1][0] : r0) - (p > 0 ? prof[p-1][0] : r0);
        float dy = (p < 8 ? prof[p+1][1] : y0) - (p > 0 ? prof[p-1][1] : y0);
        Vec3 tang2D(dr, dy, 0);
        float ny = dr;
        (void)tang2D;
        for (int s = 0; s <= seg; ++s) {
            float u = (float)s / seg;
            float a = u * 2.0f * AF_PI;
            Vec3 pos(std::cos(a) * r0, y0, std::sin(a) * r0);
            Vec3 nrm = norm3(Vec3(-dy * std::cos(a), ny, -dy * std::sin(a)));
            v.insert(v.end(), { pos.x, pos.y, pos.z, nrm.x, nrm.y, nrm.z, u * 4.0f, (float)p / 8.0f });
        }
    }
    for (int p = 0; p < 8; ++p) {
        for (int s = 0; s < seg; ++s) {
            uint32_t a = p * (seg + 1) + s, b = a + (seg + 1);
            idx.insert(idx.end(), { a, a + 1, b, a + 1, b + 1, b });
        }
    }
    out.upload(v, idx);
}

// Bonus PC Shape 8: Double DNA Cyber-Helix!
static inline void buildDnaHelixMesh(MeshGL& out) {
    std::vector<float> v;
    std::vector<uint32_t> idx;
    const int segT = 96, segR = 16;
    for (int strand = 0; strand < 2; ++strand) {
        float phase = strand * AF_PI;
        uint32_t baseV = (uint32_t)(v.size() / 8);
        for (int i = 0; i <= segT; ++i) {
            float u = (float)i / segT;
            float y = (u - 0.5f) * 2.1f;
            float ang = u * 4.0f * AF_PI + phase;
            Vec3 c(std::cos(ang) * 0.52f, y, std::sin(ang) * 0.52f);
            Vec3 cNext(std::cos(ang + 0.05f) * 0.52f, y + 0.02f, std::sin(ang + 0.05f) * 0.52f);
            Vec3 T = norm3(cNext - c);
            Vec3 N = norm3(Vec3(c.x, 0, c.z));
            Vec3 B = norm3(cross3(T, N));
            for (int j = 0; j <= segR; ++j) {
                float a = ((float)j / segR) * 2.0f * AF_PI;
                Vec3 nrm = norm3(N * std::cos(a) + B * std::sin(a));
                Vec3 p = c + nrm * 0.11f;
                v.insert(v.end(), { p.x, p.y, p.z, nrm.x, nrm.y, nrm.z, u * 6.0f, (float)j / segR });
            }
        }
        for (int i = 0; i < segT; ++i) {
            for (int j = 0; j < segR; ++j) {
                uint32_t a = baseV + i * (segR + 1) + j, b = a + (segR + 1);
                idx.insert(idx.end(), { a, a + 1, b, a + 1, b + 1, b });
            }
        }
    }
    out.upload(v, idx);
}

static inline void buildGridMesh(MeshGL& out, float halfExtent, int divs) {
    std::vector<float> v;
    std::vector<uint32_t> idx;
    for (int z = 0; z <= divs; ++z) {
        float fz = (float)z / (float)divs;
        float pz = (fz * 2.0f - 1.0f) * halfExtent;
        for (int x = 0; x <= divs; ++x) {
            float fx = (float)x / (float)divs;
            float px = (fx * 2.0f - 1.0f) * halfExtent;
            v.insert(v.end(), { px, 0.0f, pz, 0.0f, 1.0f, 0.0f, fx * 16.0f, fz * 16.0f });
        }
    }
    for (int z = 0; z < divs; ++z) {
        for (int x = 0; x < divs; ++x) {
            uint32_t i0 = z * (divs + 1) + x, i1 = i0 + 1;
            uint32_t i2 = i0 + (divs + 1),    i3 = i2 + 1;
            idx.insert(idx.end(), { i0, i2, i1, i1, i2, i3 });
        }
    }
    out.upload(v, idx);
}

// ============================================================================
// Native Wavefront .OBJ 3D Model Loader from Windows File Dialog
// ============================================================================
static inline bool loadObjMeshFromFileW(const wchar_t* pathW, MeshGL& outMesh) {
    FILE* f = _wfopen(pathW, L"rb");
    if (!f) return false;
    std::vector<Vec3> pos, nrm;
    std::vector<float> uvs;
    std::vector<float> outV;
    std::vector<uint32_t> outI;

    Vec3 minB(1e9f, 1e9f, 1e9f), maxB(-1e9f, -1e9f, -1e9f);
    char line[1024];
    while (std::fgets(line, sizeof(line), f)) {
        if (line[0] == 'v' && line[1] == ' ') {
            Vec3 p;
            if (std::sscanf(line + 2, "%f %f %f", &p.x, &p.y, &p.z) == 3) {
                pos.push_back(p);
                minB.x = std::min(minB.x, p.x); minB.y = std::min(minB.y, p.y); minB.z = std::min(minB.z, p.z);
                maxB.x = std::max(maxB.x, p.x); maxB.y = std::max(maxB.y, p.y); maxB.z = std::max(maxB.z, p.z);
            }
        } else if (line[0] == 'v' && line[1] == 'n') {
            Vec3 n;
            if (std::sscanf(line + 3, "%f %f %f", &n.x, &n.y, &n.z) == 3) nrm.push_back(norm3(n));
        } else if (line[0] == 'v' && line[1] == 't') {
            float u = 0, v = 0;
            if (std::sscanf(line + 3, "%f %f", &u, &v) >= 2) { uvs.push_back(u); uvs.push_back(v); }
        } else if (line[0] == 'f' && line[1] == ' ') {
            struct Idx3 { int vi, ti, ni; };
            std::vector<Idx3> face;
            char* tok = std::strtok(line + 2, " \t\r\n");
            while (tok) {
                Idx3 id{0, 0, 0};
                if (std::sscanf(tok, "%d/%d/%d", &id.vi, &id.ti, &id.ni) == 3) {}
                else if (std::sscanf(tok, "%d//%d", &id.vi, &id.ni) == 2) {}
                else if (std::sscanf(tok, "%d/%d", &id.vi, &id.ti) == 2) {}
                else std::sscanf(tok, "%d", &id.vi);
                face.push_back(id);
                tok = std::strtok(nullptr, " \t\r\n");
            }
            auto resolveIdx = [](int raw, int total) -> int {
                if (raw > 0 && raw <= total) return raw - 1;
                if (raw < 0 && -raw <= total) return total + raw;
                return -1;
            };
            for (size_t k = 1; k + 1 < face.size(); ++k) {
                Idx3 tri[3] = { face[0], face[k], face[k + 1] };
                int p0 = resolveIdx(tri[0].vi, (int)pos.size());
                int p1 = resolveIdx(tri[1].vi, (int)pos.size());
                int p2 = resolveIdx(tri[2].vi, (int)pos.size());
                if (p0 < 0 || p1 < 0 || p2 < 0) continue;
                Vec3 fn = norm3(cross3(pos[p1] - pos[p0], pos[p2] - pos[p0]));
                for (int c = 0; c < 3; ++c) {
                    int pi = resolveIdx(tri[c].vi, (int)pos.size());
                    int ni = resolveIdx(tri[c].ni, (int)nrm.size());
                    int ti = resolveIdx(tri[c].ti, (int)uvs.size() / 2);
                    Vec3 P = pos[pi];
                    Vec3 N = (ni >= 0 && tri[c].ni != 0) ? nrm[ni] : fn;
                    float U = (ti >= 0 && tri[c].ti != 0) ? uvs[ti * 2]     : (P.x * 0.5f + 0.5f);
                    float V = (ti >= 0 && tri[c].ti != 0) ? uvs[ti * 2 + 1] : (P.y * 0.5f + 0.5f);
                    uint32_t vtxId = (uint32_t)(outV.size() / 8);
                    outV.insert(outV.end(), { P.x, P.y, P.z, N.x, N.y, N.z, U, V });
                    outI.push_back(vtxId);
                }
            }
        }
    }
    std::fclose(f);
    if (outI.size() < 3) return false;

    // Auto-center & normalize scale to radius ~1.05
    Vec3 center = (minB + maxB) * 0.5f;
    Vec3 span = maxB - minB;
    float maxDim = std::max(0.001f, std::max(span.x, std::max(span.y, span.z)));
    float invScale = 1.85f / maxDim;
    for (size_t i = 0; i < outV.size(); i += 8) {
        outV[i + 0] = (outV[i + 0] - center.x) * invScale;
        outV[i + 1] = (outV[i + 1] - center.y) * invScale;
        outV[i + 2] = (outV[i + 2] - center.z) * invScale;
    }
    outMesh.upload(outV, outI);
    return true;
}

// ============================================================================
// Procedural AstraTex™ PBR Texture Generator (1080p -> 8K POT Mipmapped!)
// ============================================================================
static inline void buildAstraTexGL(GLuint& tex, int presetId, int resTier) {
    // resTier: 0=1024 (1080p), 1=2048 (2K), 2=2048 (4K fast), 3=4096 (8K Ultra POT!)
    const int sizes[4] = { 512, 1024, 2048, 4096 };
    int S = sizes[std::max(0, std::min(3, resTier))];
    if (presetId <= 0) S = 64;

    std::vector<uint8_t> data((size_t)S * S * 4, 255);
    float invS = 1.0f / (float)S;

    for (int y = 0; y < S; ++y) {
        float v = y * invS;
        for (int x = 0; x < S; ++x) {
            float u = x * invS;
            uint8_t r = 220, g = 220, b = 220, h = 128;
            if (presetId == 1) { // Carbon-Kevlar 3K Weave
                int cx = (int)(u * 64.0f) & 3;
                int cy = (int)(v * 64.0f) & 3;
                bool d = ((cx + cy) & 1) == 0;
                float fu = std::fmod(u * 64.0f, 1.0f);
                float fv = std::fmod(v * 64.0f, 1.0f);
                float arch = std::sin((d ? fu : fv) * AF_PI);
                float val = d ? (35.0f + 75.0f * arch) : (18.0f + 48.0f * arch);
                r = (uint8_t)val; g = (uint8_t)(val + 5); b = (uint8_t)(val + 12);
                h = (uint8_t)(70.0f + 175.0f * arch);
            } else if (presetId == 2) { // Damascus Titanium
                float w = std::sin(u * 38.0f + std::sin(v * 26.0f) * 3.8f + std::cos((u + v) * 18.0f) * 2.1f);
                float band = 0.5f + 0.5f * std::sin(w * 6.5f);
                r = (uint8_t)(75 + band * 135);
                g = (uint8_t)(82 + band * 142);
                b = (uint8_t)(95 + band * 150);
                h = (uint8_t)(85 + band * 160);
            } else if (presetId == 3) { // Alpine Granite
                uint32_t hs = (uint32_t)(x * 374761393u + y * 668265263u);
                hs = (hs ^ (hs >> 13)) * 1274126177u;
                float grain = (float)(hs & 0xFF) / 255.0f;
                float wave = 0.5f + 0.5f * std::sin(u * 24.0f + grain * 2.2f) * std::cos(v * 24.0f);
                float c = 90.0f + grain * 95.0f + wave * 45.0f;
                r = (uint8_t)c; g = (uint8_t)(c * 0.98f); b = (uint8_t)(c * 0.95f);
                h = (uint8_t)(80.0f + grain * 150.0f);
            } else if (presetId == 4) { // Clinker Brick Wall
                float row = v * 12.0f;
                int ry = (int)row;
                float col = u * 6.0f + ((ry & 1) ? 0.5f : 0.0f);
                float fx = std::fmod(col, 1.0f), fy = std::fmod(row, 1.0f);
                bool mortar = (fx < 0.06f || fy < 0.09f);
                if (mortar) { r = 145; g = 142; b = 136; h = 45; }
                else {
                    float var = 0.85f + 0.3f * std::sin((ry * 7 + (int)col * 13) * 1.7f);
                    r = (uint8_t)std::min(255.0f, 178.0f * var);
                    g = (uint8_t)std::min(255.0f, 72.0f * var);
                    b = (uint8_t)std::min(255.0f, 48.0f * var);
                    h = 215;
                }
            } else if (presetId == 5) { // Cyber-Circuit Neon PCB
                float gx = std::fabs(std::fmod(u * 16.0f, 1.0f) - 0.5f);
                float gy = std::fabs(std::fmod(v * 16.0f, 1.0f) - 0.5f);
                bool trace = (std::min(gx, gy) < 0.045f);
                if (trace) { r = 25; g = 235; b = 255; h = 245; }
                else       { r = 16; g = 32;  b = 48;  h = 95;  }
            } else if (presetId == 6) { // Basalt Molten Lava
                float crack = std::fabs(std::sin(u * 22.0f + std::cos(v * 19.0f) * 2.6f) * std::cos(v * 21.0f - u * 11.0f));
                if (crack < 0.14f) {
                    float t = 1.0f - crack / 0.14f;
                    r = 255; g = (uint8_t)(95 + 150 * t); b = (uint8_t)(20 + 60 * t); h = 40;
                } else {
                    r = 34; g = 32; b = 36; h = 220;
                }
            }
            size_t idx = ((size_t)y * S + x) * 4;
            data[idx + 0] = r; data[idx + 1] = g; data[idx + 2] = b; data[idx + 3] = h;
        }
    }

    if (!tex) glGenTextures(1, &tex);
    glBindTexture(GL_TEXTURE_2D, tex);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, S, S, 0, GL_RGBA, GL_UNSIGNED_BYTE, data.data());
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_REPEAT);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_REPEAT);
    glfn::GenerateMipmap(GL_TEXTURE_2D);
}

// ============================================================================
// EchoWave™ Procedural Stereo 44.1 kHz WAV Audio Synthesizer in RAM!
// ============================================================================
struct ProceduralAudioEngine {
    bool enabled = true;
    std::vector<uint8_t> wavExplosion;
    std::vector<uint8_t> wavSupernova;
    std::vector<uint8_t> wavCannon;
    std::vector<uint8_t> wavBlackHole;
    std::vector<uint8_t> wavChime;

    template<typename Fn>
    static std::vector<uint8_t> makeStereoWav(float durationSec, Fn synthFn) {
        const int sr = 44100;
        int samples = (int)(durationSec * sr);
        uint32_t dataBytes = (uint32_t)(samples * 4); // 16-bit stereo
        std::vector<uint8_t> buf(44 + dataBytes, 0);
        auto w32 = [&](int off, uint32_t v) { std::memcpy(buf.data() + off, &v, 4); };
        auto w16 = [&](int off, uint16_t v) { std::memcpy(buf.data() + off, &v, 2); };
        std::memcpy(buf.data(), "RIFF", 4);
        w32(4, 36 + dataBytes);
        std::memcpy(buf.data() + 8, "WAVEfmt ", 8);
        w32(16, 16); w16(20, 1); w16(22, 2); w32(24, sr); w32(28, sr * 4); w16(32, 4); w16(34, 16);
        std::memcpy(buf.data() + 36, "data", 4);
        w32(40, dataBytes);

        int16_t* pcm = (int16_t*)(buf.data() + 44);
        uint32_t rng = 0x12345678u;
        float lpL = 0.0f, lpR = 0.0f;
        for (int i = 0; i < samples; ++i) {
            float t = (float)i / (float)sr;
            rng = rng * 1664525u + 1013904223u;
            float nL = ((float)((rng >> 8) & 0xFFFF) / 32768.0f) - 1.0f;
            rng = rng * 1664525u + 1013904223u;
            float nR = ((float)((rng >> 8) & 0xFFFF) / 32768.0f) - 1.0f;
            float outL = 0.0f, outR = 0.0f;
            synthFn(t, nL, nR, lpL, lpR, outL, outR);
            outL = std::max(-0.98f, std::min(0.98f, outL));
            outR = std::max(-0.98f, std::min(0.98f, outR));
            pcm[i * 2 + 0] = (int16_t)(outL * 32000.0f);
            pcm[i * 2 + 1] = (int16_t)(outR * 32000.0f);
        }
        return buf;
    }

    void init() {
        // 1. Thermobaric Explosion (Sub-bass punch + filtered roar)
        wavExplosion = makeStereoWav(1.15f, [](float t, float nL, float nR, float& lpL, float& lpR, float& oL, float& oR) {
            float envBoom = std::exp(-t * 5.2f);
            float envTail = std::exp(-t * 2.6f);
            float sub = std::sin(2.0f * AF_PI * (68.0f * std::exp(-t * 2.8f) + 28.0f) * t) * envBoom * 0.75f;
            lpL += 0.08f * (nL - lpL);
            lpR += 0.08f * (nR - lpR);
            float crack = (t < 0.06f) ? (nL * (1.0f - t / 0.06f) * 0.55f) : 0.0f;
            oL = sub + lpL * envTail * 0.85f + crack;
            oR = sub + lpR * envTail * 0.85f + crack;
        });

        // 2. Supernova Mega-Blast
        wavSupernova = makeStereoWav(1.65f, [](float t, float nL, float nR, float& lpL, float& lpR, float& oL, float& oR) {
            float env = std::exp(-t * 1.95f);
            float sweep = std::sin(2.0f * AF_PI * (95.0f * std::exp(-t * 1.9f) + 24.0f) * t) * env * 0.80f;
            lpL += 0.055f * (nL - lpL);
            lpR += 0.055f * (nR - lpR);
            oL = sweep + lpL * env * 0.95f;
            oR = sweep + lpR * env * 0.95f;
        });

        // 3. Sci-Fi Kinetic Physics Cannon Shot!
        wavCannon = makeStereoWav(0.32f, [](float t, float nL, float nR, float& lpL, float& lpR, float& oL, float& oR) {
            float env = std::exp(-t * 14.0f);
            float freq = 240.0f * std::exp(-t * 11.0f) + 52.0f;
            float punch = std::sin(2.0f * AF_PI * freq * t) * env * 0.78f;
            lpL += 0.22f * (nL - lpL);
            lpR += 0.22f * (nR - lpR);
            oL = punch + lpL * env * 0.45f;
            oR = punch + lpR * env * 0.45f;
        });

        // 4. Black Hole SingularityActivation Hum
        wavBlackHole = makeStereoWav(0.75f, [](float t, float, float, float&, float&, float& oL, float& oR) {
            float env = std::sin(std::min(1.0f, t / 0.75f) * AF_PI);
            float s1 = std::sin(2.0f * AF_PI * (55.0f + t * 38.0f) * t);
            float s2 = std::sin(2.0f * AF_PI * (110.5f + t * 77.0f) * t);
            oL = (s1 * 0.55f + s2 * 0.30f) * env;
            oR = (s1 * 0.55f - s2 * 0.30f) * env;
        });

        // 5. Tactile Chime / Tower Spawn / Metallic Ping
        wavChime = makeStereoWav(0.28f, [](float t, float, float, float&, float&, float& oL, float& oR) {
            float env = std::exp(-t * 13.0f);
            float bell = std::sin(2.0f * AF_PI * 660.0f * t) * 0.45f + std::sin(2.0f * AF_PI * 990.0f * t) * 0.30f;
            oL = bell * env;
            oR = bell * env * 0.92f;
        });
    }

    void play(const std::vector<uint8_t>& wav) const {
        if (!enabled || wav.empty()) return;
        PlaySoundW((LPCWSTR)wav.data(), nullptr, SND_MEMORY | SND_ASYNC | SND_NODEFAULT);
    }
};

// ============================================================================
// 24-bit Screenshot BMP Saver
// ============================================================================
static inline bool saveScreenshotBMP(int w, int h, std::wstring& outNameW) {
    if (w <= 0 || h <= 0) return false;
    SYSTEMTIME st{};
    GetLocalTime(&st);
    wchar_t fname[128];
    std::swprintf(fname, 128, L"AstraForge3D-Shot-%04d%02d%02d-%02d%02d%02d.bmp",
                  st.wYear, st.wMonth, st.wDay, st.wHour, st.wMinute, st.wSecond);

    int rowStride = (w * 3 + 3) & ~3;
    std::vector<uint8_t> rgb((size_t)rowStride * h, 0);
    glPixelStorei(GL_PACK_ALIGNMENT, 4);
    glReadPixels(0, 0, w, h, GL_BGR_EXT, GL_UNSIGNED_BYTE, rgb.data());

    FILE* f = _wfopen(fname, L"wb");
    if (!f) return false;
    uint32_t imgSize = (uint32_t)(rowStride * h);
    uint32_t fileSize = 54 + imgSize;
    uint8_t hdr[54] = {0};
    hdr[0] = 'B'; hdr[1] = 'M';
    std::memcpy(hdr + 2, &fileSize, 4);
    uint32_t dataOff = 54, dibSize = 40;
    std::memcpy(hdr + 10, &dataOff, 4);
    std::memcpy(hdr + 14, &dibSize, 4);
    std::memcpy(hdr + 18, &w, 4);
    std::memcpy(hdr + 22, &h, 4);
    uint16_t planes = 1, bpp = 24;
    std::memcpy(hdr + 26, &planes, 2);
    std::memcpy(hdr + 28, &bpp, 2);
    std::memcpy(hdr + 34, &imgSize, 4);

    std::fwrite(hdr, 1, 54, f);
    std::fwrite(rgb.data(), 1, imgSize, f);
    std::fclose(f);
    outNameW = fname;
    return true;
}
