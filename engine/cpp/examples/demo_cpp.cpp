#include "astraforge/AstraForge.hpp"
#include <iostream>

int main() {
    using namespace astraforge;
    UnifiedEngine engine(EngineVersion::V3_0_0, DeviceProfile::PC_Desktop);
    engine.setAstraSR(AstraSRMode::Quality);
    engine.setChronoFrameMultiplier(3);
    engine.setTextureTier(TextureTier::Ultra_8K);

    auto& shipBody = engine.addBody("StarshipHero", 2.5f, Vec3{0.0f, 3.2f, 0.0f});
    auto mesh = engine.importModel("Starship.obj", "v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n");

    for (int i = 0; i < 60; ++i) {
        engine.step(1.0f / 60.0f);
    }

    auto tex = engine.activeTextureResolution();
    auto audio = engine.computeSpatialImpact(Vec3{0.0f, 1.2f, 4.0f}, 0.0f, shipBody, 12.0f);

    std::cout << "[AstraForge C++17 SDK] v3.0.0 | AstraSR Scale=" << engine.effectiveRenderScale()
              << " | ChronoFrame 60->" << engine.effectiveFps(60.0f) << " FPS"
              << " | Texture=" << tex.first << "x" << tex.second << "\n";
    std::cout << "[FluxPhys C++17] HeroPos=(" << shipBody.position.x << ", " << shipBody.position.y << ", " << shipBody.position.z
              << ") | AeroDrag=" << engine.lastAeroDragN() << " N | 3D Audio L=" << audio.leftGain << " R=" << audio.rightGain << "\n";
    std::cout << "[Model C++17] Loaded " << mesh.name << " (" << mesh.format << ", tris=" << mesh.triangles << ")\n";

    engine.setEngineVersion(EngineVersion::V2_1_0);
    std::cout << "[Unified Switch -> v2.1.0] FPS=" << engine.effectiveFps(60.0f) << "\n";
    return 0;
}
