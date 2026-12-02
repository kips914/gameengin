using System;
using AstraForge;

public static class Program
{
    public static void Main()
    {
        var engine = new AstraForgeEngine(EngineVersion.V3_0_0, DeviceProfile.PC)
        {
            SuperResolution = AstraSRMode.Quality,
            ChronoFrameMultiplier = 3,
            ActiveTextureTier = TextureTier.Ultra_8K
        };

        var body = new RigidBody3D { Name = "MechaCore", MassKg = 2.5f, Position = new Vec3(0, 3.0f, 0) };
        engine.Bodies.Add(body);

        for (int i = 0; i < 60; i++) engine.Step(1.0f / 60.0f);

        var tex = engine.GetTextureResolution();
        var snd = engine.Compute3DAudio(new Vec3(0, 1.2f, 4.0f), 0f, body, 10.0f);
        var model = engine.ImportModel("MechaCore.fbx", "");

        Console.WriteLine($"[AstraForge C# SDK] v3.0.0 | Scale={engine.EffectiveRenderScale:F2} | 60->{engine.EffectiveFps(60):F0} FPS | Tex={tex.Width}x{tex.Height}");
        Console.WriteLine($"[FluxPhys C#] AeroDrag={engine.LastAeroDragNewtons:F3} N | 3D Audio L={snd.LeftGain:F2} R={snd.RightGain:F2} | Model={model.Format}({model.Triangles} tris)");

        engine.SetEngineVersion(EngineVersion.V2_1_0);
        Console.WriteLine($"[Unified Switch -> v2.1.0] FPS={engine.EffectiveFps(60):F0}");
    }
}
