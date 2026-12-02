from astraforge import AstraForgeEngine, AstraSRMode, DeviceProfile, EngineVersion, TextureTier


def main() -> None:
    eng = AstraForgeEngine(version=EngineVersion.V3_0_0, platform=DeviceProfile.PC)
    eng.sr_mode = AstraSRMode.QUALITY
    eng.chrono_frame_mult = 3
    eng.texture_tier = TextureTier.ULTRA_8K

    hero = eng.add_body("AstraBot", mass_kg=2.5, position=(0.0, 3.1, 0.0))
    model = eng.import_model("AstraBot.json", '{"vertices":[0,0,0, 1,0,0, 0,1,0], "indices":[0,1,2]}')

    for _ in range(60):
        eng.step(1.0 / 60.0)

    snd = eng.compute_3d_audio((0.0, 1.2, 4.0), 0.0, hero, joules=12.5)
    print(
        f"[AstraForge Python3 SDK] v3.0.0 | AstraSR={eng.effective_render_scale():.2f} "
        f"| ChronoFrame 60->{eng.effective_fps(60):.0f} FPS | Tex={eng.active_texture_resolution()}"
    )
    print(f"[FluxPhys Python3] Pos={[round(c, 2) for c in hero.position]} | Drag={eng.last_aero_drag_n:.3f}N | 3D Audio={snd}")
    print(f"[Model Python3] {model}")

    eng.set_engine_version(EngineVersion.V2_1_0)
    print(f"[Unified Switch -> v2.1.0] FluxPhys={eng.flux_phys_enabled} | FPS={eng.effective_fps(60):.0f}")


if __name__ == "__main__":
    main()
