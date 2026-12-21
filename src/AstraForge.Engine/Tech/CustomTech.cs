using System;
using System.Collections.Generic;
using AstraForge.Engine.Math;

namespace AstraForge.Engine.Tech
{
    /// <summary>Container for the built-in advanced tech modules.</summary>
    public class CustomTechRegistry
    {
        private Dictionary<string, object> modules = new();

        public void Register(object techModule)
        {
            var idProp = techModule.GetType().GetProperty("id");
            string id = idProp?.GetValue(techModule) as string;
            if (id != null) modules[id] = techModule;
        }

        public object Get(string id)
        {
            modules.TryGetValue(id, out var m);
            return m;
        }

        public void UpdateAll(AstraForgeEngine engine, float dt)
        {
            foreach (var m in modules.Values)
            {
                var mt = m.GetType().GetMethod("onUpdate");
                if (mt == null) continue;
                var ps = mt.GetParameters();
                if (ps.Length >= 2) mt.Invoke(m, new object[] { engine, dt });
                else mt.Invoke(m, new object[] { engine });
            }
        }

        public void ApplyUniformsAll(GlUniformSink sink, AstraForgeEngine engine)
        {
            foreach (var m in modules.Values)
            {
                var mt = m.GetType().GetMethod("onApplyUniforms");
                mt?.Invoke(m, new object[] { sink, engine });
            }
        }
    }

    /// <summary>Minimal CPU-light ray tracing proxy packer. Port of customTech.js LiteRayTech.</summary>
    public class LiteRayTech
    {
        public string id = "literay";
        public string name = "LiteRay™ (Минимальная трассировка лучей)";
        public bool enabled = true;
        public int maxProxies = 12;
        public int proxyCount = 0;
        public float[] proxyPosRad = new float[12 * 4];
        public float[] proxyColorMeta = new float[12 * 4];
        public float lastCpuMs = 0;

        public void onUpdate(AstraForgeEngine engine)
        {
            proxyCount = 0;
            if (!enabled) return;
            foreach (var e in engine.entities)
            {
                if (!e.visible || e.isFloor || proxyCount >= 8) continue;
                int b = proxyCount * 4;
                proxyPosRad[b] = e.position.x;
                proxyPosRad[b + 1] = e.position.y;
                proxyPosRad[b + 2] = e.position.z;
                proxyPosRad[b + 3] = e.GetBoundingRadius();
                proxyColorMeta[b] = e.material.albedo[0];
                proxyColorMeta[b + 1] = e.material.albedo[1];
                proxyColorMeta[b + 2] = e.material.albedo[2];
                proxyColorMeta[b + 3] = e.id;
                proxyCount++;
            }
            var mapP = engine.worldMap.mapProxies;
            for (int m = 0; m < mapP.Count && proxyCount < maxProxies; m++)
            {
                var mp = mapP[m];
                int b = proxyCount * 4;
                proxyPosRad[b] = mp[0];
                proxyPosRad[b + 1] = mp[1];
                proxyPosRad[b + 2] = mp[2];
                proxyPosRad[b + 3] = mp[3];
                proxyColorMeta[b] = mp[4];
                proxyColorMeta[b + 1] = mp[5];
                proxyColorMeta[b + 2] = mp[6];
                proxyColorMeta[b + 3] = -200 - m;
                proxyCount++;
            }
        }

        public void onApplyUniforms(GlUniformSink gl, AstraForgeEngine engine)
        {
            gl.SetInt("u_LiteRayEnabled", enabled ? 1 : 0);
            gl.SetInt("u_ProxyCount", proxyCount);
            if (proxyCount > 0)
            {
                gl.SetVec4Array("u_ProxyPosRad", proxyPosRad, proxyCount);
                gl.SetVec4Array("u_ProxyColorMeta", proxyColorMeta, proxyCount);
            }
        }
    }

    /// <summary>Dynamic resolution + CAS sharpening + auto-LOD. Port of customTech.js HyperOptTech.</summary>
    public class HyperOptTech
    {
        public string id = "hyperopt";
        public string name = "HyperOpt™ (Повышенная оптимизация ресурсов)";
        public bool enabled = true;
        public float manualMaxScale = 1.0f;
        public float dynamicScale = 0.78f;
        public int recommendedLod = 0;
        public float casSharpness = 0.82f;
        public float savedPixelPct = 39.0f;
        public float lastCpuMs = 0;

        public void SetEnabled(bool val)
        {
            enabled = val;
            dynamicScale = val ? MathF.Min(manualMaxScale, 0.78f) : manualMaxScale;
            casSharpness = val ? 0.82f : 0.15f;
            _recalc();
        }

        public void SetManualMaxScale(float s)
        {
            manualMaxScale = MathF.Max(0.5f, MathF.Min(1.0f, s));
            dynamicScale = enabled ? MathF.Min(dynamicScale, manualMaxScale) : manualMaxScale;
            _recalc();
        }

        public float GetEffectiveScale() => enabled ? dynamicScale : manualMaxScale;

        private void _recalc()
        {
            float s = GetEffectiveScale();
            savedPixelPct = MathF.Max(0, (1.0f - s * s) * 100.0f);
        }

        public void onUpdate(AstraForgeEngine engine, float dt)
        {
            engine.physics.sleepOptimizationEnabled = enabled;
            if (enabled)
            {
                float fps = engine.profiler.fps;
                if (fps > 5 && fps < 52)
                {
                    dynamicScale = MathF.Max(0.56f, dynamicScale - 0.18f * dt);
                    recommendedLod = dynamicScale < 0.66f ? 2 : 1;
                }
                else if (fps > 58)
                {
                    float cap = MathF.Min(manualMaxScale, 0.82f);
                    dynamicScale = MathF.Min(cap, dynamicScale + 0.08f * dt);
                    recommendedLod = engine.camera.distance > 6.5f ? 1 : 0;
                }
                casSharpness = 0.84f;
            }
            else
            {
                dynamicScale = manualMaxScale;
                recommendedLod = 0;
                casSharpness = 0.15f;
            }
            _recalc();
        }

        public void onApplyUniforms(GlUniformSink gl, AstraForgeEngine engine)
        {
            gl.SetInt("u_HyperOptEnabled", enabled ? 1 : 0);
        }
    }

    /// <summary>On/off toggle tech (NanoGI / MicroShadow). Port of customTech.js SimpleFlagTech.</summary>
    public class SimpleFlagTech
    {
        public string id, name, uniformName;
        public bool enabled = true;

        public SimpleFlagTech(string id, string name, string uniformName, bool initial = true)
        {
            this.id = id; this.name = name; this.uniformName = uniformName; this.enabled = initial;
        }

        public void onUpdate(AstraForgeEngine engine, float dt) { }
        public void onApplyUniforms(GlUniformSink gl, AstraForgeEngine engine)
        {
            gl.SetInt(uniformName, enabled ? 1 : 0);
        }
    }

    /// <summary>Thin uniform sink the renderer implements so tech modules stay GL-agnostic.</summary>
    public abstract class GlUniformSink
    {
        public abstract void SetInt(string name, int value);
        public abstract void SetVec4Array(string name, float[] data, int count);
    }
}
