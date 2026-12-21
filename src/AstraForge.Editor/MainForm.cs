using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using OpenTK.GLControl;
using OpenTK.Windowing.Common;
using AstraForge.Engine;
using AstraForge.Engine.Math;
using AstraForge.Engine.Scene;
using AstraForge.Engine.World;
using AstraForge.Engine.AAV;
using AstraForge.Engine.Assets;
using AstraForge.Engine.ObjectModel;
using GlRenderer = AstraForge.Renderer.Renderer;

namespace AstraForge.Editor
{
    /// <summary>
    /// Unity-like level/game editor. Launched from the Hub for a specific project.
    /// Layout: menu + toolbar on top, Hierarchy | Scene+Inspector in the middle,
    /// Project browser + Console at the bottom, status strip.
    ///
    /// The editor drives the new GameObject/Component data model (Slice 1-6): the
    /// Hierarchy is a tree of GameObjects, the Inspector is reflective (it enumerates
    /// each component's fields and generates controls), and Scene-view selection is a
    /// raycast against the GameObjects. The renderer already knows how to draw the
    /// GameObject scene; the legacy Entity3D path remains for the AAV benchmark demo.
    /// </summary>
    public class MainForm : Form
    {
        private readonly EditorProject _project;
        private AstraForgeEngine _engine;
        private GlRenderer _renderer;
        private GLControl _gl;
        private Timer _timer;
        private Stopwatch _sw = new Stopwatch();
        private long _lastNs = 0;
        private int _statusTick = 0;
        private bool _playing = false;
        private bool _suppress = false;
        private bool _gameView = false;
        private bool _prevViewBeforePlay = false;
        private Button _sceneTab, _gameTab;

        private static readonly string[] SHAPES = { "Cube", "Sphere", "Cylinder", "Torus", "Capsule", "Cone", "Plane" };
        private static readonly float DEG = (float)Math.PI / 180f;

        // panels / lists
        private TreeView _hierTree;
        private ListBox _assets;
        private TextBox _console;
        private ToolStripStatusLabel _statusLbl;
        private FlowLayoutPanel _inspHost;

        public MainForm(EditorProject project)
        {
            _project = project;
            Text = "AstraForge Editor — " + (project?.Name ?? "Untitled");
            Width = 1366; Height = 800;
            BackColor = Color.FromArgb(28, 30, 38);
            ForeColor = Color.White;
            Font = new Font("Segoe UI", 9.5f);

            _engine = new AstraForgeEngine();
            if (project != null) ApplyProjectSettings();

            BuildMenu();
            BuildToolStrip();

            // ---- layout: hierarchy | scene+inspector / project+console ----
            var hSplit = new SplitContainer { Dock = DockStyle.Fill, Orientation = Orientation.Horizontal, SplitterDistance = 560 };
            var topV = new SplitContainer { Dock = DockStyle.Fill, Orientation = Orientation.Vertical, SplitterDistance = 250 };
            var rightV = new SplitContainer { Dock = DockStyle.Fill, Orientation = Orientation.Vertical, SplitterDistance = 820 };
            var botV = new SplitContainer { Dock = DockStyle.Fill, Orientation = Orientation.Vertical, SplitterDistance = 720 };

            // Hierarchy (tree of GameObjects)
            var hierPanel = new Panel { Dock = DockStyle.Fill, BackColor = Color.FromArgb(36, 38, 48) };
            hierPanel.Controls.Add(new Label { Text = "Hierarchy", Dock = DockStyle.Top, Height = 22, ForeColor = Color.FromArgb(120, 200, 255), BackColor = Color.FromArgb(30, 32, 42), Padding = new Padding(6, 3, 0, 0) });
            _hierTree = new TreeView { Dock = DockStyle.Fill, BackColor = Color.FromArgb(40, 42, 52), ForeColor = Color.White, BorderStyle = BorderStyle.None, HideSelection = false };
            _hierTree.AfterSelect += (s, e) => OnHierarchySelect();
            hierPanel.Controls.Add(_hierTree);

            // Scene / Game viewport
            var scenePanel = new Panel { Dock = DockStyle.Fill, BackColor = Color.Black };
            var sceneHeader = new FlowLayoutPanel { Dock = DockStyle.Top, Height = 30, BackColor = Color.FromArgb(30, 32, 42), FlowDirection = FlowDirection.LeftToRight, Padding = new Padding(4, 2, 0, 2) };
            _sceneTab = new Button { Text = "Scene", Width = 84, Height = 24, FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(50, 120, 200), ForeColor = Color.White };
            _gameTab = new Button { Text = "Game", Width = 84, Height = 24, FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(30, 32, 42), ForeColor = Color.White };
            var setGameCam = new Button { Text = "Set Game Cam", Width = 120, Height = 24, FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(40, 44, 56), ForeColor = Color.LightGray };
            _sceneTab.Click += (s, e) => SetView(false);
            _gameTab.Click += (s, e) => SetView(true);
            setGameCam.Click += (s, e) => SetGameCameraFromView();
            sceneHeader.Controls.Add(_sceneTab);
            sceneHeader.Controls.Add(_gameTab);
            sceneHeader.Controls.Add(setGameCam);
            scenePanel.Controls.Add(sceneHeader);
            var settings = new GLControlSettings
            {
                API = ContextAPI.OpenGL,
                APIVersion = new System.Version(3, 3, 0, 0),
                Profile = ContextProfile.Core,
                NumberOfSamples = 0,
                IsEventDriven = false
            };
            _gl = new GLControl(settings) { Dock = DockStyle.Fill };
            _gl.Paint += Gl_Paint;
            _gl.MouseDown += Gl_MouseDown;
            _gl.MouseMove += Gl_MouseMove;
            _gl.MouseUp += Gl_MouseUp;
            _gl.MouseWheel += Gl_MouseWheel;
            scenePanel.Controls.Add(_gl);

            // Inspector
            var inspPanel = new Panel { Dock = DockStyle.Fill, BackColor = Color.FromArgb(36, 38, 48), AutoScroll = true };
            inspPanel.Controls.Add(new Label { Text = "Inspector", Dock = DockStyle.Top, Height = 22, ForeColor = Color.FromArgb(120, 200, 255), BackColor = Color.FromArgb(30, 32, 42), Padding = new Padding(6, 3, 0, 0) });
            BuildInspector(inspPanel);

            // Project browser
            var projPanel = new Panel { Dock = DockStyle.Fill, BackColor = Color.FromArgb(36, 38, 48) };
            projPanel.Controls.Add(new Label { Text = "Project" + (project != null ? "  (" + project.Name + ")" : ""), Dock = DockStyle.Top, Height = 22, ForeColor = Color.FromArgb(120, 200, 255), BackColor = Color.FromArgb(30, 32, 42), Padding = new Padding(6, 3, 0, 0) });
            _assets = new ListBox { Dock = DockStyle.Fill, BackColor = Color.FromArgb(40, 42, 52), ForeColor = Color.White, BorderStyle = BorderStyle.None };
            _assets.DoubleClick += (s, e) => OnAssetOpen();
            projPanel.Controls.Add(_assets);

            // Console
            var conPanel = new Panel { Dock = DockStyle.Fill, BackColor = Color.FromArgb(30, 32, 42) };
            conPanel.Controls.Add(new Label { Text = "Console", Dock = DockStyle.Top, Height = 22, ForeColor = Color.FromArgb(120, 200, 255), BackColor = Color.FromArgb(30, 32, 42), Padding = new Padding(6, 3, 0, 0) });
            _console = new TextBox { Dock = DockStyle.Fill, Multiline = true, ReadOnly = true, BackColor = Color.FromArgb(20, 22, 28), ForeColor = Color.LightGray, ScrollBars = ScrollBars.Vertical, Font = new Font("Consolas", 9) };
            conPanel.Controls.Add(_console);

            rightV.Panel1.Controls.Add(scenePanel);
            rightV.Panel2.Controls.Add(inspPanel);
            topV.Panel1.Controls.Add(hierPanel);
            topV.Panel2.Controls.Add(rightV);

            botV.Panel1.Controls.Add(projPanel);
            botV.Panel2.Controls.Add(conPanel);

            hSplit.Panel1.Controls.Add(topV);
            hSplit.Panel2.Controls.Add(botV);

            BuildStatus();
            Controls.Add(hSplit);
            Controls.Add(_statusStrip);

            Load += (s, e) =>
            {
                _gl.MakeCurrent();
                _renderer = new GlRenderer();
                _sw.Start();
                _lastNs = _sw.ElapsedTicks;
                _timer = new Timer { Interval = 16 };
                _timer.Tick += (ts, te) => _gl.Invalidate();
                _timer.Start();
                RefreshHierarchyTree();
                RefreshAssets();
                RefreshInspector();
                Log("Editor ready. Scene model: GameObject/Component.");
            };
        }

        // ------------------------------------------------------------------
        // Project settings application
        // ------------------------------------------------------------------
        private void ApplyProjectSettings()
        {
            var s = _project.Settings;
            _engine.ApplyGraphicsPreset(s.Quality);
            if (s.AavEnabled) _engine.aav.Enable(); else _engine.aav.Disable();
            _engine.aav.SetQuality(s.AavQuality);
            _engine.aav.SetRenderScale(s.AavScale);
            _engine.aav.SetSharpness(s.AavSharpness);
        }

        // ------------------------------------------------------------------
        // Scene / Game view switching (separate cameras, like Unity)
        // ------------------------------------------------------------------
        private void SetView(bool game)
        {
            _gameView = game;
            if (game) _engine.UseGameCamera(); else _engine.UseEditorCamera();
            _sceneTab.BackColor = game ? Color.FromArgb(30, 32, 42) : Color.FromArgb(50, 120, 200);
            _gameTab.BackColor = game ? Color.FromArgb(50, 120, 200) : Color.FromArgb(30, 32, 42);
            Log(game ? "View: Game (gameplay camera)" : "View: Scene (editor camera)");
        }

        private void SetGameCameraFromView()
        {
            _engine.CopyEditorToGame();
            Log("Game camera set from current view.");
        }

        // ------------------------------------------------------------------
        // Menu / toolbar
        // ------------------------------------------------------------------
        private MenuStrip _menu;
        private ToolStrip _tool;
        private StatusStrip _statusStrip;

        private void BuildMenu()
        {
            _menu = new MenuStrip { Dock = DockStyle.Top, BackColor = Color.FromArgb(30, 32, 42), ForeColor = Color.White };
            var file = new ToolStripMenuItem("File");
            file.DropDownItems.Add("New Scene", null, (s, e) => NewScene());
            file.DropDownItems.Add("Save Scene", null, (s, e) => SaveScene());
            file.DropDownItems.Add("Load Scene", null, (s, e) => LoadScene());
            file.DropDownItems.Add("Project Settings", null, (s, e) => EditProjectSettings());
            file.DropDownItems.Add("-");
            file.DropDownItems.Add("Exit", null, (s, e) => Close());

            var go = new ToolStripMenuItem("GameObject");
            for (int i = 0; i < SHAPES.Length; i++)
            {
                int mt = i;
                go.DropDownItems.Add(SHAPES[i], null, (s, e) => AddGameObject(mt, SHAPES[i]));
            }
            go.DropDownItems.Add("-");
            go.DropDownItems.Add("Empty", null, (s, e) => AddGameObject(-1, "GameObject"));

            var aav = new ToolStripMenuItem("AAV");
            aav.DropDownItems.Add("Enable", null, (s, e) => _engine.aav.Enable());
            aav.DropDownItems.Add("Disable", null, (s, e) => _engine.aav.Disable());
            var q = new ToolStripMenuItem("Quality");
            foreach (var x in new[] { "performance", "balanced", "quality", "ultra" })
                q.DropDownItems.Add(x, null, (s, e) => _engine.aav.SetQuality(x));
            aav.DropDownItems.Add(q);
            var cmp = new ToolStripMenuItem("Compare Mode");
            foreach (var x in new[] { "none", "native", "hyperoptcas", "spatial", "temporal", "neural" })
                cmp.DropDownItems.Add(x, null, (s, e) => _engine.aav.compareMode = (AavCompareMode)Enum.Parse(typeof(AavCompareMode), x, true));
            aav.DropDownItems.Add(cmp);
            aav.DropDownItems.Add("Build AAV Benchmark Scene", null, (s, e) =>
            {
                // AAV benchmark uses the legacy Entity3D path: clear the GameObject scene
                // so the renderer falls back to it.
                _engine.scene = new AstraForge.Engine.ObjectModel.Scene();
                _engine.BuildAavBenchmarkScene();
                RefreshHierarchyTree();
                Log("AAV benchmark scene built (legacy Entity3D path).");
            });

            var help = new ToolStripMenuItem("Help");
            help.DropDownItems.Add("About", null, (s, e) => MessageBox.Show("AstraForge Editor — Unity-like game editor.\nAstraForge Adaptive Vision (AAV) enabled.", "About"));

            _menu.Items.Add(file); _menu.Items.Add(go); _menu.Items.Add(aav); _menu.Items.Add(help);
            Controls.Add(_menu);
        }

        private void BuildToolStrip()
        {
            _tool = new ToolStrip { Dock = DockStyle.Top, BackColor = Color.FromArgb(30, 32, 42), ForeColor = Color.White };
            var play = new ToolStripButton("▶ Play") { BackColor = Color.FromArgb(60, 140, 70) };
            var stop = new ToolStripButton("■ Stop") { BackColor = Color.FromArgb(150, 70, 70) };
            var save = new ToolStripButton("Save Scene");
            var load = new ToolStripButton("Load Scene");
            var neu = new ToolStripButton("New Scene");
            var bench = new ToolStripButton("AAV Bench");
            play.Click += (s, e) => { _prevViewBeforePlay = _gameView; SetView(true); _playing = true; Log("Play mode ON."); };
            stop.Click += (s, e) => { _playing = false; SetView(_prevViewBeforePlay); Log("Play mode OFF."); };
            save.Click += (s, e) => SaveScene();
            load.Click += (s, e) => LoadScene();
            neu.Click += (s, e) => NewScene();
            bench.Click += (s, e) =>
            {
                _engine.scene = new AstraForge.Engine.ObjectModel.Scene();
                _engine.BuildAavBenchmarkScene();
                RefreshHierarchyTree();
                Log("AAV benchmark scene built (legacy Entity3D path).");
            };
            _tool.Items.AddRange(new ToolStripItem[] { play, stop, save, load, neu, bench });
            Controls.Add(_tool);
        }

        private void BuildStatus()
        {
            _statusStrip = new StatusStrip { Dock = DockStyle.Bottom, BackColor = Color.FromArgb(30, 32, 42) };
            _statusLbl = new ToolStripStatusLabel("FPS: —") { ForeColor = Color.LightGray };
            _statusStrip.Items.Add(_statusLbl);
        }

        // ------------------------------------------------------------------
        // Inspector (reflective)
        // ------------------------------------------------------------------
        private void BuildInspector(Panel parent)
        {
            _inspHost = new FlowLayoutPanel
            {
                Dock = DockStyle.Fill,
                FlowDirection = FlowDirection.TopDown,
                WrapContents = false,
                AutoScroll = true,
                Padding = new Padding(8),
                BackColor = Color.FromArgb(36, 38, 48)
            };
            parent.Controls.Add(_inspHost);
        }

        private Label SectionLabel(string t) => new Label { Text = t, Width = 240, ForeColor = Color.FromArgb(120, 200, 255), Font = new Font("Segoe UI", 9, FontStyle.Bold), Margin = new Padding(0, 8, 0, 2) };
        private NumericUpDown Nud(float min, float max, float step, int decimals = 3) => new NumericUpDown { Minimum = (decimal)min, Maximum = (decimal)max, Increment = (decimal)step, Width = 70, DecimalPlaces = decimals };
        private Control Row(params Control[] cs)
        {
            var fl = new FlowLayoutPanel { Width = 240, Height = 30, WrapContents = false, Margin = new Padding(0) };
            foreach (var c in cs) fl.Controls.Add(c);
            return fl;
        }
        private Control Labeled(string text, Control c)
        {
            var fl = new FlowLayoutPanel { Width = 240, WrapContents = false, Margin = new Padding(0, 0, 0, 4) };
            if (!string.IsNullOrEmpty(text)) fl.Controls.Add(new Label { Text = text, Width = 240, ForeColor = Color.LightGray, Margin = new Padding(0, 0, 0, 2) });
            fl.Controls.Add(c);
            return fl;
        }
        private static string PrettyName(string n)
        {
            var s = new System.Text.StringBuilder();
            for (int i = 0; i < n.Length; i++)
            {
                if (i > 0 && char.IsUpper(n[i]) && !char.IsUpper(n[i - 1])) s.Append(' ');
                s.Append(n[i]);
            }
            return s.ToString();
        }

        private void RefreshInspector()
        {
            _suppress = true;
            _inspHost.Controls.Clear();
            var go = _engine.selectedGO;
            if (go == null)
            {
                _inspHost.Controls.Add(new Label { Text = "(no selection)", ForeColor = Color.Gray, Width = 240 });
                _suppress = false;
                return;
            }

            // GameObject identity
            _inspHost.Controls.Add(SectionLabel("GameObject"));
            var nameTb = new TextBox { Text = go.name, Width = 230 };
            nameTb.Leave += (s, e) => { go.name = nameTb.Text; RefreshHierarchyTree(); };
            _inspHost.Controls.Add(Labeled("Name", nameTb));
            var activeChk = new CheckBox { Checked = go.activeSelf, Text = "Active Self", Width = 230, ForeColor = Color.White };
            activeChk.CheckedChanged += (s, e) => { go.activeSelf = activeChk.Checked; _gl.Invalidate(); };
            _inspHost.Controls.Add(Labeled("", activeChk));
            _inspHost.Controls.Add(Labeled("Id", new Label { Text = go.id, Width = 230, ForeColor = Color.Gray }));

            // Components (reflection-driven)
            _inspHost.Controls.Add(SectionLabel("Components"));
            foreach (var comp in go.GetComponents())
            {
                _inspHost.Controls.Add(SectionLabel(comp.GetType().Name));
                var enabledChk = new CheckBox { Checked = comp.enabled, Text = "Enabled", Width = 230, ForeColor = Color.White };
                enabledChk.CheckedChanged += (s, e) => { comp.enabled = enabledChk.Checked; _gl.Invalidate(); };
                _inspHost.Controls.Add(Labeled("", enabledChk));
                foreach (var f in comp.GetType().GetFields(BindingFlags.Public | BindingFlags.Instance))
                {
                    if (f.GetCustomAttribute<System.Text.Json.Serialization.JsonIgnoreAttribute>() != null) continue;
                    if (f.Name == "enabled") continue; // shown explicitly above
                    var ctl = MakeFieldEditor(comp, f);
                    if (ctl == null) continue;
                    _inspHost.Controls.Add(Labeled(PrettyName(f.Name), ctl));
                }
            }

            // Actions
            _inspHost.Controls.Add(SectionLabel("Actions"));
            var dup = new Button { Text = "Duplicate", Width = 110, Height = 28, BackColor = Color.FromArgb(50, 120, 200), ForeColor = Color.White, FlatStyle = FlatStyle.Flat };
            var del = new Button { Text = "Delete", Width = 110, Height = 28, BackColor = Color.FromArgb(150, 70, 70), ForeColor = Color.White, FlatStyle = FlatStyle.Flat };
            dup.Click += (s, e) => DuplicateSelected();
            del.Click += (s, e) => DeleteSelected();
            _inspHost.Controls.Add(Row(dup, del));
            _suppress = false;
        }

        /// <summary>
        /// Reflectively build an editor control for one component field. The control writes
        /// straight back to the field and invalidates the GL view; no per-type hardcoding.
        /// </summary>
        private Control MakeFieldEditor(Component comp, FieldInfo f)
        {
            var t = f.FieldType;
            object val = f.GetValue(comp);
            void MarkDirty()
            {
                comp.GameObject?.transform?.RecomputeWorld();
                _gl.Invalidate();
            }

            if (t == typeof(float) || t == typeof(double))
            {
                var n = Nud(-1000, 1000, 0.05f);
                n.Value = (decimal)Convert.ToSingle(val);
                n.ValueChanged += (s, e) => { f.SetValue(comp, (float)n.Value); MarkDirty(); };
                return n;
            }
            if (t == typeof(int))
            {
                if (f.Name == "meshType")
                {
                    var cb = new ComboBox { Width = 230, DropDownStyle = ComboBoxStyle.DropDownList };
                    cb.Items.AddRange(SHAPES);
                    cb.SelectedIndex = Math.Max(0, (int)val);
                    cb.SelectedIndexChanged += (s, e) => { f.SetValue(comp, cb.SelectedIndex); MarkDirty(); };
                    return cb;
                }
                var n = new NumericUpDown { Minimum = int.MinValue, Maximum = int.MaxValue, Increment = 1, Width = 230, DecimalPlaces = 0 };
                n.Value = (decimal)(int)val;
                n.ValueChanged += (s, e) => { f.SetValue(comp, (int)n.Value); MarkDirty(); };
                return n;
            }
            if (t == typeof(bool))
            {
                var c = new CheckBox { Checked = (bool)val, Text = "", Width = 230, ForeColor = Color.White };
                c.CheckedChanged += (s, e) => { f.SetValue(comp, c.Checked); MarkDirty(); };
                return c;
            }
            if (t.IsEnum)
            {
                var cb = new ComboBox { Width = 230, DropDownStyle = ComboBoxStyle.DropDownList };
                foreach (var en in Enum.GetValues(t)) cb.Items.Add(en.ToString());
                cb.SelectedItem = val.ToString();
                cb.SelectedIndexChanged += (s, e) => { f.SetValue(comp, Enum.Parse(t, (string)cb.SelectedItem)); MarkDirty(); };
                return cb;
            }
            if (t == typeof(string))
            {
                var tb = new TextBox { Text = (string)val ?? "", Width = 230 };
                tb.Leave += (s, e) => { f.SetValue(comp, tb.Text); MarkDirty(); };
                return tb;
            }
            if (t == typeof(Vec3))
            {
                var v = (Vec3)val;
                var nx = Nud(-1000, 1000, 0.05f); nx.Value = (decimal)v.x;
                var ny = Nud(-1000, 1000, 0.05f); ny.Value = (decimal)v.y;
                var nz = Nud(-1000, 1000, 0.05f); nz.Value = (decimal)v.z;
                void apply() { f.SetValue(comp, new Vec3((float)nx.Value, (float)ny.Value, (float)nz.Value)); MarkDirty(); }
                nx.ValueChanged += (s, e) => apply();
                ny.ValueChanged += (s, e) => apply();
                nz.ValueChanged += (s, e) => apply();
                return Row(nx, ny, nz);
            }
            if (t == typeof(Quat))
            {
                var e = QuatToEulerDeg((Quat)val);
                var nx = Nud(-360, 360, 1, 1); nx.Value = (decimal)e[0];
                var ny = Nud(-360, 360, 1, 1); ny.Value = (decimal)e[1];
                var nz = Nud(-360, 360, 1, 1); nz.Value = (decimal)e[2];
                void apply() { f.SetValue(comp, EulerDegToQuat((float)nx.Value, (float)ny.Value, (float)nz.Value)); MarkDirty(); }
                nx.ValueChanged += (s, e) => apply();
                ny.ValueChanged += (s, e) => apply();
                nz.ValueChanged += (s, e) => apply();
                return Row(nx, ny, nz);
            }
            if (t == typeof(Material))
            {
                var cb = new ComboBox { Width = 230, DropDownStyle = ComboBoxStyle.DropDownList };
                for (int i = 0; i < Materials.Presets.Count; i++) cb.Items.Add(Materials.Presets[i].name);
                cb.SelectedIndex = IndexOfMaterial((Material)val);
                cb.SelectedIndexChanged += (s, e) => { f.SetValue(comp, Materials.Presets[cb.SelectedIndex]); MarkDirty(); };
                return cb;
            }
            if (t == typeof(AssetRef))
            {
                var a = (AssetRef)val;
                var tb = new TextBox { Text = a.guid ?? "", Width = 230 };
                tb.Leave += (s, ev) => { f.SetValue(comp, new AssetRef(tb.Text, a.path)); MarkDirty(); };
                return tb;
            }
            return new Label { Text = "(" + t.Name + " — not editable)", Width = 230, ForeColor = Color.Gray };
        }

        // ------------------------------------------------------------------
        // Hierarchy (tree of GameObjects) / selection
        // ------------------------------------------------------------------
        private TreeNode MakeNode(GameObject go)
        {
            var node = new TreeNode(go.name) { Tag = go };
            foreach (var c in go.children) node.Nodes.Add(MakeNode(c));
            return node;
        }

        private void RefreshHierarchyTree()
        {
            _hierTree.BeginUpdate();
            _hierTree.Nodes.Clear();
            foreach (var r in _engine.scene.roots) _hierTree.Nodes.Add(MakeNode(r));
            SelectNodeFor(_engine.selectedGO);
            _hierTree.EndUpdate();
        }

        private void SelectNodeFor(GameObject go)
        {
            if (go == null) { _hierTree.SelectedNode = null; return; }
            foreach (var n in _hierTree.Nodes)
                if (FindNode((TreeNode)n, go)) return;
        }

        private bool FindNode(TreeNode node, GameObject go)
        {
            if (node.Tag == go) { _hierTree.SelectedNode = node; return true; }
            foreach (var c in node.Nodes) if (FindNode((TreeNode)c, go)) return true;
            return false;
        }

        private void OnHierarchySelect()
        {
            if (_hierTree.SelectedNode?.Tag is GameObject go)
            {
                _engine.selectedGO = go;
                RefreshInspector();
            }
        }

        private void SelectGO(GameObject go)
        {
            _engine.selectedGO = go;
            RefreshHierarchyTree();
            RefreshInspector();
        }

        // ------------------------------------------------------------------
        // GameObject / scene ops (new model)
        // ------------------------------------------------------------------
        private void AddGameObject(int meshType, string name)
        {
            var go = new GameObject(name);
            int n = _engine.scene.roots.Count;
            float a = n * 0.7f;
            go.transform.localPosition = new Vec3((float)Math.Cos(a) * 1.5f, 0.8f, (float)Math.Sin(a) * 1.5f);
            if (meshType >= 0)
            {
                go.AddComponent<MeshFilter>().meshType = meshType;
                var mr = go.AddComponent<MeshRenderer>();
                mr.material = Materials.Presets[Math.Min(meshType, Materials.Presets.Count - 1)];
            }
            _engine.scene.AddRoot(go);
            _engine.scene.RebuildIndex();
            SelectGO(go);
            Log("Added " + name);
        }

        private void DeleteSelected()
        {
            var go = _engine.selectedGO;
            if (go == null) return;
            // Detach children to roots so they are not lost, then remove.
            foreach (var c in go.children.ToArray()) c.SetParent(null);
            _engine.scene.Remove(go);
            _engine.selectedGO = null;
            RefreshHierarchyTree();
            RefreshInspector();
            Log("Deleted " + go.name);
        }

        private void DuplicateSelected()
        {
            var go = _engine.selectedGO;
            if (go == null) return;
            var copy = CloneGameObject(go);
            copy.name = go.name + " Copy";
            _engine.scene.AddRoot(copy);
            _engine.scene.RebuildIndex();
            SelectGO(copy);
            Log("Duplicated " + go.name);
        }

        private GameObject CloneGameObject(GameObject src)
        {
            var dst = new GameObject(src.name);
            // copy transform fields
            dst.transform.localPosition = src.transform.localPosition.Clone();
            dst.transform.localRotation = new Quat(src.transform.localRotation.x, src.transform.localRotation.y, src.transform.localRotation.z, src.transform.localRotation.w);
            dst.transform.localScale = src.transform.localScale.Clone();
            dst.activeSelf = src.activeSelf;
            // copy every component (except the implicit Transform) field-by-field
            foreach (var comp in src.GetComponents())
            {
                if (comp is Transform) continue;
                var copy = (Component)Activator.CreateInstance(comp.GetType());
                foreach (var f in comp.GetType().GetFields(BindingFlags.Public | BindingFlags.Instance))
                {
                    if (f.GetCustomAttribute<System.Text.Json.Serialization.JsonIgnoreAttribute>() != null) continue;
                    var v = f.GetValue(comp);
                    if (v is Vec3 vec) v = vec.Clone();
                    else if (v is Quat q) v = new Quat(q.x, q.y, q.z, q.w);
                    f.SetValue(copy, v);
                }
                dst.AttachComponentPublic(copy);
            }
            dst.transform.RecomputeWorld();
            return dst;
        }

        private void NewScene()
        {
            _engine.scene = new AstraForge.Engine.ObjectModel.Scene();
            _engine.selectedGO = null;
            RefreshHierarchyTree();
            RefreshInspector();
            Log("New empty scene.");
        }

        private void SaveScene()
        {
            var json = _engine.SerializeScene();
            if (_project != null)
            {
                var f = System.IO.Path.Combine(_project.AssetsDir(), _project.Settings.StartScene);
                File.WriteAllText(f, json);
                RefreshAssets();
                Log("Saved scene -> " + f);
            }
            else
            {
                using var dlg = new SaveFileDialog { Filter = "AstraForge Scene|*.json", DefaultExt = "json", FileName = "scene.json" };
                if (dlg.ShowDialog() == DialogResult.OK) { File.WriteAllText(dlg.FileName, json); Log("Saved " + dlg.FileName); }
            }
        }

        private void LoadScene()
        {
            using var dlg = new OpenFileDialog { Filter = "AstraForge Scene|*.json", InitialDirectory = _project?.AssetsDir() };
            if (dlg.ShowDialog() == DialogResult.OK && File.Exists(dlg.FileName))
            {
                try
                {
                    _engine.LoadScene(File.ReadAllText(dlg.FileName));
                    _engine.selectedGO = null;
                    RefreshHierarchyTree();
                    RefreshInspector();
                    Log("Loaded " + dlg.FileName);
                }
                catch (Exception ex) { Log("Load failed: " + ex.Message); }
            }
        }

        private void EditProjectSettings()
        {
            if (_project == null) { MessageBox.Show("Открой проект из Hub, чтобы менять его настройки."); return; }
            using var dlg = new ProjectSettingsForm(_project);
            if (dlg.ShowDialog() == DialogResult.OK) { _project.Save(); ApplyProjectSettings(); Log("Project settings applied."); }
        }

        private void RefreshAssets()
        {
            _assets.Items.Clear();
            if (_project == null) { _assets.Items.Add("(нет проекта — сцены сохраняются вручную)"); return; }
            var dir = _project.AssetsDir();
            if (!Directory.Exists(dir)) return;
            foreach (var f in Directory.GetFiles(dir))
                _assets.Items.Add(System.IO.Path.GetFileName(f));
        }

        private void OnAssetOpen()
        {
            if (_project == null || _assets.SelectedIndex < 0) return;
            var name = (string)_assets.SelectedItem;
            if (!name.EndsWith(".json", StringComparison.OrdinalIgnoreCase)) return;
            var f = System.IO.Path.Combine(_project.AssetsDir(), name);
            if (File.Exists(f))
            {
                try
                {
                    _engine.LoadScene(File.ReadAllText(f));
                    _engine.selectedGO = null;
                    RefreshHierarchyTree();
                    RefreshInspector();
                    Log("Loaded asset scene: " + name);
                }
                catch (Exception ex) { Log("Load failed: " + ex.Message); }
            }
        }

        // ------------------------------------------------------------------
        // Console
        // ------------------------------------------------------------------
        private void Log(string m)
        {
            _console.AppendText("> " + m + Environment.NewLine);
        }

        // ------------------------------------------------------------------
        // Rendering
        // ------------------------------------------------------------------
        private void Gl_Paint(object sender, PaintEventArgs e)
        {
            if (_renderer == null) return;
            long now = _sw.ElapsedTicks;
            double dt = (now - _lastNs) / (double)Stopwatch.Frequency;
            _lastNs = now;
            if (dt > 0.1) dt = 0.1;

            _gl.MakeCurrent();
            int w = _gl.ClientSize.Width, h = _gl.ClientSize.Height;
            _engine.SetViewport(w, h);
            if (_playing) _engine.Step((float)dt);
            else _engine.UpdateCameraMatrices(w, h);
            _renderer.Render(_engine, w, h);
            _gl.SwapBuffers();

            if (++_statusTick % 8 == 0)
            {
                int objs = _engine.scene != null ? _engine.scene.roots.Count : 0;
                _statusLbl.Text = $"FPS {_engine.profiler.fps:0} | go-roots {objs} | draws {_engine.profiler.drawCalls} | tris {_engine.profiler.triangles}";
            }
        }

        // ------------------------------------------------------------------
        // Input (orbit + raycast selection)
        // ------------------------------------------------------------------
        private bool _dragging = false;
        private int _lastX = 0, _lastY = 0, _downX = 0, _downY = 0;

        private void Gl_MouseDown(object sender, MouseEventArgs e)
        {
            if (_gameView) return;
            if (e.Button == MouseButtons.Left) { _dragging = true; _lastX = e.X; _lastY = e.Y; _downX = e.X; _downY = e.Y; }
        }
        private void Gl_MouseMove(object sender, MouseEventArgs e)
        {
            if (_gameView) return;
            if (_dragging) { int dx = e.X - _lastX, dy = e.Y - _lastY; _lastX = e.X; _lastY = e.Y; _engine.OnPointerDrag(dx, dy); }
        }
        private void Gl_MouseUp(object sender, MouseEventArgs e)
        {
            if (_gameView) return;
            if (e.Button == MouseButtons.Left && _dragging)
            {
                int dist = System.Math.Abs(e.X - _downX) + System.Math.Abs(e.Y - _downY);
                if (dist < 4)
                {
                    var go = _engine.PickGameObject(e.X, e.Y, _gl.ClientSize.Width, _gl.ClientSize.Height);
                    if (go != null) { _engine.selectedGO = go; RefreshHierarchyTree(); RefreshInspector(); }
                }
            }
            _dragging = false;
        }
        private void Gl_MouseWheel(object sender, MouseEventArgs e)
        {
            if (_gameView) return;
            float factor = 1.0f - (e.Delta / 120.0f) * 0.1f;
            _engine.OnZoom(factor);
        }

        // ------------------------------------------------------------------
        // Math helpers
        // ------------------------------------------------------------------
        // Standard Z-Y-X Tait-Bryan (roll about X, pitch about Y, yaw about Z) <-> quaternion.
        private static Quat EulerDegToQuat(float rx, float ry, float rz)
        {
            double hx = rx * DEG * 0.5, hy = ry * DEG * 0.5, hz = rz * DEG * 0.5;
            double cx = Math.Cos(hx), sx = Math.Sin(hx);
            double cy = Math.Cos(hy), sy = Math.Sin(hy);
            double cz = Math.Cos(hz), sz = Math.Sin(hz);
            return new Quat(
                (float)(sx * cy * cz - cx * sy * sz),
                (float)(cx * sy * cz + sx * cy * sz),
                (float)(cx * cy * sz - sx * sy * cz),
                (float)(cx * cy * cz + sx * sy * sz));
        }
        private static float[] QuatToEulerDeg(Quat q)
        {
            double roll = Math.Atan2(2 * (q.w * q.x + q.y * q.z), 1 - 2 * (q.x * q.x + q.y * q.y));
            double sinp = 2 * (q.w * q.y - q.z * q.x);
            sinp = Math.Max(-1, Math.Min(1, sinp));
            double pitch = Math.Asin(sinp);
            double yaw = Math.Atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));
            return new[] { (float)(roll * 180 / Math.PI), (float)(pitch * 180 / Math.PI), (float)(yaw * 180 / Math.PI) };
        }

        private int IndexOfMaterial(Material m)
        {
            if (m == null) return 0;
            for (int i = 0; i < Materials.Presets.Count; i++)
                if (Materials.Presets[i].name == m.name) return i;
            return 0;
        }
    }
}
