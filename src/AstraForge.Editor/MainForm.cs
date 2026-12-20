using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using OpenTK.GLControl;
using OpenTK.Windowing.Common;
using AstraForge.Engine;
using AstraForge.Engine.Scene;
using AstraForge.Engine.World;
using AstraForge.Engine.AAV;
using GlRenderer = AstraForge.Renderer.Renderer;

namespace AstraForge.Editor
{
    public class MainForm : Form
    {
        private AstraForgeEngine _engine;
        private GlRenderer _renderer;
        private GLControl _gl;
        private Timer _timer;
        private Stopwatch _sw = new Stopwatch();
        private long _lastNs = 0;
        private int _statusTick = 0;

        // UI
        private ComboBox _mapCombo, _shapeCombo, _matCombo, _presetCombo;
        private TrackBar _weightTrack, _sunAzTrack, _sunElTrack;
        private Label _weightLbl, _sunAzLbl, _sunElLbl, _statusLbl, _selLbl;
        private CheckBox _gravityChk, _liteRayChk, _hyperChk, _nanoChk, _microChk, _objModeChk;
        private CheckBox _clothChk;

        // drag
        private bool _dragging = false;
        private int _lastX = 0, _lastY = 0, _downX = 0, _downY = 0;

        public MainForm()
        {
            Text = "AstraForge Level Editor 2.0 (C# / OpenTK)";
            Width = 1280; Height = 800;
            BackColor = Color.FromArgb(28, 30, 38);

            _engine = new AstraForgeEngine();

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

            Controls.Add(BuildSidebar());
            Controls.Add(_gl);

            Load += (s, e) =>
            {
                _gl.MakeCurrent();
                _renderer = new GlRenderer();
                _sw.Start();
                _lastNs = _sw.ElapsedTicks;
                _timer = new Timer { Interval = 16 };
                _timer.Tick += (ts, te) => _gl.Invalidate();
                _timer.Start();
                SyncUI();
            };
        }

        private Control BuildSidebar()
        {
            var panel = new FlowLayoutPanel
            {
                Dock = DockStyle.Right,
                Width = 300,
                BackColor = Color.FromArgb(36, 38, 48),
                AutoScroll = true,
                Padding = new Padding(8),
                WrapContents = false
            };

            panel.Controls.Add(SectionLabel("Карта мира"));
            _mapCombo = new ComboBox { Width = 276, DropDownStyle = ComboBoxStyle.DropDownList };
            for (int i = 0; i < MapNames.Names.Length; i++) _mapCombo.Items.Add(MapNames.Names[i]);
            _mapCombo.SelectedIndex = _engine.worldMap.currentMap;
            _mapCombo.SelectedIndexChanged += (s, e) => _engine.LoadMap(_mapCombo.SelectedIndex);
            panel.Controls.Add(_mapCombo);

            panel.Controls.Add(SectionLabel("Управление"));
            _objModeChk = new CheckBox { Text = "Режим: вращать объект (иначе камеру)", Width = 276, Checked = false };
            _objModeChk.CheckedChanged += (s, e) => _engine.touchMode = _objModeChk.Checked ? "object" : "camera";
            panel.Controls.Add(_objModeChk);

            _gravityChk = new CheckBox { Text = "Гравитация вкл.", Width = 276, Checked = _engine.physics.gravityEnabled };
            _gravityChk.CheckedChanged += (s, e) => _engine.SetGravity(_gravityChk.Checked);
            panel.Controls.Add(_gravityChk);

            panel.Controls.Add(SectionLabel("Герой / Выбранный объект"));
            _shapeCombo = new ComboBox { Width = 276, DropDownStyle = ComboBoxStyle.DropDownList };
            string[] shapes = { "Куб", "Сфера", "Цилиндр", "Тор", "Капсула", "Конус", "Пол" };
            _shapeCombo.Items.AddRange(shapes);
            _shapeCombo.SelectedIndex = 0;
            _shapeCombo.SelectedIndexChanged += (s, e) => ApplyShape();
            panel.Controls.Add(_shapeCombo);

            _matCombo = new ComboBox { Width = 276, DropDownStyle = ComboBoxStyle.DropDownList };
            for (int i = 0; i < Materials.Presets.Count; i++) _matCombo.Items.Add(Materials.Presets[i].name);
            _matCombo.SelectedIndex = 0;
            _matCombo.SelectedIndexChanged += (s, e) => ApplyMaterial();
            panel.Controls.Add(_matCombo);

            _weightLbl = new Label { Text = "Вес: 2.5 кг", Width = 276, ForeColor = Color.White };
            panel.Controls.Add(_weightLbl);
            _weightTrack = new TrackBar { Width = 276, Minimum = 2, Maximum = 350, Value = 25 };
            _weightTrack.ValueChanged += (s, e) =>
            {
                float kg = _weightTrack.Value / 10f;
                _weightLbl.Text = "Вес: " + kg.ToString("0.0") + " кг";
                if (_engine.selected == _engine.hero) _engine.SetHeroWeightKg(kg);
                else _engine.SetSelectedWeightKg(kg);
            };
            panel.Controls.Add(_weightTrack);

            var addBtn = Btn("Добавить объект (+, вес, форма)", () => AddObject());
            var dupBtn = Btn("Дублировать выбранный", () =>
            {
                if (_engine.selected != null) { _engine.DuplicateEntity(_engine.selected.id); SyncUI(); }
            });
            var delBtn = Btn("Удалить выбранный", () =>
            {
                if (_engine.selected != null && !_engine.selected.locked) { _engine.RemoveEntity(_engine.selected.id); SyncUI(); }
            });
            var resetHero = Btn("Герой в центр (В центр)", () => _engine.ResetHeroToCenter());
            panel.Controls.Add(AddRow(addBtn, dupBtn));
            panel.Controls.Add(AddRow(delBtn, resetHero));

            panel.Controls.Add(SectionLabel("Динамика"));
            var spawnBtn = Btn("Спавн тел (x8)", () => _engine.SpawnDynamicBodies(8));
            var clearDyn = Btn("Очистить тела", () => _engine.ClearDynamicBodies());
            panel.Controls.Add(AddRow(spawnBtn, clearDyn));

            _clothChk = new CheckBox { Text = "Ткань (SoftBody)", Width = 276, Checked = _engine.physics.cloth.enabled };
            _clothChk.CheckedChanged += (s, e) => _engine.physics.cloth.enabled = _clothChk.Checked;
            panel.Controls.Add(_clothChk);

            panel.Controls.Add(SectionLabel("Солнце"));
            _sunAzLbl = new Label { Text = "Азимут: 42°", Width = 276, ForeColor = Color.White };
            _sunAzTrack = new TrackBar { Width = 276, Minimum = 0, Maximum = 360, Value = 42 };
            _sunAzTrack.ValueChanged += (s, e) => { _engine.sunAzimuthDeg = _sunAzTrack.Value; _engine.UpdateSun(); _sunAzLbl.Text = "Азимут: " + _sunAzTrack.Value + "°"; };
            _sunElLbl = new Label { Text = "Высота: 52°", Width = 276, ForeColor = Color.White };
            _sunElTrack = new TrackBar { Width = 276, Minimum = 8, Maximum = 85, Value = 52 };
            _sunElTrack.ValueChanged += (s, e) => { _engine.sunElevationDeg = _sunElTrack.Value; _engine.UpdateSun(); _sunElLbl.Text = "Высота: " + _sunElTrack.Value + "°"; };
            panel.Controls.Add(_sunAzLbl); panel.Controls.Add(_sunAzTrack);
            panel.Controls.Add(_sunElLbl); panel.Controls.Add(_sunElTrack);

            panel.Controls.Add(SectionLabel("Технологии"));
            _liteRayChk = new CheckBox { Text = "LiteRay™ (трассировка)", Width = 276, Checked = _engine.liteRay.enabled };
            _liteRayChk.CheckedChanged += (s, e) => _engine.liteRay.enabled = _liteRayChk.Checked;
            _hyperChk = new CheckBox { Text = "HyperOpt™ (оптимизация)", Width = 276, Checked = _engine.hyperOpt.enabled };
            _hyperChk.CheckedChanged += (s, e) => _engine.hyperOpt.SetEnabled(_hyperChk.Checked);
            _nanoChk = new CheckBox { Text = "NanoGI™ (GI)", Width = 276, Checked = _engine.nanoGI.enabled };
            _nanoChk.CheckedChanged += (s, e) => _engine.nanoGI.enabled = _nanoChk.Checked;
            _microChk = new CheckBox { Text = "MicroShadow™ (тени)", Width = 276, Checked = _engine.microShadow.enabled };
            _microChk.CheckedChanged += (s, e) => _engine.microShadow.enabled = _microChk.Checked;
            panel.Controls.Add(_liteRayChk); panel.Controls.Add(_hyperChk);
            panel.Controls.Add(_nanoChk); panel.Controls.Add(_microChk);

            // ---- AAV (Adaptive Vision) ----
            panel.Controls.Add(SectionLabel("AAV (Adaptive Vision)"));
            var aavEn = new CheckBox { Text = "AAV вкл.", Width = 276, Checked = _engine.aav.enabled };
            aavEn.CheckedChanged += (s, e) => { if (aavEn.Checked) _engine.aav.Enable(); else _engine.aav.Disable(); };
            panel.Controls.Add(aavEn);

            var aavQual = new ComboBox { Width = 276, DropDownStyle = ComboBoxStyle.DropDownList };
            aavQual.Items.AddRange(new[] { "performance", "balanced", "quality", "ultra" });
            aavQual.SelectedIndex = 1;
            aavQual.SelectedIndexChanged += (s, e) => _engine.aav.SetQuality((string)aavQual.SelectedItem);
            panel.Controls.Add(aavQual);

            var aavCmp = new ComboBox { Width = 276, DropDownStyle = ComboBoxStyle.DropDownList };
            aavCmp.Items.AddRange(new[] { "none", "native", "hyperoptcas", "spatial", "temporal", "neural" });
            aavCmp.SelectedIndex = 0;
            aavCmp.SelectedIndexChanged += (s, e) =>
            {
                _engine.aav.compareMode = (AavCompareMode)Enum.Parse(typeof(AavCompareMode), (string)aavCmp.SelectedItem, true);
            };
            panel.Controls.Add(aavCmp);

            var aavScale = new TrackBar { Width = 276, Minimum = 50, Maximum = 100, Value = 67 };
            aavScale.ValueChanged += (s, e) => _engine.aav.SetRenderScale(aavScale.Value / 100f);
            panel.Controls.Add(aavScale);

            var aavSharp = new TrackBar { Width = 276, Minimum = 0, Maximum = 100, Value = 35 };
            aavSharp.ValueChanged += (s, e) => _engine.aav.SetSharpness(aavSharp.Value / 100f);
            panel.Controls.Add(aavSharp);

            var aavNeural = new CheckBox { Text = "Нейро-режим (fallback)", Width = 276, Checked = _engine.aav.neuralEnabled };
            aavNeural.CheckedChanged += (s, e) => { _engine.aav.neuralEnabled = aavNeural.Checked; };
            panel.Controls.Add(aavNeural);

            panel.Controls.Add(Btn("Сцена бенчмарка AAV", () => _engine.BuildAavBenchmarkScene()));

            panel.Controls.Add(SectionLabel("Графика (пресет)"));
            _presetCombo = new ComboBox { Width = 276, DropDownStyle = ComboBoxStyle.DropDownList };
            _presetCombo.Items.AddRange(new[] { "low", "medium", "high", "ultra" });
            _presetCombo.SelectedIndex = 3;
            _presetCombo.SelectedIndexChanged += (s, e) => _engine.ApplyGraphicsPreset((string)_presetCombo.SelectedItem);
            panel.Controls.Add(_presetCombo);

            panel.Controls.Add(SectionLabel("Сцена (JSON)"));
            var saveBtn = Btn("Сохранить сцену", SaveScene);
            var loadBtn = Btn("Загрузить сцену", LoadScene);
            panel.Controls.Add(AddRow(saveBtn, loadBtn));

            _selLbl = new Label { Text = "Выбран: —", Width = 276, ForeColor = Color.Cyan };
            _statusLbl = new Label { Text = "FPS: —", Width = 276, ForeColor = Color.LightGray };
            panel.Controls.Add(_selLbl);
            panel.Controls.Add(_statusLbl);

            return panel;
        }

        private Label SectionLabel(string t) => new Label { Text = t, Width = 276, ForeColor = Color.FromArgb(120, 200, 255), Font = new Font("Segoe UI", 9, FontStyle.Bold), Margin = new Padding(0, 8, 0, 2) };

        private Button Btn(string t, Action onClick)
        {
            var b = new Button { Text = t, Width = 132, Height = 30 };
            b.Click += (s, e) => onClick();
            return b;
        }

        private Control AddRow(Control a, Control b)
        {
            var fl = new FlowLayoutPanel { Width = 276, Height = 34, WrapContents = false, Margin = new Padding(0) };
            fl.Controls.Add(a); fl.Controls.Add(b);
            return fl;
        }

        private void ApplyShape()
        {
            int mt = _shapeCombo.SelectedIndex;
            if (_engine.selected == _engine.hero) _engine.SetHeroShape(mt);
            else _engine.SetSelectedShape(mt);
        }

        private void ApplyMaterial()
        {
            int idx = _matCombo.SelectedIndex;
            if (_engine.selected == _engine.hero) _engine.SetHeroMaterial(idx);
            else _engine.SetSelectedMaterial(idx);
        }

        private void AddObject()
        {
            double a = _engine.elapsedSec * 0.7 + 1.0;
            float x = (float)System.Math.Cos(a) * 0.9f, z = (float)System.Math.Sin(a) * 0.9f;
            _engine.AddEntity(new AddEntitySpec
            {
                meshType = _shapeCombo.SelectedIndex,
                materialIndex = _matCombo.SelectedIndex,
                position = new[] { x, 0.4f, z },
                scale = 0.9f,
                weightKg = _weightTrack.Value / 10f,
                dynamic = _gravityChk.Checked
            });
            SyncUI();
        }

        private void SaveScene()
        {
            using var dlg = new SaveFileDialog { Filter = "AstraForge Scene|*.json", DefaultExt = "json", FileName = "astraforge_scene.json" };
            if (dlg.ShowDialog() == DialogResult.OK)
                File.WriteAllText(dlg.FileName, _engine.SerializeSceneToJson());
        }

        private void LoadScene()
        {
            using var dlg = new OpenFileDialog { Filter = "AstraForge Scene|*.json" };
            if (dlg.ShowDialog() == DialogResult.OK && File.Exists(dlg.FileName))
            {
                _engine.LoadSceneFromJson(File.ReadAllText(dlg.FileName));
                SyncUI();
            }
        }

        private void SyncUI()
        {
            var sel = _engine.selected;
            if (sel == null) { _selLbl.Text = "Выбран: —"; return; }
            _selLbl.Text = "Выбран: #" + sel.id + " " + sel.name;
            if (sel.meshType >= 0 && sel.meshType < _shapeCombo.Items.Count)
                _shapeCombo.SelectedIndex = sel.meshType;
            if (sel.rigidBody != null)
            {
                int v = (int)System.Math.Round(sel.rigidBody.mass * 10f);
                _weightTrack.Value = System.Math.Max(_weightTrack.Minimum, System.Math.Min(_weightTrack.Maximum, v));
            }
            _gravityChk.Checked = _engine.physics.gravityEnabled;
        }

        // ---------- rendering ----------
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
            _engine.Step((float)dt);
            _renderer.Render(_engine, w, h);
            _gl.SwapBuffers();

            if (++_statusTick % 8 == 0)
            {
                int ents = _engine.entities.Count;
                _statusLbl.Text = $"FPS {_engine.profiler.fps:0} | объектов {ents} | вызовов {_engine.profiler.drawCalls} | треуг. {_engine.profiler.triangles}";
            }
        }

        // ---------- input ----------
        private void Gl_MouseDown(object sender, MouseEventArgs e)
        {
            if (e.Button == MouseButtons.Left)
            {
                _dragging = true; _lastX = e.X; _lastY = e.Y; _downX = e.X; _downY = e.Y;
            }
        }

        private void Gl_MouseMove(object sender, MouseEventArgs e)
        {
            if (_dragging)
            {
                int dx = e.X - _lastX, dy = e.Y - _lastY;
                _lastX = e.X; _lastY = e.Y;
                _engine.OnPointerDrag(dx, dy);
            }
        }

        private void Gl_MouseUp(object sender, MouseEventArgs e)
        {
            if (e.Button == MouseButtons.Left && _dragging)
            {
                int dist = System.Math.Abs(e.X - _downX) + System.Math.Abs(e.Y - _downY);
                if (dist < 4)
                {
                    int id = _engine.PickEntity(e.X, e.Y, _gl.ClientSize.Width, _gl.ClientSize.Height);
                    if (id >= 0) { _engine.SelectEntity(id); SyncUI(); }
                }
            }
            _dragging = false;
        }

        private void Gl_MouseWheel(object sender, MouseEventArgs e)
        {
            float factor = 1.0f - (e.Delta / 120.0f) * 0.1f;
            _engine.OnZoom(factor);
        }
    }
}
