#include "astraforge_c.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>

static const float kSrScales15[6] = { 1.00f, 0.75f, 0.60f, 0.50f, 0.42f, 0.34f };
static const float kSrScales20[6] = { 1.00f, 1.00f, 0.75f, 0.64f, 0.54f, 0.44f };
static const int kTexW[4] = { 1024, 2048, 4096, 8192 };
static const int kTexH[4] = { 1024, 2048, 4096, 4096 };

static float halton_seq(uint32_t index, uint32_t base) {
    float f = 1.0f, r = 0.0f;
    uint32_t i = index;
    while (i > 0) {
        f /= (float)base;
        r += f * (float)(i % base);
        i /= base;
    }
    return r - 0.5f;
}

void af_engine_init(AfEngine* eng, AfEngineVersion ver, AfPlatformProfile platform) {
    if (!eng) return;
    memset(eng, 0, sizeof(*eng));
    eng->platform = platform;
    eng->dlss_gen = AF_DLSS_1_5;
    eng->sr_mode = (platform == AF_PLATFORM_MOBILE) ? AF_SR_BALANCED : AF_SR_QUALITY;
    eng->chrono_frame_mult = 2;
    eng->tex_tier = (platform == AF_PLATFORM_MOBILE) ? AF_TEX_2K : AF_TEX_8K;
    eng->water_level_y = -0.35f;
    eng->floor_y = -1.25f;
    eng->air_density = 1.225f;
    eng->wind_vel.x = 7.5f;
    eng->wind_vel.y = 0.0f;
    eng->wind_vel.z = 2.2f;
    af_engine_set_version(eng, ver);
}

void af_engine_set_version(AfEngine* eng, AfEngineVersion ver) {
    if (!eng) return;
    eng->version = (ver == AF_VERSION_2_1_0) ? AF_VERSION_2_1_0 : AF_VERSION_3_0_0;
    eng->flux_phys_enabled = (eng->version == AF_VERSION_3_0_0) ? 1 : 0;
    if (eng->version == AF_VERSION_2_1_0) {
        eng->wind_enabled = 0;
    }
}

void af_engine_set_dlss_gen(AfEngine* eng, AfDlssGeneration gen) {
    if (!eng) return;
    eng->dlss_gen = (gen == AF_DLSS_2_0) ? AF_DLSS_2_0 : AF_DLSS_1_5;
}

void af_engine_set_astra_sr(AfEngine* eng, AfAstraSRMode mode) {
    if (!eng) return;
    if (mode < AF_SR_OFF) mode = AF_SR_OFF;
    if (mode > AF_SR_ULTRA_PERF) mode = AF_SR_ULTRA_PERF;
    eng->sr_mode = mode;
}

void af_engine_set_chrono_frame(AfEngine* eng, int mult) {
    if (!eng) return;
    if (mult < 1) mult = 1;
    if (mult > 3) mult = 3;
    eng->chrono_frame_mult = mult;
}

void af_engine_set_texture_tier(AfEngine* eng, AfTextureTier tier, int* out_w, int* out_h) {
    if (!eng) return;
    if (tier < AF_TEX_1080P) tier = AF_TEX_1080P;
    if (tier > AF_TEX_8K) tier = AF_TEX_8K;
    eng->tex_tier = tier;
    int eff = (eng->version == AF_VERSION_3_0_0) ? (int)tier : 0;
    if (out_w) *out_w = kTexW[eff];
    if (out_h) *out_h = kTexH[eff];
}

float af_get_render_scale(const AfEngine* eng) {
    if (!eng) return 1.0f;
    if (eng->version == AF_VERSION_3_0_0 && eng->sr_mode > AF_SR_OFF) {
        return (eng->dlss_gen == AF_DLSS_2_0) ? kSrScales20[eng->sr_mode] : kSrScales15[eng->sr_mode];
    }
    return (eng->platform == AF_PLATFORM_MOBILE) ? 0.78f : 1.00f;
}

float af_get_effective_fps(const AfEngine* eng, float native_fps) {
    if (!eng) return native_fps;
    int mult = (eng->version == AF_VERSION_3_0_0) ? eng->chrono_frame_mult : 1;
    return native_fps * (float)mult;
}

int af_add_rigid_body(AfEngine* eng, float mass_kg, float radius, AfVec3 pos) {
    if (!eng || eng->body_count >= 64) return -1;
    int idx = eng->body_count++;
    AfRigidBody* b = &eng->bodies[idx];
    memset(b, 0, sizeof(*b));
    b->id = idx + 1;
    b->position = pos;
    b->mass_kg = (mass_kg > 0.05f) ? mass_kg : 0.05f;
    b->inv_mass = 1.0f / b->mass_kg;
    b->radius = (radius > 0.1f) ? radius : 0.5f;
    b->drag_coeff = 0.47f;
    b->cross_area = 3.1415926f * b->radius * b->radius;
    b->magnus_factor = 0.18f;
    b->restitution = 0.58f;
    b->static_friction = 0.58f;
    b->dynamic_friction = 0.38f;
    b->rolling_resistance = 0.022f;
    b->displaced_water_kg = 5.0f * (b->radius / 0.5f) * (b->radius / 0.5f) * (b->radius / 0.5f);
    float inert = 0.4f * b->mass_kg * b->radius * b->radius;
    b->inertia_principal.x = inert;
    b->inertia_principal.y = inert * 1.15f;
    b->inertia_principal.z = inert * 0.90f;
    return idx;
}

int af_trigger_realistic_explosion(AfEngine* eng, AfVec3 origin, int explosion_type) {
    if (!eng) return 0;
    float force = (explosion_type == 3) ? 17.5f : 11.5f;
    float radius = (explosion_type == 3) ? 14.0f : 9.0f;
    eng->explosion_flash_hdr = (explosion_type == 3) ? 8.2f : 5.4f;
    int pushed = 0;
    for (int i = 0; i < eng->body_count; i++) {
        AfRigidBody* b = &eng->bodies[i];
        float dx = b->position.x - origin.x;
        float dy = b->position.y - origin.y;
        float dz = b->position.z - origin.z;
        float dist = sqrtf(dx * dx + dy * dy + dz * dz);
        if (dist < radius) {
            float falloff = 1.0f - dist / radius;
            float inv_d = 1.0f / (dist > 0.15f ? dist : 0.15f);
            float j = (force * falloff) * b->inv_mass;
            b->velocity.x += dx * inv_d * j;
            b->velocity.y += (dy * inv_d + 0.65f) * j;
            b->velocity.z += dz * inv_d * j;
            b->sleeping = 0;
            pushed++;
        }
    }
    return pushed;
}

void af_engine_step(AfEngine* eng, float dt) {
    if (!eng || dt <= 0.0f) return;
    eng->frame_index++;
    eng->elapsed_sec += dt;
    eng->last_aero_drag_n = 0.0f;

    uint32_t jidx = (eng->frame_index % 16u) + 1u;
    eng->halton_jitter_x = (eng->version == AF_VERSION_3_0_0 && eng->sr_mode > 0) ? halton_seq(jidx, 2u) : 0.0f;
    eng->halton_jitter_y = (eng->version == AF_VERSION_3_0_0 && eng->sr_mode > 0) ? halton_seq(jidx, 3u) : 0.0f;

    int sub = (eng->flux_phys_enabled) ? 2 : 1;
    float h = dt / (float)sub;

    for (int s = 0; s < sub; s++) {
        for (int i = 0; i < eng->body_count; i++) {
            AfRigidBody* b = &eng->bodies[i];
            if (b->sleeping && !eng->wind_enabled) continue;

            /* Gravity */
            b->velocity.y -= 9.81f * h;

            /* FluxPhys™ v3.0 Closed-Form Aerodynamic Drag, Magnus Lift & Gyroscopic Precession */
            if (eng->flux_phys_enabled) {
                float wx = eng->wind_enabled ? eng->wind_vel.x : 0.0f;
                float wz = eng->wind_enabled ? eng->wind_vel.z : 0.0f;
                float rvx = b->velocity.x - wx;
                float rvy = b->velocity.y;
                float rvz = b->velocity.z - wz;
                float spd = sqrtf(rvx * rvx + rvy * rvy + rvz * rvz);
                if (spd > 0.02f) {
                    float k_drag = 0.5f * eng->air_density * b->drag_coeff * b->cross_area;
                    float drag_n = k_drag * spd * spd;
                    if (drag_n > eng->last_aero_drag_n) eng->last_aero_drag_n = drag_n;
                    float decay = expf(-(k_drag * spd * b->inv_mass) * h);
                    b->velocity.x = wx + rvx * decay;
                    b->velocity.y = rvy * decay;
                    b->velocity.z = wz + rvz * decay;

                    /* Magnus Lift: F_m ~ omega x v_rel */
                    float mx = b->angular_vel.y * rvz - b->angular_vel.z * rvy;
                    float my = b->angular_vel.z * rvx - b->angular_vel.x * rvz;
                    float mz = b->angular_vel.x * rvy - b->angular_vel.y * rvx;
                    float m_scale = 0.5f * eng->air_density * b->magnus_factor * b->cross_area * b->radius * b->inv_mass * h;
                    b->velocity.x += mx * m_scale;
                    b->velocity.y += my * m_scale;
                    b->velocity.z += mz * m_scale;
                }

                /* Gyroscopic torque -(w x I*w) */
                float lx = b->inertia_principal.x * b->angular_vel.x;
                float ly = b->inertia_principal.y * b->angular_vel.y;
                float lz = b->inertia_principal.z * b->angular_vel.z;
                b->angular_vel.x -= ((b->angular_vel.y * lz - b->angular_vel.z * ly) / b->inertia_principal.x) * h;
                b->angular_vel.y -= ((b->angular_vel.z * lx - b->angular_vel.x * lz) / b->inertia_principal.y) * h;
                b->angular_vel.z -= ((b->angular_vel.x * ly - b->angular_vel.y * lx) / b->inertia_principal.z) * h;
            }

            /* Archimedes Buoyancy */
            if (eng->buoyancy_enabled) {
                float bottom = b->position.y - b->radius;
                if (bottom < eng->water_level_y) {
                    float frac = (eng->water_level_y - bottom) / (2.0f * b->radius);
                    if (frac > 1.0f) frac = 1.0f;
                    b->velocity.y += (b->displaced_water_kg * b->inv_mass) * frac * 9.81f * h;
                    b->velocity.y *= (1.0f - 1.8f * frac * h);
                }
            }

            /* Integrate Position */
            b->position.x += b->velocity.x * h;
            b->position.y += b->velocity.y * h;
            b->position.z += b->velocity.z * h;

            /* Floor Collision + Viscoelastic Restitution & Impact Joules */
            if (b->position.y - b->radius < eng->floor_y) {
                b->position.y = eng->floor_y + b->radius;
                if (b->velocity.y < 0.0f) {
                    float imp_spd = -b->velocity.y;
                    float e = (imp_spd > 0.5f) ? b->restitution : 0.0f;
                    if (eng->flux_phys_enabled && e > 0.0f) {
                        e *= powf(1.0f + 0.1f * imp_spd, -0.32f);
                    }
                    eng->last_impact_joules = 0.5f * b->mass_kg * imp_spd * imp_spd;
                    b->velocity.y = imp_spd * e;
                    b->velocity.x *= (1.0f - b->rolling_resistance);
                    b->velocity.z *= (1.0f - b->rolling_resistance);
                }
            }
        }
    }
}

AfSpatialSoundParams af_compute_3d_audio(
    AfVec3 listener_pos, float listener_yaw_rad,
    AfVec3 source_pos, AfVec3 source_vel, float impact_joules
) {
    AfSpatialSoundParams out;
    float dx = source_pos.x - listener_pos.x;
    float dy = source_pos.y - listener_pos.y;
    float dz = source_pos.z - listener_pos.z;
    float dist = sqrtf(dx * dx + dy * dy + dz * dz);
    float atten = 2.4f / (2.4f + dist * 0.65f);
    float energy = fminf(1.0f, 0.15f + sqrtf(fmaxf(0.0f, impact_joules)) * 0.14f);

    float right_x = cosf(listener_yaw_rad);
    float right_z = -sinf(listener_yaw_rad);
    float pan = (dist > 0.05f) ? ((dx * right_x + dz * right_z) / dist) : 0.0f;
    if (pan < -0.95f) pan = -0.95f;
    if (pan >  0.95f) pan =  0.95f;

    float radial_v = (dist > 0.05f) ? ((dx * source_vel.x + dy * source_vel.y + dz * source_vel.z) / dist) : 0.0f;
    out.gain_left  = energy * atten * sqrtf(0.5f * (1.0f - pan));
    out.gain_right = energy * atten * sqrtf(0.5f * (1.0f + pan));
    out.doppler_pitch = 343.0f / fmaxf(120.0f, 343.0f + radial_v);
    out.reverb_wet = fminf(0.65f, 0.12f + dist * 0.025f);
    return out;
}

int af_parse_mesh_stats(const char* format_ext, const char* text_data, AfMeshStats* out_stats) {
    if (!format_ext || !text_data || !out_stats) return -1;
    memset(out_stats, 0, sizeof(*out_stats));
    if (strstr(format_ext, "obj") || strstr(format_ext, "OBJ")) {
        const char* p = text_data;
        while (*p) {
            while (*p == ' ' || *p == '\t') p++;
            if (p[0] == 'v' && p[1] == ' ') out_stats->vertex_count++;
            else if (p[0] == 'f' && p[1] == ' ') out_stats->triangle_count++;
            while (*p && *p != '\n') p++;
            if (*p == '\n') p++;
        }
        return 0;
    }
    if (strstr(format_ext, "fbx") || strstr(format_ext, "FBX")) {
        const char* v = strstr(text_data, "Vertices: *");
        if (v) out_stats->vertex_count = (size_t)(strtol(v + 11, NULL, 10) / 3);
        const char* idx = strstr(text_data, "PolygonVertexIndex: *");
        if (idx) out_stats->triangle_count = (size_t)(strtol(idx + 21, NULL, 10) / 3);
        return 0;
    }
    if (strstr(format_ext, "json") || strstr(format_ext, "JSON")) {
        const char* v = strstr(text_data, "\"vertices\"");
        if (v) {
            size_t nums = 1;
            const char* b = strchr(v, '[');
            const char* e = b ? strchr(b, ']') : NULL;
            for (const char* c = b; b && e && c < e; c++) if (*c == ',') nums++;
            out_stats->vertex_count = nums / 3;
            out_stats->triangle_count = out_stats->vertex_count / 3;
        }
        return 0;
    }
    return -2;
}
