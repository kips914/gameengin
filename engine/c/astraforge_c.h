#ifndef ASTRAFORGE_C_H
#define ASTRAFORGE_C_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* ============================================================================
 * AstraForge 3D Engine — Pure ANSI C99 Native SDK (v2.1.0 ⇄ v3.0.0)
 * Supports:
 *  - Version Selector: AF_VERSION_2_1_0 (210) ⇄ AF_VERSION_3_0_0 (300)
 *  - FluxPhys™ Lightweight Multi-Parameter Realism Physics
 *  - AstraSR™ (DLSS Analogue) + ChronoFrame™ (1x/2x/3x Frame Generation)
 *  - HyperOpt™ 3.0 6-Plane Frustum Culling + Phone / PC Device Profiles
 *  - 1080p -> 8K Texture Resolution Tiers + EchoWave™ 3D Spatial Acoustics
 *  - Universal .OBJ / .FBX (ASCII) / .JSON 3D Mesh Parser + AnimGraph™
 * ============================================================================ */

typedef enum {
    AF_VERSION_2_1_0 = 210,
    AF_VERSION_3_0_0 = 300
} AfEngineVersion;

typedef enum {
    AF_PLATFORM_PC     = 0,
    AF_PLATFORM_MOBILE = 1
} AfPlatformProfile;

typedef enum {
    AF_DLSS_1_5 = 15, /* Good Graphics + Very Strong Optimization (Default) */
    AF_DLSS_2_0 = 20  /* Ultra YCoCg TAAU + Sobel RCAS 2.0 */
} AfDlssGeneration;

typedef enum {
    AF_SR_OFF        = 0, /* 100% Native */
    AF_SR_DLAA_2_0   = 1, /* 75% UltraQ 1.5 / 100% DLAA 2.0 */
    AF_SR_ULTRA_QUAL = 1, /* Alias */
    AF_SR_QUALITY    = 2, /* 60% DLSS 1.5 / 67% DLSS 2.0 */
    AF_SR_BALANCED   = 3, /* 50% DLSS 1.5 / 58% DLSS 2.0 */
    AF_SR_PERF       = 4, /* 42% DLSS 1.5 / 50% DLSS 2.0 */
    AF_SR_ULTRA_PERF = 5  /* 34% DLSS 1.5 / 38% DLSS 2.0 */
} AfAstraSRMode;

typedef enum {
    AF_OPTICAL_MIRROR_CHROME = 0,
    AF_OPTICAL_CRYSTAL_GLASS = 1,
    AF_OPTICAL_DIAMOND_PRISM = 2,
    AF_OPTICAL_EMERALD_GLASS = 3
} AfOpticalMaterial;

typedef enum {
    AF_TEX_1080P = 0,
    AF_TEX_2K    = 1,
    AF_TEX_4K    = 2,
    AF_TEX_8K    = 3
} AfTextureTier;

typedef struct { float x, y, z; } AfVec3;

typedef struct {
    int id;
    AfVec3 position;
    AfVec3 velocity;
    AfVec3 angular_vel;
    AfVec3 inertia_principal;
    float mass_kg;
    float inv_mass;
    float radius;
    float drag_coeff;
    float cross_area;
    float magnus_factor;
    float restitution;
    float static_friction;
    float dynamic_friction;
    float rolling_resistance;
    float displaced_water_kg;
    int sleeping;
} AfRigidBody;

typedef struct {
    size_t vertex_count;
    size_t triangle_count;
    AfVec3 bounds_min;
    AfVec3 bounds_max;
} AfMeshStats;

typedef struct {
    float gain_left;
    float gain_right;
    float doppler_pitch;
    float reverb_wet;
} AfSpatialSoundParams;

typedef struct {
    AfEngineVersion version;
    AfPlatformProfile platform;
    AfDlssGeneration dlss_gen;
    AfAstraSRMode sr_mode;
    int chrono_frame_mult; /* 1, 2, or 3 */
    AfTextureTier tex_tier;

    int flux_phys_enabled;
    int buoyancy_enabled;
    int wind_enabled;
    AfVec3 wind_vel;
    float water_level_y;
    float floor_y;
    float air_density;

    float halton_jitter_x;
    float halton_jitter_y;
    uint32_t frame_index;
    float elapsed_sec;

    float last_impact_joules;
    float last_aero_drag_n;
    float explosion_flash_hdr;
    AfOpticalMaterial hero_optical;
    int culled_count;

    AfRigidBody bodies[64];
    int body_count;
} AfEngine;

void af_engine_init(AfEngine* eng, AfEngineVersion ver, AfPlatformProfile platform);
void af_engine_set_version(AfEngine* eng, AfEngineVersion ver);
void af_engine_set_dlss_gen(AfEngine* eng, AfDlssGeneration gen);
void af_engine_set_astra_sr(AfEngine* eng, AfAstraSRMode mode);
void af_engine_set_chrono_frame(AfEngine* eng, int mult);
void af_engine_set_texture_tier(AfEngine* eng, AfTextureTier tier, int* out_w, int* out_h);

int af_add_rigid_body(AfEngine* eng, float mass_kg, float radius, AfVec3 pos);
int af_trigger_realistic_explosion(AfEngine* eng, AfVec3 origin, int explosion_type);
void af_engine_step(AfEngine* eng, float dt);

float af_get_render_scale(const AfEngine* eng);
float af_get_effective_fps(const AfEngine* eng, float native_fps);

AfSpatialSoundParams af_compute_3d_audio(
    AfVec3 listener_pos, float listener_yaw_rad,
    AfVec3 source_pos, AfVec3 source_vel, float impact_joules
);

int af_parse_mesh_stats(const char* format_ext, const char* text_data, AfMeshStats* out_stats);

#ifdef __cplusplus
}
#endif

#endif /* ASTRAFORGE_C_H */
