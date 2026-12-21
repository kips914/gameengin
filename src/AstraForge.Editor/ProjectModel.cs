using System;
using System.Collections.Generic;
using System.IO;
using System.Text.Json;

namespace AstraForge.Editor
{
    /// <summary>Per-project editor settings (resolution, quality, AAV defaults, start scene).</summary>
    public class ProjectSettings
    {
        public int Width { get; set; } = 1280;
        public int Height { get; set; } = 720;
        public string Quality { get; set; } = "ultra";          // low | medium | high | ultra
        public bool AavEnabled { get; set; } = true;
        public string AavQuality { get; set; } = "balanced";    // performance | balanced | quality | ultra
        public float AavScale { get; set; } = 0.67f;
        public float AavSharpness { get; set; } = 0.35f;
        public string StartScene { get; set; } = "main.json";
    }

    /// <summary>
    /// An AstraForge game project. Lives in %USERPROFILE%/Documents/AstraForgeProjects/&lt;Name&gt;
    /// and holds a project.json + an Assets/ folder. Scanned by the Hub at startup.
    /// </summary>
    public class EditorProject
    {
        public string Name { get; set; } = "New Project";
        public string Path { get; set; } = "";
        public ProjectSettings Settings { get; set; } = new ProjectSettings();

        public static string RootDir()
        {
            var docs = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
            return System.IO.Path.Combine(docs, "AstraForgeProjects");
        }

        public static List<EditorProject> Scan()
        {
            var list = new List<EditorProject>();
            var root = RootDir();
            if (!Directory.Exists(root)) return list;
            foreach (var dir in Directory.GetDirectories(root))
            {
                var pj = System.IO.Path.Combine(dir, "project.json");
                if (File.Exists(pj))
                {
                    try { var p = Load(pj); if (p != null) list.Add(p); } catch { }
                }
            }
            return list;
        }

        public static EditorProject Load(string path)
        {
            try
            {
                var p = JsonSerializer.Deserialize<EditorProject>(File.ReadAllText(path));
                if (p == null) return null;
                p.Path = System.IO.Path.GetDirectoryName(path);
                if (p.Settings == null) p.Settings = new ProjectSettings();
                return p;
            }
            catch { return null; }
        }

        public void Save()
        {
            if (string.IsNullOrEmpty(Path)) return;
            Directory.CreateDirectory(Path);
            Directory.CreateDirectory(AssetsDir());
            File.WriteAllText(
                System.IO.Path.Combine(Path, "project.json"),
                JsonSerializer.Serialize(this, new JsonSerializerOptions { WriteIndented = true }));
        }

        public string AssetsDir() => System.IO.Path.Combine(Path, "Assets");

        public static EditorProject Create(string name)
        {
            var root = RootDir();
            var dir = System.IO.Path.Combine(root, Sanitize(name));
            int n = 1; var orig = dir;
            while (Directory.Exists(dir)) { dir = orig + "_" + n; n++; }
            Directory.CreateDirectory(dir);
            var p = new EditorProject { Name = name, Path = dir, Settings = new ProjectSettings() };
            p.Save();
            return p;
        }

        private static string Sanitize(string s)
        {
            if (string.IsNullOrWhiteSpace(s)) s = "Project";
            foreach (var c in System.IO.Path.GetInvalidFileNameChars()) s = s.Replace(c, '_');
            return s.Trim();
        }
    }
}
