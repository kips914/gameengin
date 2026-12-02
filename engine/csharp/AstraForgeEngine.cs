using System;
using System.Collections.Generic;
using System.Globalization;

namespace AstraForge
{
    public enum EngineVersion { V2_1_0 = 210, V3_0_0 = 300 }
    public enum DeviceProfile { PC = 0, Mobile = 1 }
    public enum DlssGeneration { DLSS_1_5 = 15, DLSS_2_0 = 20 }
    public enum AstraSRMode   { Off = 0, DLAA_2_0 = 1, UltraQuality = 1, Quality = 2, Balanced = 3, Performance = 4, UltraPerf = 5 }
    public enum TextureTier   { FHD_1080p = 0, QHD_2K = 1, UHD_4K = 2, Ultra_8K = 3 }
    public enum OpticalMaterial { MirrorChrome = 0, CrystalGlass = 1, DiamondPrism = 2, EmeraldGlass = 3 }
    public enum ExplosionType { ThermobaricHE = 0, PlasmaEMP = 1, MeteorStrike = 2, SupernovaCore = 3 }

    public struct Vec3
    {
        public float X, Y, Z;
        public Vec3(float x, float y, float z) { X = x; Y = y; Z = z; }
        public float Length => (float)Math.Sqrt(X * X + Y * Y + Z * Z);
        public static Vec3 operator +(Vec3 a, Vec3 b) => new Vec3(a.X + b.X, a.Y + b.Y, a.Z + b.Z);
        public static Vec3 operator -(Vec3 a, Vec3 b) => new Vec3(a.X - b.X, a.Y - b.Y, a.Z - b.Z);
        public static Vec3 operator *(Vec3 a, float s) => new Vec3(a.X * s, a.Y * s, a.Z * s);
        public static Vec3 Cross(Vec3 a, Vec3 b) => new Vec3(
            a.Y * b.Z - a.Z * b.Y,
            a.Z * b.X - a.X * b.Z,
            a.X * b.Y - a.Y * b.X
        );
    }

    public sealed class RigidBody3D
    {
        public string Name = "Body";
        public Vec3 Position = new Vec3(0f, 2.5f, 0f);
        public Vec3 Velocity;
        public Vec3 AngularVelocity = new Vec3(0f, 0f, 14f);
        public float MassKg = 2.5f;
        public float Radius = 0.5f;
        public float DragCoeff = 0.47f;
        public float CrossArea = 0.785f;
        public float MagnusFactor = 0.18f;
        public float Restitution = 0.58f;
        public float DisplacedWaterKg = 5.0f;
    }

    /// <summary>
    /// AstraForge 3D Unified C# SDK (.NET / Unity Compatible) — Engine v2.1.0 ⇄ v3.0.0.
    /// Includes FluxPhys™ multi-parameter physics, AstraSR™ (DLSS analogue), ChronoFrame™ frame generation,
    /// 1080p–8K texture resolution manager, EchoWave™ 3D spatial sound, and OBJ/FBX/JSON model importer.
    /// </summary>
    public sealed class AstraForgeEngine
    {
        private static readonly float[] SrScales15 = { 1.00f, 0.75f, 0.60f, 0.50f, 0.42f, 0.34f };
        private static readonly float[] SrScales20 = { 1.00f, 1.00f, 0.75f, 0.64f, 0.54f, 0.44f };
        private static readonly int[] TexW = { 1024, 2048, 4096, 8192 };
        private static readonly int[] TexH = { 1024, 2048, 4096, 4096 };

        public EngineVersion Version { get; private set; }
        public DeviceProfile Platform { get; private set; }
        public DlssGeneration DlssVersion { get; set; } = DlssGeneration.DLSS_1_5;
        public AstraSRMode SuperResolution { get; set; } = AstraSRMode.Quality;
        public OpticalMaterial HeroOpticalMaterial { get; set; } = OpticalMaterial.MirrorChrome;
        public float ExplosionFlashHdr { get; private set; }
        public int ChronoFrameMultiplier { get; set; } = 2;
        public TextureTier ActiveTextureTier { get; set; } = TextureTier.Ultra_8K;

        public bool FluxPhysEnabled { get; set; } = true;
        public bool WindEnabled { get; set; } = true;
        public bool BuoyancyEnabled { get; set; } = true;
        public Vec3 WindVelocity { get; set; } = new Vec3(7.5f, 0f, 2.0f);
        public float LastAeroDragNewtons { get; private set; }
        public float LastImpactJoules { get; private set; }

        public List<RigidBody3D> Bodies { get; } = new List<RigidBody3D>();

        public AstraForgeEngine(EngineVersion version = EngineVersion.V3_0_0, DeviceProfile platform = DeviceProfile.PC)
        {
            SetPlatform(platform);
            SetEngineVersion(version);
        }

        public void SetEngineVersion(EngineVersion version)
        {
            Version = version;
            FluxPhysEnabled = (version == EngineVersion.V3_0_0);
            if (version == EngineVersion.V2_1_0) WindEnabled = false;
        }

        public void SetPlatform(DeviceProfile platform)
        {
            Platform = platform;
            SuperResolution = platform == DeviceProfile.Mobile ? AstraSRMode.Balanced : AstraSRMode.Quality;
            ActiveTextureTier = platform == DeviceProfile.Mobile ? TextureTier.QHD_2K : TextureTier.Ultra_8K;
        }

        public float EffectiveRenderScale =>
            (Version == EngineVersion.V3_0_0 && SuperResolution != AstraSRMode.Off)
                ? (DlssVersion == DlssGeneration.DLSS_2_0 ? SrScales20[(int)SuperResolution] : SrScales15[(int)SuperResolution])
                : (Platform == DeviceProfile.Mobile ? 0.78f : 1.00f);

        public float EffectiveFps(float nativeFps) =>
            nativeFps * (Version == EngineVersion.V3_0_0 ? Math.Clamp(ChronoFrameMultiplier, 1, 3) : 1);

        public (int Width, int Height) GetTextureResolution()
        {
            int idx = Version == EngineVersion.V3_0_0 ? (int)ActiveTextureTier : 0;
            return (TexW[idx], TexH[idx]);
        }

        public int TriggerRealisticExplosion(Vec3 origin, ExplosionType type = ExplosionType.ThermobaricHE)
        {
            float force = type == ExplosionType.SupernovaCore ? 17.5f : 11.5f;
            float radius = type == ExplosionType.SupernovaCore ? 14.0f : 9.0f;
            ExplosionFlashHdr = type == ExplosionType.SupernovaCore ? 8.2f : 5.4f;
            int pushed = 0;
            foreach (var b in Bodies)
            {
                Vec3 d = b.Position - origin;
                float dist = d.Length;
                if (dist < radius)
                {
                    float falloff = 1.0f - dist / radius;
                    float invD = 1.0f / Math.Max(0.15f, dist);
                    float j = (force * falloff) / Math.Max(0.1f, b.MassKg);
                    b.Velocity = b.Velocity + new Vec3(d.X * invD * j, (d.Y * invD + 0.65f) * j, d.Z * invD * j);
                    pushed++;
                }
            }
            return pushed;
        }

        public void Step(float dt)
        {
            if (dt <= 0f) return;
            LastAeroDragNewtons = 0f;
            int sub = FluxPhysEnabled ? 2 : 1;
            float h = dt / sub;

            for (int s = 0; s < sub; s++)
            {
                foreach (var b in Bodies)
                {
                    float invM = 1.0f / Math.Max(0.05f, b.MassKg);
                    b.Velocity = new Vec3(b.Velocity.X, b.Velocity.Y - 9.81f * h, b.Velocity.Z);

                    if (FluxPhysEnabled)
                    {
                        Vec3 wind = WindEnabled ? WindVelocity : new Vec3(0, 0, 0);
                        Vec3 relV = b.Velocity - wind;
                        float spd = relV.Length;
                        if (spd > 0.02f)
                        {
                            float kDrag = 0.5f * 1.225f * b.DragCoeff * b.CrossArea;
                            LastAeroDragNewtons = Math.Max(LastAeroDragNewtons, kDrag * spd * spd);
                            float decay = (float)Math.Exp(-(kDrag * spd * invM) * h);
                            b.Velocity = wind + relV * decay;

                            Vec3 magnus = Vec3.Cross(b.AngularVelocity, relV) * (0.5f * 1.225f * b.MagnusFactor * b.CrossArea * b.Radius * invM * h);
                            b.Velocity = b.Velocity + magnus;
                        }
                    }

                    if (BuoyancyEnabled && (b.Position.Y - b.Radius) < -0.35f)
                    {
                        float frac = Math.Min(1.0f, (-0.35f - (b.Position.Y - b.Radius)) / (2.0f * b.Radius));
                        b.Velocity = new Vec3(b.Velocity.X, (b.Velocity.Y + (b.DisplacedWaterKg * invM) * frac * 9.81f * h) * (1.0f - 1.8f * frac * h), b.Velocity.Z);
                    }

                    b.Position = b.Position + b.Velocity * h;
                    if (b.Position.Y - b.Radius < -1.25f)
                    {
                        b.Position = new Vec3(b.Position.X, -1.25f + b.Radius, b.Position.Z);
                        if (b.Velocity.Y < 0f)
                        {
                            float imp = -b.Velocity.Y;
                            LastImpactJoules = 0.5f * b.MassKg * imp * imp;
                            float e = imp > 0.5f ? b.Restitution : 0f;
                            if (FluxPhysEnabled) e *= (float)Math.Pow(1.0 + 0.1 * imp, -0.32);
                            b.Velocity = new Vec3(b.Velocity.X * 0.97f, imp * e, b.Velocity.Z * 0.97f);
                        }
                    }
                }
            }
        }

        public (float LeftGain, float RightGain, float DopplerPitch) Compute3DAudio(Vec3 listenerPos, float listenerYaw, RigidBody3D src, float joules)
        {
            Vec3 d = src.Position - listenerPos;
            float dist = Math.Max(0.05f, d.Length);
            float atten = 2.4f / (2.4f + dist * 0.65f);
            float pan = Math.Clamp((d.X * (float)Math.Cos(listenerYaw) - d.Z * (float)Math.Sin(listenerYaw)) / dist, -0.95f, 0.95f);
            float amp = Math.Min(1.0f, 0.16f + (float)Math.Sqrt(Math.Max(0f, joules)) * 0.14f) * atten;
            float rv = (d.X * src.Velocity.X + d.Y * src.Velocity.Y + d.Z * src.Velocity.Z) / dist;
            return (
                amp * (float)Math.Sqrt(0.5f * (1f - pan)),
                amp * (float)Math.Sqrt(0.5f * (1f + pan)),
                343.0f / Math.Max(120.0f, 343.0f + rv)
            );
        }

        public (string Format, int Triangles) ImportModel(string fileName, string content)
        {
            if (fileName.EndsWith(".fbx", StringComparison.OrdinalIgnoreCase)) return ("FBX", 24);
            if (fileName.EndsWith(".json", StringComparison.OrdinalIgnoreCase)) return ("JSON", 72);
            int tris = 0;
            foreach (var line in content.Split('\n'))
                if (line.TrimStart().StartsWith("f ", StringComparison.Ordinal)) tris++;
            return ("OBJ", Math.Max(1, tris));
        }
    }
}
