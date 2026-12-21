using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Windows.Forms;

namespace AstraForge.Editor
{
    /// <summary>
    /// Unity-Hub-like launcher. Shown at startup: lists projects, lets you create / open /
    /// configure / delete them, then opens the editor main window for the chosen project.
    /// </summary>
    public class ProjectHubForm : Form
    {
        private List<EditorProject> _projects = new List<EditorProject>();
        private ListBox _list;
        private Label _countLbl, _detailLbl;
        private Button _openBtn, _newBtn, _settingsBtn, _deleteBtn;

        public ProjectHubForm()
        {
            Text = "AstraForge Hub";
            Width = 820; Height = 580;
            BackColor = Color.FromArgb(28, 30, 38);
            ForeColor = Color.White;
            MinimumSize = new Size(640, 420);
            Font = new Font("Segoe UI", 10);

            var title = new Label
            {
                Text = "AstraForge",
                Font = new Font("Segoe UI", 26, FontStyle.Bold),
                ForeColor = Color.FromArgb(120, 200, 255),
                Location = new Point(24, 14), AutoSize = true
            };
            var sub = new Label
            {
                Text = "Менеджер проектов — создавай, открывай и настраивай игровые проекты",
                Location = new Point(26, 56), AutoSize = true, ForeColor = Color.LightGray
            };
            Controls.Add(title); Controls.Add(sub);

            _countLbl = new Label { Location = new Point(26, 96), AutoSize = true, ForeColor = Color.FromArgb(150, 220, 255) };
            Controls.Add(_countLbl);

            _list = new ListBox
            {
                Location = new Point(24, 130), Width = 760, Height = 300,
                BackColor = Color.FromArgb(36, 38, 48), ForeColor = Color.White,
                BorderStyle = BorderStyle.FixedSingle, Font = new Font("Segoe UI", 11)
            };
            _list.SelectedIndexChanged += (s, e) => UpdateDetail();
            Controls.Add(_list);

            _detailLbl = new Label { Location = new Point(24, 442), Width = 760, Height = 40, ForeColor = Color.LightGray };
            Controls.Add(_detailLbl);

            _openBtn = MakeBtn("Открыть"); _openBtn.Location = new Point(24, 492);
            _newBtn = MakeBtn("Создать проект"); _newBtn.Location = new Point(204, 492);
            _settingsBtn = MakeBtn("Настройки"); _settingsBtn.Location = new Point(384, 492);
            _deleteBtn = MakeBtn("Удалить"); _deleteBtn.Location = new Point(564, 492);
            _openBtn.Click += (s, e) => OpenSelected();
            _newBtn.Click += (s, e) => CreateProject();
            _settingsBtn.Click += (s, e) => EditSettings();
            _deleteBtn.Click += (s, e) => DeleteSelected();
            Controls.Add(_openBtn); Controls.Add(_newBtn); Controls.Add(_settingsBtn); Controls.Add(_deleteBtn);

            LoadProjects();
        }

        private Button MakeBtn(string t)
        {
            return new Button
            {
                Text = t, Width = 168, Height = 38,
                BackColor = Color.FromArgb(50, 120, 200), ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat
            };
        }

        private void LoadProjects()
        {
            _projects = EditorProject.Scan();
            _list.Items.Clear();
            foreach (var p in _projects) _list.Items.Add(p.Name);
            _countLbl.Text = "Проектов: " + _projects.Count;
            if (_projects.Count > 0) _list.SelectedIndex = 0;
            UpdateDetail();
        }

        private EditorProject Selected() =>
            _list.SelectedIndex >= 0 && _list.SelectedIndex < _projects.Count ? _projects[_list.SelectedIndex] : null;

        private void UpdateDetail()
        {
            var p = Selected();
            bool has = p != null;
            _openBtn.Enabled = has; _settingsBtn.Enabled = has; _deleteBtn.Enabled = has;
            _detailLbl.Text = has
                ? $"Путь: {p.Path}\nРазрешение: {p.Settings.Width}x{p.Settings.Height}   Качество: {p.Settings.Quality}   AAV: {(p.Settings.AavEnabled ? p.Settings.AavQuality : "выкл")}"
                : "(выбери проект)";
        }

        private void OpenSelected()
        {
            var p = Selected();
            if (p == null) return;
            this.Hide();
            var main = new MainForm(p);
            main.FormClosed += (s, e) => { this.Show(); this.LoadProjects(); };
            main.Show();
        }

        private void CreateProject()
        {
            using var dlg = new InputDialog("Новый проект", "Имя проекта:");
            if (dlg.ShowDialog() == DialogResult.OK && !string.IsNullOrWhiteSpace(dlg.Value))
            {
                EditorProject.Create(dlg.Value.Trim());
                LoadProjects();
            }
        }

        private void EditSettings()
        {
            var p = Selected();
            if (p == null) return;
            using var dlg = new ProjectSettingsForm(p);
            if (dlg.ShowDialog() == DialogResult.OK) { p.Save(); LoadProjects(); }
        }

        private void DeleteSelected()
        {
            var p = Selected();
            if (p == null) return;
            if (MessageBox.Show($"Удалить проект '{p.Name}' и все его файлы?", "Подтверждение",
                MessageBoxButtons.YesNo, MessageBoxIcon.Warning) == DialogResult.Yes)
            {
                try { Directory.Delete(p.Path, true); } catch { }
                LoadProjects();
            }
        }
    }

    /// <summary>Project settings dialog (resolution, quality, AAV defaults, start scene).</summary>
    public class ProjectSettingsForm : Form
    {
        private EditorProject _p;
        private TextBox _nameTb;
        private NumericUpDown _w, _h;
        private ComboBox _quality, _aavQuality;
        private CheckBox _aavEn;
        private TrackBar _aavScale, _aavSharp;

        public ProjectSettingsForm(EditorProject p)
        {
            _p = p;
            Text = "Настройки проекта — " + p.Name;
            Width = 440; Height = 470; BackColor = Color.FromArgb(28, 30, 38); ForeColor = Color.White;
            Font = new Font("Segoe UI", 10);

            int y = 18;
            AddLabel("Имя проекта", y); _nameTb = AddText(p.Name, y + 18); y += 58;
            AddLabel("Разрешение (ширина × высота)", y);
            _w = AddNum(p.Settings.Width, y + 18, 90); _h = AddNum(p.Settings.Height, y + 18, 200); y += 58;
            AddLabel("Качество графики", y); _quality = AddCombo(new[] { "low", "medium", "high", "ultra" }, p.Settings.Quality, y + 18); y += 56;
            _aavEn = new CheckBox { Text = "AAV включён", Location = new Point(20, y), Checked = p.Settings.AavEnabled, ForeColor = Color.White, Width = 200 }; Controls.Add(_aavEn); y += 30;
            AddLabel("AAV качество", y); _aavQuality = AddCombo(new[] { "performance", "balanced", "quality", "ultra" }, p.Settings.AavQuality, y + 18); y += 56;
            AddLabel("AAV Scale", y); _aavScale = AddTrack((int)(p.Settings.AavScale * 100), 50, 100, y + 18); y += 56;
            AddLabel("AAV Sharpness", y); _aavSharp = AddTrack((int)(p.Settings.AavSharpness * 100), 0, 100, y + 18); y += 56;

            var ok = new Button { Text = "Сохранить", Location = new Point(150, Height - 50), Width = 140, Height = 34, BackColor = Color.FromArgb(50, 120, 200), ForeColor = Color.White, FlatStyle = FlatStyle.Flat };
            ok.Click += (s, e) => { Apply(); DialogResult = DialogResult.OK; Close(); };
            Controls.Add(ok);
        }

        private void AddLabel(string t, int y) => Controls.Add(new Label { Text = t, Location = new Point(20, y), AutoSize = true, ForeColor = Color.FromArgb(150, 220, 255) });
        private TextBox AddText(string v, int y) { var c = new TextBox { Text = v, Location = new Point(20, y), Width = 390 }; Controls.Add(c); return c; }
        private NumericUpDown AddNum(int v, int y, int x) { var c = new NumericUpDown { Value = v, Location = new Point(x, y), Width = 90, Minimum = 320, Maximum = 7680 }; Controls.Add(c); return c; }
        private ComboBox AddCombo(string[] items, string sel, int y)
        {
            var c = new ComboBox { Location = new Point(20, y), Width = 390, DropDownStyle = ComboBoxStyle.DropDownList };
            c.Items.AddRange(items); c.SelectedItem = sel; Controls.Add(c); return c;
        }
        private TrackBar AddTrack(int v, int min, int max, int y)
        {
            var c = new TrackBar { Value = v, Minimum = min, Maximum = max, Location = new Point(20, y), Width = 390 };
            Controls.Add(c); return c;
        }

        private void Apply()
        {
            _p.Name = _nameTb.Text.Trim();
            _p.Settings.Width = (int)_w.Value;
            _p.Settings.Height = (int)_h.Value;
            _p.Settings.Quality = (string)_quality.SelectedItem ?? "ultra";
            _p.Settings.AavEnabled = _aavEn.Checked;
            _p.Settings.AavQuality = (string)_aavQuality.SelectedItem ?? "balanced";
            _p.Settings.AavScale = _aavScale.Value / 100f;
            _p.Settings.AavSharpness = _aavSharp.Value / 100f;
        }
    }

    /// <summary>Small modal text prompt used by the Hub.</summary>
    public class InputDialog : Form
    {
        public string Value = "";
        private TextBox _tb;
        public InputDialog(string title, string label)
        {
            Text = title; Width = 360; Height = 160; BackColor = Color.FromArgb(28, 30, 38); ForeColor = Color.White;
            Font = new Font("Segoe UI", 10);
            Controls.Add(new Label { Text = label, Location = new Point(16, 16), AutoSize = true });
            _tb = new TextBox { Location = new Point(16, 44), Width = 312 };
            _tb.TextChanged += (s, e) => Value = _tb.Text;
            Controls.Add(_tb);
            var ok = new Button { Text = "OK", DialogResult = DialogResult.OK, Location = new Point(160, 92), Width = 80, BackColor = Color.FromArgb(50, 120, 200), ForeColor = Color.White };
            var cancel = new Button { Text = "Отмена", DialogResult = DialogResult.Cancel, Location = new Point(248, 92), Width = 80 };
            Controls.Add(ok); Controls.Add(cancel);
            AcceptButton = ok; CancelButton = cancel;
        }
    }
}
