using System;
using System.Collections.Generic;

namespace AstraForge.Engine.Assets
{
    /// <summary>Metadata + runtime artifact for one imported asset.</summary>
    public class AssetRecord
    {
        public string guid;            // stable across sessions (derived from project-relative path)
        public string path;            // project-relative path
        public string absolutePath;
        public string type;            // mesh | texture | audio | prefab | material | script | unknown
        public string hash;            // content hash, used to detect changes -> reimport
        public long lastWrite;
        public List<string> dependsOn = new List<string>(); // guids this asset depends on
        public object artifact;        // runtime artifact produced by an importer (in-memory only)
    }
}
