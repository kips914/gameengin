using AstraForge.Engine.Assets;
using AstraForge.Engine.Scene;

namespace AstraForge.Engine.ObjectModel
{
    /// <summary>
    /// Stores the mesh for a GameObject. References a built-in primitive (meshType) for now;
    /// an external mesh <see cref="AssetRef"/> can be supplied and resolved through the
    /// Asset Database when mesh assets are wired in.
    /// </summary>
    public class MeshFilter : Component
    {
        public int meshType = MeshTypes.CUBE;
        public AssetRef asset; // optional external mesh; empty => use meshType
    }
}
