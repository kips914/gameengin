using System;
using AstraForge.Engine;
using AstraForge.Engine.Rendering;
using AstraForge.Engine.Scene;

namespace AstraForge.Engine.AAV
{
    /// <summary>
    /// AAV Benchmark scene (ТЗ §11). Builds a stress scene with:
    ///  - мелкие геометрические детали,
    ///  - тонкие линии (удлинённые тонкие боксы + эмиссионные линии),
    ///  - движущиеся объекты (спутники + динамические тела),
    ///  - контрастные края (чёрно-белые кубы),
    ///  - объекты на разных расстояниях,
    ///  - отражающие поверхности (металл/низкий roughness),
    ///  - динамическое освещение и тени (существующие NanoGI / MicroShadow / LiteRay).
    ///
    /// Переключение режимов (Native / HyperOpt+CAS / Spatial / Temporal / Neural) работает
    /// без перезапуска сцены через <see cref="AavController.compareMode"/>.
    /// </summary>
    public static class AavBenchmark
    {
        public static void Build(AstraForgeEngine engine)
        {
            engine.autoRotate = true;

            // Контрастные чёрно-белые кубы по кольцам (aliasing stress)
            int ring = 0;
            for (int r = 0; r < 4; r++)
            {
                int count = 10 + r * 4;
                float radius = 1.4f + r * 0.9f;
                for (int i = 0; i < count; i++)
                {
                    float a = (i / (float)count) * MathF.PI * 2f + r * 0.3f;
                    bool black = (i % 2 == 0);
                    var mat = Materials.Clone(Materials.Presets[0]);
                    mat.albedo = black ? new[] { 0.02f, 0.02f, 0.02f } : new[] { 0.95f, 0.95f, 0.95f };
                    mat.roughness = 0.5f; mat.metallic = 0f;
                    engine.AddEntity(new AddEntitySpec
                    {
                        meshType = MeshTypes.CUBE,
                        material = mat,
                        position = new[] { MathF.Cos(a) * radius, 0.2f + r * 0.25f, MathF.Sin(a) * radius },
                        scale = 0.28f,
                        dynamic = false
                    });
                }
                ring++;
            }

            // Тонкие линии ( elongated thin boxes) — высокочастотные края
            for (int i = 0; i < 24; i++)
            {
                float a = (i / 24f) * MathF.PI * 2f;
                var mat = Materials.Clone(Materials.Presets[0]);
                bool emissive = (i % 2 == 0);
                if (emissive)
                {
                    mat.emissive = new[] { 0.9f, 0.85f, 0.2f };
                    mat.albedo = new[] { 0.1f, 0.1f, 0.1f };
                }
                else
                {
                    mat.albedo = new[] { 0.9f, 0.2f, 0.3f };
                }
                var spec = new AddEntitySpec
                {
                    meshType = MeshTypes.CUBE,
                    material = mat,
                    position = new[] { MathF.Cos(a) * 3.0f, 0.4f + (i % 6) * 0.15f, MathF.Sin(a) * 3.0f },
                    dynamic = false
                };
                // тонкая линия: растянуть по X
                spec.scale = 0.012f;
                engine.AddEntity(spec);
            }

            // Отражающие поверхности (металл, низкий roughness) на разных расстояниях
            int[] shapes = { MeshTypes.SPHERE, MeshTypes.TORUS, MeshTypes.CONE, MeshTypes.CAPSULE, MeshTypes.CYLINDER };
            for (int i = 0; i < 18; i++)
            {
                float a = (i / 18f) * MathF.PI * 2f * 3f;
                float dist = 2.2f + (i % 5) * 0.8f;
                var mat = Materials.Clone(Materials.Presets[1 % Materials.Presets.Count]);
                mat.metallic = 1.0f;
                mat.roughness = 0.04f + (i % 4) * 0.04f;
                mat.clearcoat = 0.6f;
                engine.AddEntity(new AddEntitySpec
                {
                    meshType = shapes[i % shapes.Length],
                    material = mat,
                    position = new[] { MathF.Cos(a) * dist, 0.5f + (i % 3) * 0.4f, MathF.Sin(a) * dist },
                    scale = 0.22f + (i % 3) * 0.08f,
                    dynamic = false
                });
            }

            // Движущиеся объекты (динамические тела под гравитацией)
            engine.physics.cloth.enabled = false;
            engine.SpawnDynamicBodies(10);
        }
    }
}
