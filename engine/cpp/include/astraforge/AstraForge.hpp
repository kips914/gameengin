#pragma once

#include <cmath>
#include <cstdint>
#include <sstream>
#include <string>
#include <vector>

namespace astraforge {

enum class EngineVersion { V2_1_0 = 210, V3_0_0 = 300 };
enum class DeviceProfile { PC_Desktop = 0, Mobile_Phone = 1 };
enum class DlssGeneration { DLSS_1_5 = 15, DLSS_2_0 = 20 };
enum class AstraSRMode   { Off = 0, DLAA_2_0 = 1, UltraQuality = 1, Quality = 2, Balanced = 3, Performance = 4, UltraPerf = 5 };
enum class TextureTier   { FHD_1080p = 0, QHD_2K = 1, UHD_4K = 2, Ultra_8K = 3 };
enum class OpticalPreset { MirrorChrome = 0, CrystalGlass = 1, DiamondPrism = 2, EmeraldGlass = 3 };
enum class ExplosionType { ThermobaricHE = 0, PlasmaEMP = 1, MeteorStrike = 2, SupernovaCore = 3 };

struct Vec3 {
    float x = 0.0f, y = 0.0f, z = 0.0f;
    Vec3() = default;
    Vec3(float px, float py, float pz) : x(px), y(py), z(pz) {}
    Vec3 operator+(const Vec3& o) const { return {x + o.x, y + o.y, z + o.z}; }
    Vec3 operator-(const Vec3& o) const { return {x - o.x, y - o.y, z - o.z}; }
    Vec3 operator*(float s) const { return {x * s, y * s, z * s}; }
    Vec3 cross(const Vec3& o) const { return {y * o.z - z * o.y, z * o.x - x * o.z, x * o.y - y * o.x}; }
    float length() const { return std::sqrt(x * x + y * y + z * z); }
};

struct RigidBody3D {
    std::string name;
    Vec3 position{0.0f, 2.0f, 0.0f};
    Vec3 velocity{};
    Vec3 angularVel{0.0f, 0.0f, 12.0f};
    Vec3 inertia{0.25f, 0.30f, 0.22f};
    float massKg = 2.5f;
    float radius = 0.5f;
    float dragCoeff = 0.47f;
    float crossArea = 0.785f;
    float magnusFactor = 0.18f;
    float restitution = 0.58f;
    float rollingResistance = 0.022f;
    float displacedWaterKg = 5.0f;
};

struct MeshAsset {
    std::string name;
    std::string format;
    std::size_t vertices = 0;
    std::size_t triangles = 0;
    bool hasAnimation = true;
};

struct SpatialAudioFrame {
    float leftGain = 0.0f;
    float rightGain = 0.0f;
    float dopplerShift = 1.0f;
    float reverbMix = 0.2f;
};

class UnifiedEngine {
public:
    explicit UnifiedEngine(
        EngineVersion ver = EngineVersion::V3_0_0,
        DeviceProfile dev = DeviceProfile::PC_Desktop
    );

    void setEngineVersion(EngineVersion ver);
    EngineVersion version() const { return version_; }

    void setDeviceProfile(DeviceProfile dev);
    void setDlssGeneration(DlssGeneration gen) { dlssGen_ = gen; }
    DlssGeneration dlssGeneration() const { return dlssGen_; }
    void setAstraSR(AstraSRMode mode) { srMode_ = mode; }
    void setChronoFrameMultiplier(int mult) { chronoMult_ = (mult < 1 ? 1 : (mult > 3 ? 3 : mult)); }
    void setTextureTier(TextureTier tier) { texTier_ = tier; }
    void setOpticalMaterial(OpticalPreset preset) { opticalPreset_ = preset; }
    int triggerRealisticExplosion(const Vec3& origin, ExplosionType type = ExplosionType::ThermobaricHE);
    void setWind(const Vec3& w, bool enabled) { windVel_ = w; windEnabled_ = enabled; }
    void setWaterBuoyancy(bool enabled) { buoyancyEnabled_ = enabled; }

    RigidBody3D& addBody(const std::string& name, float massKg, const Vec3& pos);
    MeshAsset importModel(const std::string& fileName, const std::string& rawContent);
    void step(float dt);

    float effectiveRenderScale() const;
    float effectiveFps(float nativeFps) const;
    std::pair<int, int> activeTextureResolution() const;
    SpatialAudioFrame computeSpatialImpact(const Vec3& camPos, float camYaw, const RigidBody3D& body, float joules) const;

    float lastAeroDragN() const { return lastAeroDragN_; }
    float lastImpactJoules() const { return lastImpactJoules_; }
    float explosionFlashHdr() const { return explosionFlashHdr_; }
    const std::vector<RigidBody3D>& bodies() const { return bodies_; }

private:
    EngineVersion version_;
    DeviceProfile device_;
    DlssGeneration dlssGen_ = DlssGeneration::DLSS_1_5;
    AstraSRMode srMode_ = AstraSRMode::Quality;
    int chronoMult_ = 2;
    TextureTier texTier_ = TextureTier::Ultra_8K;
    OpticalPreset opticalPreset_ = OpticalPreset::MirrorChrome;
    float explosionFlashHdr_ = 0.0f;

    bool fluxPhysEnabled_ = true;
    bool windEnabled_ = true;
    bool buoyancyEnabled_ = true;
    Vec3 windVel_{7.5f, 0.0f, 2.0f};
    float lastAeroDragN_ = 0.0f;
    float lastImpactJoules_ = 0.0f;
    std::vector<RigidBody3D> bodies_;
};

} // namespace astraforge
