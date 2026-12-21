using System;

namespace AstraForge.Engine.Scene
{
    /// <summary>PBR-ish material description. Port of the JS material objects.</summary>
    public class Material
    {
        public string name = "Material";
        public float[] albedo = { 0.8f, 0.82f, 0.85f };
        public float metallic = 0.0f;
        public float roughness = 0.5f;
        public float transmission = 0.0f;
        public float ior = 1.5f;
        public float clearcoat = 0.0f;
        public float[] emissive = { 0f, 0f, 0f };
        public int patternType = 0;

        public Material Clone()
        {
            return new Material
            {
                name = name,
                albedo = (float[])albedo.Clone(),
                metallic = metallic,
                roughness = roughness,
                transmission = transmission,
                ior = ior,
                clearcoat = clearcoat,
                emissive = (float[])emissive.Clone(),
                patternType = patternType
            };
        }
    }
}
