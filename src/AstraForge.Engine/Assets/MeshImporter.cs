using System;
using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AstraForge.Engine.Assets
{
    /// <summary>Runtime artifact produced for a mesh source file.</summary>
    public class MeshAsset
    {
        public string primitive = "cube"; // cube | sphere | cylinder | torus | capsule | cone | plane
        public string sourcePath;
    }

    /// <summary>Imports our simple JSON mesh descriptor format (.amsh).</summary>
    public class MeshImporter : IImporter
    {
        public string Type => "mesh";
        public bool CanImport(string absolutePath) =>
            absolutePath.EndsWith(".amsh", StringComparison.OrdinalIgnoreCase);

        public object Import(AssetRecord rec)
        {
            try
            {
                var doc = JsonNode.Parse(File.ReadAllText(rec.absolutePath))?.AsObject();
                var prim = doc?["primitive"]?.GetValue<string>() ?? "cube";
                return new MeshAsset { primitive = prim, sourcePath = rec.path };
            }
            catch
            {
                return new MeshAsset { primitive = "cube", sourcePath = rec.path };
            }
        }
    }
}
