using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;

namespace AstraForge.Engine.Assets
{
    /// <summary>
    /// Central registry of a project's assets. Scans a folder tree, assigns a stable GUID
    /// per asset, tracks dependencies, imports source files into runtime artifacts, and
    /// re-imports a source when its content changes (notifying listeners).
    /// </summary>
    public class AssetDatabase
    {
        public string root;
        private Dictionary<string, AssetRecord> _byGuid = new();
        private Dictionary<string, string> _guidByPath = new();
        private Dictionary<string, AssetRecord> _byAbsPath = new();
        private List<IImporter> _importers = new();

        public event Action<AssetRecord> OnReimport;

        public AssetDatabase(string root) { this.root = root; }

        public void RegisterImporter(IImporter imp) { _importers.Add(imp); }

        public IReadOnlyDictionary<string, AssetRecord> Records => _byGuid;

        /// <summary>Scan the project folder: create/update records, import changed files, prune deleted ones.</summary>
        public void Scan()
        {
            if (!Directory.Exists(root)) return;
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var abs in Directory.EnumerateFiles(root, "*", SearchOption.AllDirectories))
            {
                if (abs.EndsWith(".meta", StringComparison.OrdinalIgnoreCase)) continue;
                seen.Add(abs);
                var rel = RelPath(abs);
                var contentHash = HashFile(abs);
                var mtime = File.GetLastWriteTimeUtc(abs).Ticks;

                if (!_byAbsPath.TryGetValue(abs, out var rec) || rec.hash != contentHash)
                {
                    bool isNew = rec == null;
                    if (rec == null)
                    {
                        rec = new AssetRecord { guid = GuidFor(rel), absolutePath = abs, path = rel };
                        _byGuid[rec.guid] = rec;
                        _guidByPath[rel] = rec.guid;
                        _byAbsPath[abs] = rec;
                    }
                    rec.hash = contentHash;
                    rec.lastWrite = mtime;
                    rec.absolutePath = abs;
                    rec.path = rel;
                    rec.type = TypeFor(abs);
                    rec.artifact = RunImporter(rec);
                    if (!isNew) OnReimport?.Invoke(rec);
                }
            }

            foreach (var abs in new List<string>(_byAbsPath.Keys))
            {
                if (!seen.Contains(abs))
                {
                    var r = _byAbsPath[abs];
                    _byAbsPath.Remove(abs);
                    _byGuid.Remove(r.guid);
                    _guidByPath.Remove(r.path);
                }
            }
        }

        private object RunImporter(AssetRecord rec)
        {
            foreach (var imp in _importers)
                if (imp.CanImport(rec.absolutePath)) return imp.Import(rec);
            return null;
        }

        public AssetRecord GetByGuid(string guid) => _byGuid.TryGetValue(guid, out var r) ? r : null;
        public AssetRecord GetByPath(string relPath) => _guidByPath.TryGetValue(relPath, out var g) ? GetByGuid(g) : null;
        public string GuidForPath(string relPath) => _guidByPath.TryGetValue(relPath, out var g) ? g : null;

        /// <summary>Resolve an AssetRef to its record (by GUID, falling back to path).</summary>
        public AssetRecord Resolve(AssetRef aref) =>
            (aref.guid != null && _byGuid.TryGetValue(aref.guid, out var r)) ? r
            : (aref.path != null ? GetByPath(aref.path) : null);

        public AssetRef RefForPath(string relPath)
        {
            var g = GuidForPath(relPath);
            return g != null ? new AssetRef(g, relPath) : default;
        }

        public void AddDependency(string fromGuid, string toGuid)
        {
            var r = GetByGuid(fromGuid);
            if (r != null && !r.dependsOn.Contains(toGuid)) r.dependsOn.Add(toGuid);
        }

        private string RelPath(string abs)
        {
            var rel = abs.Substring(root.Length).TrimStart(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            return rel.Replace('\\', '/');
        }

        private static string TypeFor(string abs)
        {
            var e = Path.GetExtension(abs).ToLowerInvariant();
            return e switch
            {
                ".amsh" => "mesh",
                ".png" => "texture", ".jpg" => "texture", ".jpeg" => "texture", ".tga" => "texture",
                ".wav" => "audio", ".mp3" => "audio", ".ogg" => "audio",
                ".prefab" => "prefab",
                ".mat" => "material",
                ".cs" => "script",
                _ => "unknown"
            };
        }

        private static string HashFile(string abs)
        {
            using var md5 = MD5.Create();
            using var s = File.OpenRead(abs);
            var b = md5.ComputeHash(s);
            var sb = new StringBuilder(b.Length * 2);
            foreach (var x in b) sb.Append(x.ToString("x2"));
            return sb.ToString();
        }

        // Stable per project-relative path (independent of content, so re-import keeps the GUID).
        private static string GuidFor(string rel)
        {
            using var md5 = MD5.Create();
            var b = md5.ComputeHash(Encoding.UTF8.GetBytes("astraforge:" + rel));
            var sb = new StringBuilder(b.Length * 2);
            foreach (var x in b) sb.Append(x.ToString("x2"));
            return sb.ToString();
        }
    }
}
