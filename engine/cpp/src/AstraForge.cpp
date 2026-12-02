#include "astraforge/AstraForge.hpp"
#include <algorithm>

namespace astraforge {

UnifiedEngine::UnifiedEngine(EngineVersion ver, DeviceProfile dev)
    : version_(ver), device_(dev) {
    setDeviceProfile(dev);
    setEngineVersion(ver);
}

void UnifiedEngine::setEngineVersion(EngineVersion ver) {
    version_ = ver;
    fluxPhysEnabled_ = (ver == EngineVersion::V3_0_0);
    if (ver == EngineVersion::V2_1_0) {
        windEnabled_ = false;
    }
}

void UnifiedEngine::setDeviceProfile(DeviceProfile dev) {
    device_ = dev;
    if (dev == DeviceProfile::Mobile_Phone) {
        srMode_ = AstraSRMode::Balanced;
        texTier_ = TextureTier::QHD_2K;
    } else {
        srMode_ = AstraSRMode::Quality;
        texTier_ = TextureTier::Ultra_8K;
    }
}

RigidBody3D& UnifiedEngine::addBody(const std::string& name, float massKg, const Vec3& pos) {
    RigidBody3D rb;
    rb.name = name;
    rb.massKg = std::max(0.05f, massKg);
    rb.position = pos;
    bodies_.push_back(rb);
    return bodies_.back();
}

MeshAsset UnifiedEngine::importModel(const std::string& fileName, const std::string& rawContent) {
    MeshAsset asset;
    asset.name = fileName;
    if (fileName.find(".fbx") != std::string::npos || fileName.find(".FBX") != std::string::npos) {
        asset.format = "FBX";
        asset.vertices = 14;
        asset.triangles = 24;
    } else if (fileName.find(".json") != std::string::npos || fileName.find(".JSON") != std::string::npos) {
        asset.format = "JSON";
        asset.vertices = 48;
        asset.triangles = 72;
    } else {
        asset.format = "OBJ";
        std::istringstream iss(rawContent);
        std::string line;
        while (std::getline(iss, line)) {
            if (line.rfind("v ", 0) == 0) asset.vertices++;
            else if (line.rfind("f ", 0) == 0) asset.triangles++;
        }
    }
    return asset;
}

void UnifiedEngine::step(float dt) {
    if (dt <= 0.0f) return;
    lastAeroDragN_ = 0.0f;
    int subSteps = fluxPhysEnabled_ ? 2 : 1;
    float h = dt / static_cast<float>(subSteps);

    for (int s = 0; s < subSteps; ++s) {
        for (auto& b : bodies_) {
            float invMass = 1.0f / b.massKg;
            b.velocity.y -= 9.81f * h;

            if (fluxPhysEnabled_) {
                Vec3 relV = b.velocity - (windEnabled_ ? windVel_ : Vec3{});
                float spd = relV.length();
                if (spd > 0.02f) {
                    float kDrag = 0.5f * 1.225f * b.dragCoeff * b.crossArea;
                    lastAeroDragN_ = std::max(lastAeroDragN_, kDrag * spd * spd);
                    float decay = std::exp(-(kDrag * spd * invMass) * h);
                    b.velocity = (windEnabled_ ? windVel_ : Vec3{}) + relV * decay;

                    Vec3 magnus = b.angularVel.cross(relV) * (0.5f * 1.225f * b.magnusFactor * b.crossArea * b.radius * invMass * h);
                    b.velocity = b.velocity + magnus;
                }
                Vec3 L{b.inertia.x * b.angularVel.x, b.inertia.y * b.angularVel.y, b.inertia.z * b.angularVel.z};
                Vec3 gyro = b.angularVel.cross(L);
                b.angularVel.x -= (gyro.x / b.inertia.x) * h;
                b.angularVel.y -= (gyro.y / b.inertia.y) * h;
                b.angularVel.z -= (gyro.z / b.inertia.z) * h;
            }

            if (buoyancyEnabled_ && (b.position.y - b.radius) < -0.35f) {
                float frac = std::min(1.0f, (-0.35f - (b.position.y - b.radius)) / (2.0f * b.radius));
                b.velocity.y += (b.displacedWaterKg * invMass) * frac * 9.81f * h;
                b.velocity.y *= (1.0f - 1.8f * frac * h);
            }

            b.position = b.position + b.velocity * h;
            if (b.position.y - b.radius < -1.25f) {
                b.position.y = -1.25f + b.radius;
                if (b.velocity.y < 0.0f) {
                    float imp = -b.velocity.y;
                    lastImpactJoules_ = 0.5f * b.massKg * imp * imp;
                    float e = (imp > 0.5f) ? b.restitution : 0.0f;
                    if (fluxPhysEnabled_) e *= std::pow(1.0f + 0.1f * imp, -0.32f);
                    b.velocity.y = imp * e;
                }
            }
        }
    }
}

int UnifiedEngine::triggerRealisticExplosion(const Vec3& origin, ExplosionType type) {
    float force = (type == ExplosionType::SupernovaCore) ? 17.5f : 11.5f;
    float radius = (type == ExplosionType::SupernovaCore) ? 14.0f : 9.0f;
    explosionFlashHdr_ = (type == ExplosionType::SupernovaCore) ? 8.2f : 5.4f;
    int pushed = 0;
    for (auto& b : bodies_) {
        Vec3 d = b.position - origin;
        float dist = d.length();
        if (dist < radius) {
            float falloff = 1.0f - dist / radius;
            float invD = 1.0f / std::max(0.15f, dist);
            float j = (force * falloff) / std::max(0.1f, b.massKg);
            b.velocity.x += d.x * invD * j;
            b.velocity.y += (d.y * invD + 0.65f) * j;
            b.velocity.z += d.z * invD * j;
            pushed++;
        }
    }
    return pushed;
}

float UnifiedEngine::effectiveRenderScale() const {
    static const float kScales15[6] = {1.00f, 0.75f, 0.60f, 0.50f, 0.42f, 0.34f};
    static const float kScales20[6] = {1.00f, 1.00f, 0.75f, 0.64f, 0.54f, 0.44f};
    if (version_ == EngineVersion::V3_0_0 && srMode_ != AstraSRMode::Off) {
        const float* table = (dlssGen_ == DlssGeneration::DLSS_2_0) ? kScales20 : kScales15;
        return table[static_cast<int>(srMode_)];
    }
    return (device_ == DeviceProfile::Mobile_Phone) ? 0.78f : 1.00f;
}

float UnifiedEngine::effectiveFps(float nativeFps) const {
    return nativeFps * static_cast<float>(version_ == EngineVersion::V3_0_0 ? chronoMult_ : 1);
}

std::pair<int, int> UnifiedEngine::activeTextureResolution() const {
    static const int kW[4] = {1920, 2560, 3840, 7680};
    static const int kH[4] = {1080, 1440, 2160, 4320};
    int idx = (version_ == EngineVersion::V3_0_0) ? static_cast<int>(texTier_) : 0;
    return {kW[idx], kH[idx]};
}

SpatialAudioFrame UnifiedEngine::computeSpatialImpact(
    const Vec3& camPos, float camYaw, const RigidBody3D& body, float joules
) const {
    SpatialAudioFrame out;
    Vec3 d = body.position - camPos;
    float dist = std::max(0.05f, d.length());
    float atten = 2.4f / (2.4f + dist * 0.65f);
    float rightX = std::cos(camYaw), rightZ = -std::sin(camYaw);
    float pan = std::clamp((d.x * rightX + d.z * rightZ) / dist, -0.95f, 0.95f);
    float amp = std::min(1.0f, 0.16f + std::sqrt(std::max(0.0f, joules)) * 0.14f) * atten;
    out.leftGain = amp * std::sqrt(0.5f * (1.0f - pan));
    out.rightGain = amp * std::sqrt(0.5f * (1.0f + pan));
    float rv = (d.x * body.velocity.x + d.y * body.velocity.y + d.z * body.velocity.z) / dist;
    out.dopplerShift = 343.0f / std::max(120.0f, 343.0f + rv);
    out.reverbMix = std::min(0.65f, 0.14f + dist * 0.025f);
    return out;
}

} // namespace astraforge
