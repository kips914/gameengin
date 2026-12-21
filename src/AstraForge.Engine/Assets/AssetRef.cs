using System;

namespace AstraForge.Engine.Assets
{
    /// <summary>
    /// Serializable reference to an external asset. Stored as GUID + path, never as an
    /// in-memory object pointer - so a scene serialized here loads correctly in a
    /// different process where the original object references no longer exist.
    /// </summary>
    public struct AssetRef : IEquatable<AssetRef>
    {
        public string guid;
        public string path; // project-relative, e.g. "Assets/Meshes/cube.amsh"

        public AssetRef(string guid, string path) { this.guid = guid; this.path = path; }

        public bool IsValid => !string.IsNullOrEmpty(guid);
        public bool Equals(AssetRef other) => guid == other.guid && path == other.path;
        public override bool Equals(object o) => o is AssetRef r && Equals(r);
        public override int GetHashCode() => (guid?.GetHashCode() ?? 0) ^ (path?.GetHashCode() ?? 0);
        public override string ToString() => $"AssetRef({guid}, {path})";
    }
}
