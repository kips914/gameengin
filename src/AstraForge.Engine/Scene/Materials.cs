using System.Collections.Generic;

namespace AstraForge.Engine.Scene
{
    /// <summary>Eight material presets + helper. Port of engine/web/renderer/materials.js.</summary>
    public static class Materials
    {
        public static List<Material> Presets = new List<Material>
        {
            new Material { name="Зеркало", albedo=new[]{0.97f,0.98f,1.00f}, metallic=1.0f, roughness=0.015f, transmission=0.0f, ior=1.5f, clearcoat=1.0f, emissive=new[]{0f,0f,0f}, patternType=Patterns.SOLID },
            new Material { name="Золото", albedo=new[]{1.00f,0.78f,0.32f}, metallic=1.0f, roughness=0.11f, transmission=0.0f, ior=1.5f, clearcoat=0.2f, emissive=new[]{0f,0f,0f}, patternType=Patterns.BRUSHED_METAL },
            new Material { name="Стекло", albedo=new[]{0.86f,0.96f,1.00f}, metallic=0.0f, roughness=0.02f, transmission=0.92f, ior=1.52f, clearcoat=1.0f, emissive=new[]{0f,0f,0f}, patternType=Patterns.SOLID },
            new Material { name="Рубин-Хром", albedo=new[]{0.95f,0.14f,0.28f}, metallic=0.92f, roughness=0.08f, transmission=0.0f, ior=1.5f, clearcoat=0.8f, emissive=new[]{0f,0f,0f}, patternType=Patterns.SOLID },
            new Material { name="Мрамор", albedo=new[]{0.93f,0.92f,0.90f}, metallic=0.02f, roughness=0.12f, transmission=0.0f, ior=1.5f, clearcoat=0.85f, emissive=new[]{0f,0f,0f}, patternType=Patterns.MARBLE },
            new Material { name="Керамика", albedo=new[]{0.18f,0.56f,0.92f}, metallic=0.0f, roughness=0.28f, transmission=0.0f, ior=1.5f, clearcoat=0.65f, emissive=new[]{0f,0f,0f}, patternType=Patterns.SOLID },
            new Material { name="Неон", albedo=new[]{0.08f,0.95f,0.82f}, metallic=0.35f, roughness=0.18f, transmission=0.0f, ior=1.5f, clearcoat=0.4f, emissive=new[]{0.15f,1.35f,1.15f}, patternType=Patterns.CARBON_GRID },
            new Material { name="Голограмма", albedo=new[]{0.82f,0.75f,1.00f}, metallic=0.88f, roughness=0.06f, transmission=0.0f, ior=1.5f, clearcoat=0.9f, emissive=new[]{0f,0f,0f}, patternType=Patterns.IRIDESCENT },
        };

        public static Material Clone(Material src)
        {
            return new Material
            {
                name = src.name,
                albedo = (float[])src.albedo.Clone(),
                metallic = src.metallic,
                roughness = src.roughness,
                transmission = src.transmission,
                ior = src.ior,
                clearcoat = src.clearcoat,
                emissive = (float[])src.emissive.Clone(),
                patternType = src.patternType
            };
        }
    }
}
