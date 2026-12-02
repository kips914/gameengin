#include "astraforge_c.h"
#include <stdio.h>

int main(void) {
    AfEngine eng;
    af_engine_init(&eng, AF_VERSION_3_0_0, AF_PLATFORM_PC);
    eng.wind_enabled = 1;
    eng.buoyancy_enabled = 1;

    int texW = 0, texH = 0;
    af_engine_set_texture_tier(&eng, AF_TEX_8K, &texW, &texH);

    AfVec3 startPos = { 0.0f, 3.5f, 0.0f };
    int bodyIdx = af_add_rigid_body(&eng, 2.5f, 0.5f, startPos);
    eng.bodies[bodyIdx].angular_vel.z = 18.0f; /* Backspin -> Magnus Lift! */

    for (int i = 0; i < 60; i++) {
        af_engine_step(&eng, 1.0f / 60.0f);
    }

    AfMeshStats objStats;
    af_parse_mesh_stats("obj", "v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n", &objStats);

    AfVec3 cam = { 0.0f, 1.2f, 4.0f };
    AfSpatialSoundParams snd = af_compute_3d_audio(
        cam, 0.0f, eng.bodies[bodyIdx].position, eng.bodies[bodyIdx].velocity, eng.last_impact_joules + 6.0f
    );

    printf("[AstraForge C99 SDK] Version=%d | RenderScale=%.2f | 60->%.0f FPS | Texture=%dx%d (8K)\n",
        (int)eng.version, af_get_render_scale(&eng), af_get_effective_fps(&eng, 60.0f), texW, texH);
    printf("[FluxPhys C99] Body Pos=(%.2f, %.2f, %.2f) | AeroDrag=%.3f N | 3D Audio L=%.2f R=%.2f Doppler=%.3f\n",
        eng.bodies[bodyIdx].position.x, eng.bodies[bodyIdx].position.y, eng.bodies[bodyIdx].position.z,
        eng.last_aero_drag_n, snd.gain_left, snd.gain_right, snd.doppler_pitch);
    printf("[Model C99] Parsed OBJ vertices=%zu triangles=%zu\n", objStats.vertex_count, objStats.triangle_count);

    /* Switch live to v2.1.0 in the same unified instance */
    af_engine_set_version(&eng, AF_VERSION_2_1_0);
    printf("[Unified Switch -> v2.1.0] FluxPhys=%d | EffectiveFPS=%.0f\n",
        eng.flux_phys_enabled, af_get_effective_fps(&eng, 60.0f));
    return 0;
}
