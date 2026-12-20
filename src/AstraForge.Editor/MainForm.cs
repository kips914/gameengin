using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using OpenTK.GLControl;
using OpenTK.Windowing.Common;
using AstraForge.Engine;
using AstraForge.Engine.Math;
using AstraForge.Engine.Scene;
using AstraForge.Engine.World;
using AstraForge.Engine.AAV;
using GlRenderer = AstraForge.Renderer.Renderer;

namespace AstraForge.Editor
{
    /// <summary>
    /// Unity-like level/game editor. Launched from the Hub for a specific project.
    /// Layout: menu + toolbar on top, Hierarchy | Scene+Inspector in the middle,
    /// Project browser + Console at the bottom, status strip. Supports adding/editing
    /// game objects, scene save/load and live engine/AAV control.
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

        // panels / lists
        private ListBox _hierarchy;
        private System.Collections.Generic.List<Entity3D> _hierEntities = new System.Collections.Generic.List<Entity3D>();
        private ListBox _assets;
        private TextBox _console;
        private ToolStripStatusLabel _statusLbl;

        // inspector
        private TextBox _nameTb;
        private NumericUpDown _px, _py, _pz, _rx, _ry, _rz, _scaleN, _weightN;
        private ComboBox _meshCb, _matCb;
        private CheckBox _dynChk;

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

            // Hierarchy
            var hierPanel = new Panel { Dock = DockStyle.Fill, BackColor = Color.FromArgb(36, 38, 48) };
            hierPanel.Controls.Add(new Label { Text = "Hierarchy", Dock = DockStyle.Top, Height = 22, ForeColor = Color.FromArgb(120, 200, 255), BackColor = Color.FromArgb(30, 32, 42), Padding = new Padding(6, 3, 0, 0) });
            _hierarchy = new ListBox { Dock = DockStyle.Fill, BackColor = Color.FromArgb(40, 42, 52), ForeColor = Color.White, BorderStyle = BorderStyle.None };
            _hierarchy.SelectedIndexChanged += (s, e) => OnHierarchySelect();
            hierPanel.Controls.Add(_hierarchy);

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
                RefreshHierarchy();
                RefreshAssets();
                Log("Editor ready." + (_project != null ? " Project: " + _project.Name : ""));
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
            string[] names = { "Cube", "Sphere", "Cylinder", "Torus", "Capsule", "Cone", "Plane" };
            for (int i = 0; i < names.Length; i++)
            {
                int mt = i;
                go.DropDownItems.Add(names[i], null, (s, e) => AddGameObject(mt, names[i]));
            }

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
            aav.DropDownItems.Add("Build AAV Benchmark Scene", null, (s, e) => { _engine.BuildAavBenchmarkScene(); RefreshHierarchy(); Log("AAV benchmark scene built."); });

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
            bench.Click += (s, e) => { _engine.BuildAavBenchmarkScene(); RefreshHierarchy(); Log("AAV benchmark scene built."); };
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
        // Inspector
        // ------------------------------------------------------------------
        private void BuildInspector(Panel parent)
        {
            var fl = new FlowLayoutPanel
            {
                Dock = DockStyle.Fill,
                FlowDirection = FlowDirection.TopDown,
                WrapContents = false,
                AutoScroll = true,
                Padding = new Padding(8),
                BackColor = Color.FromArgb(36, 38, 48)
            };
            parent.Controls.Add(fl);

            fl.Controls.Add(SectionLabel("GameObject"));
            _nameTb = new TextBox { Width = 230 };
            _nameTb.Leave += (s, e) => { if (_engine.selected != null) _engine.selected.name = _nameTb.Text; };
            fl.Controls.Add(Labeled("Name", _nameTb));

            _meshCb = new ComboBox { Width = 230, DropDownStyle = ComboBoxStyle.DropDownList };
            _meshCb.Items.AddRange(SHAPES);
            _meshCb.SelectedIndexChanged += (s, e) => { if (!_suppress && _engine.selected != null) _engine.SetSelectedShape(_meshCb.SelectedIndex); };
            fl.Controls.Add(Labeled("Mesh", _meshCb));

            _matCb = new ComboBox { Width = 230, DropDownStyle = ComboBoxStyle.DropDownList };
            for (int i = 0; i < Materials.Presets.Count; i++) _matCb.Items.Add(Materials.Presets[i].name);
            _matCb.SelectedIndexChanged += (s, e) => { if (!_suppress && _engine.selected != null) _engine.SetSelectedMaterial(_matCb.SelectedIndex); };
            fl.Controls.Add(Labeled("Material", _matCb));

            fl.Controls.Add(SectionLabel("Transform"));
            _px = Nud(-50, 50, 0.05f); _py = Nud(-50, 50, 0.05f); _pz = Nud(-50, 50, 0.05f);
            fl.Controls.Add(Labeled("Position X / Y / Z", Row(_px, _py, _pz)));
            _rx = Nud(0, 360, 1); _ry = Nud(0, 360, 1); _rz = Nud(0, 360, 1);
            fl.Controls.Add(Labeled("Rotation° X / Y / Z", Row(_rx, _ry, _rz)));
            _scaleN = Nud(0.05f, 10, 0.05f);
            fl.Controls.Add(Labeled("Scale (uniform)", _scaleN));

            fl.Controls.Add(SectionLabel("Physics"));
            _dynChk = new CheckBox { Text = "Dynamic (gravity)", Width = 230, ForeColor = Color.White };
            _dynChk.CheckedChanged += (s, e) => { if (!_suppress && _engine.selected != null) _engine.SetEntityDynamic(_engine.selected, _dynChk.Checked); };
            fl.Controls.Add(Labeled("", _dynChk));
            _weightN = Nud(0.1f, 35, 0.1f);
            fl.Controls.Add(Labeled("Weight (kg)", _weightN));

            fl.Controls.Add(SectionLabel("Actions"));
            var dup = new Button { Text = "Duplicate", Width = 110, Height = 28, BackColor = Color.FromArgb(50, 120, 200), ForeColor = Color.White, FlatStyle = FlatStyle.Flat };
            var del = new Button { Text = "Delete", Width = 110, Height = 28, BackColor = Color.FromArgb(150, 70, 70), ForeColor = Color.White, FlatStyle = FlatStyle.Flat };
            dup.Click += (s, e) => { if (_engine.selected != null) { _engine.DuplicateEntity(_engine.selected.id); RefreshHierarchy(); Log("Duplicated."); } };
            del.Click += (s, e) => { if (_engine.selected != null && !_engine.selected.locked) { _engine.RemoveEntity(_engine.selected.id); RefreshHierarchy(); Log("Deleted."); } };
            fl.Controls.Add(Row(dup, del));
        }

        private Label SectionLabel(string t) => new Label { Text = t, Width = 240, ForeColor = Color.FromArgb(120, 200, 255), Font = new Font("Segoe UI", 9, FontStyle.Bold), Margin = new Padding(0, 8, 0, 2) };
        private NumericUpDown Nud(float min, float max, float step) => new NumericUpDown { Minimum = (decimal)min, Maximum = (decimal)max, Increment = (decimal)step, Width = 70, DecimalPlaces = 3 };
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

        // ------------------------------------------------------------------
        // Hierarchy / selection
        // ------------------------------------------------------------------
        private void RefreshHierarchy()
        {
            _hierarchy.Items.Clear();
            _hierEntities.Clear();
            foreach (var e in _engine.entities)
            {
                _hierEntities.Add(e);
                _hierarchy.Items.Add("#" + e.id + "  " + e.name + (e.locked ? "  (locked)" : ""));
            }
            if (_engine.selected != null)
            {
                int idx = _hierEntities.FindIndex(x => x.id == _engine.selected.id);
                if (idx >= 0) _hierarchy.SelectedIndex = idx;
            }
        }

        private void OnHierarchySelect()
        {
            if (_hierarchy.SelectedIndex < 0 || _hierarchy.SelectedIndex >= _hierEntities.Count) return;
            var e = _hierEntities[_hierarchy.SelectedIndex];
            _engine.SelectEntity(e.id);
            RefreshInspector();
        }

        private void RefreshInspector()
        {
            _suppress = true;
            var s = _engine.selected;
            if (s == null) { _nameTb.Text = ""; _suppress = false; return; }
            _nameTb.Text = s.name;
            if (s.meshType >= 0 && s.meshType < _meshCb.Items.Count) _meshCb.SelectedIndex = s.meshType;
            _matCb.SelectedIndex = IndexOfMaterial(s.material);
            _px.Value = (decimal)Clamp(s.position.x, -50, 50);
            _py.Value = (decimal)Clamp(s.position.y, -50, 50);
            _pz.Value = (decimal)Clamp(s.position.z, -50, 50);
            var er = QuatToEuler(s.rotation);
            _rx.Value = (decimal)Clamp(er[0] * 180f / MathF.PI, 0, 360);
            _ry.Value = (decimal)Clamp(er[1] * 180f / MathF.PI, 0, 360);
            _rz.Value = (decimal)Clamp(er[2] * 180f / MathF.PI, 0, 360);
            _scaleN.Value = (decimal)Clamp(s.scale.x, 0.05f, 10);
            _dynChk.Checked = s.rigidBody != null && !s.rigidBody.isKinematic;
            _weightN.Value = (decimal)Clamp(s.rigidBody != null ? s.rigidBody.mass : 2.5f, 0.1f, 35);
            _suppress = false;
        }

        private int IndexOfMaterial(Material m)
        {
            if (m == null) return 0;
            for (int i = 0; i < Materials.Presets.Count; i++)
                if (Materials.Presets[i].name == m.name) return i;
            return 0;
        }

        private void ApplyTransform()
        {
            if (_suppress || _engine.selected == null) return;
            float[] p = { (float)_px.Value, (float)_py.Value, (float)_pz.Value };
            float[] r = { Deg2Rad((float)_rx.Value), Deg2Rad((float)_ry.Value), Deg2Rad((float)_rz.Value) };
            _engine.SetSelectedTransform(position: p, rotationEuler: r);
            _engine.SetSelectedScale((float)_scaleN.Value);
        }

        // ------------------------------------------------------------------
        // GameObject / scene ops
        // ------------------------------------------------------------------
        private void AddGameObject(int meshType, string name)
        {
            double a = _engine.elapsedSec * 0.7 + 1.0;
            float x = (float)System.Math.Cos(a) * 0.9f, z = (float)System.Math.Sin(a) * 0.9f;
            var e = _engine.AddEntity(new AddEntitySpec
            {
                meshType = meshType,
                name = name,
                position = new[] { x, 0.4f, z },
                scale = 0.9f,
                dynamic = false
            });
            RefreshHierarchy();
            int idx = _hierEntities.FindIndex(y => y.id == e.id);
            if (idx >= 0) _hierarchy.SelectedIndex = idx;
            Log("Added " + name + " #" + e.id);
        }

        private void NewScene()
        {
            _engine.ClearUserObjects();
            RefreshHierarchy();
            Log("New scene (user objects cleared).");
        }

        private void SaveScene()
        {
            if (_project != null)
            {
                var f = System.IO.Path.Combine(_project.AssetsDir(), _project.Settings.StartScene);
                File.WriteAllText(f, _engine.SerializeSceneToJson());
                RefreshAssets();
                Log("Saved scene -> " + f);
            }
            else
            {
                using var dlg = new SaveFileDialog { Filter = "AstraForge Scene|*.json", DefaultExt = "json", FileName = "scene.json" };
                if (dlg.ShowDialog() == DialogResult.OK) { File.WriteAllText(dlg.FileName, _engine.SerializeSceneToJson()); Log("Saved " + dlg.FileName); }
            }
        }

        private void LoadScene()
        {
            if (_project != null)
            {
                using var dlg = new OpenFileDialog { InitialDirectory = _project.AssetsDir(), Filter = "AstraForge Scene|*.json" };
                if (dlg.ShowDialog() == DialogResult.OK && File.Exists(dlg.FileName))
                {
                    _engine.LoadSceneFromJson(File.ReadAllText(dlg.FileName));
                    RefreshHierarchy(); Log("Loaded " + dlg.FileName);
                }
            }
            else
            {
                using var dlg = new OpenFileDialog { Filter = "AstraForge Scene|*.json" };
                if (dlg.ShowDialog() == DialogResult.OK && File.Exists(dlg.FileName))
                {
                    _engine.LoadSceneFromJson(File.ReadAllText(dlg.FileName));
                    RefreshHierarchy(); Log("Loaded " + dlg.FileName);
                }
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
                _engine.LoadSceneFromJson(File.ReadAllText(f));
                RefreshHierarchy(); Log("Loaded asset scene: " + name);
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
                _statusLbl.Text = $"FPS {_engine.profiler.fps:0} | objects {_engine.entities.Count} | draws {_engine.profiler.drawCalls} | tris {_engine.profiler.triangles}";
            }
        }

        // ------------------------------------------------------------------
        // Input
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
                    int id = _engine.PickEntity(e.X, e.Y, _gl.ClientSize.Width, _gl.ClientSize.Height);
                    if (id >= 0) { _engine.SelectEntity(id); RefreshHierarchy(); RefreshInspector(); }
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
        private static float Deg2Rad(float d) => d * MathF.PI / 180f;
        private static float Clamp(float v, float a, float b) => v < a ? a : (v > b ? b : v);
        private static float[] QuatToEuler(Quat q)
        {
            double sinr = 2.0 * (q.w * q.x + q.y * q.z);
            double cosr = 1.0 - 2.0 * (q.x * q.x + q.y * q.y);
            float rx = (float)System.Math.Atan2(sinr, cosr);
            double sinp = 2.0 * (q.w * q.y - q.z * q.x);
            float ry = System.Math.Abs(sinp) >= 1 ? (float)System.Math.CopySign(Math.PI / 2, sinp) : (float)System.Math.Asin(sinp);
            double siny = 2.0 * (q.w * q.z + q.x * q.y);
            double cosy = 1.0 - 2.0 * (q.y * q.y + q.z * q.z);
            float rz = (float)System.Math.Atan2(siny, cosy);
            return new[] { rx, ry, rz };
        }
    }
}
