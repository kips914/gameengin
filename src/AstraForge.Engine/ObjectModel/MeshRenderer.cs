using AstraForge.Engine.Scene;

namespace AstraForge.Engine.ObjectModel
{
    /// <summary>Describes how a mesh is drawn: material(s) and render settings.</summary>
    public class MeshRenderer : Component
    {
        public Material material = Materials.Presets[0];
    }
}
