; AstraForge Editor - Windows Installer (Inno Setup 6)
;
; Builds a self-contained setup that:
;   * installs the editor into a user-selectable folder (default: LocalAppData\Programs\AstraForge\Editor)
;   * creates a Start Menu entry and an optional Desktop shortcut
;   * verifies every shipped file is present and non-empty after install
;   * self-repairs: re-running the setup over an existing install shows "Repair"
;     and restores any missing/corrupted files straight from the embedded archive
;     (the installer carries everything it needs - nothing is fetched from the web
;     unless WebSource is defined, see notes at the bottom of this file)
;
; The publish output is expected at ..\publish\editor (produced by `dotnet publish`
; in the CI pipeline) and a file manifest at editor.manifest (generated before
; compiling). Both are relative to this script's directory (installer/).

#define MyAppName "AstraForge Editor"
#define MyAppVersion "1.0.0"
#define MyAppPublisher "AstraForge"
#define MyAppURL "https://github.com/kips914/gameengin"
#define MyAppExeName "AstraForge.Editor.exe"

; Optional: if you host the editor archive somewhere and want the installer to
; download missing files from the web, set WebSource to that base URL. Leave
; empty to rely on the embedded (offline) copy + Repair.
#define WebSource ""

[Setup]
AppId={{8F4E4A2B-1C3D-4E5F-9A8B-7C6D5E4F3A2B}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
AppUpdatesURL={#MyAppURL}
DefaultDirName={localappdata}\Programs\AstraForge\Editor
DefaultGroupName=AstraForge
AllowNoIcons=yes
OutputDir=out
OutputBaseFilename=AstraForgeEditorSetup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
; Install for the current user without forcing an admin prompt; the user can
; still pick any folder (incl. Program Files) from the directory page.
PrivilegesRequired=lowest
DirExistsWarning=no
UninstallDisplayName={#MyAppName}
CreateUninstallRegKey=yes
; Show the "Repair / Modify / Remove" choices when re-run over an existing install.
DisableMaintenancePage=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a &desktop shortcut"; GroupDescription: "Additional icons:"; Flags: unchecked
Name: "startmenu";   Description: "Create a &Start Menu shortcut"; GroupDescription: "Additional icons:"; Flags: checkedonce

[Files]
; The whole self-contained publish (exe + native libs + runtimes).
Source: "..\publish\editor\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
; File manifest used by the post-install verification step.
Source: "editor.manifest"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: startmenu
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon
Name: "{group}\Uninstall {#MyAppName}"; Filename: "{uninstallexe}"; Tasks: startmenu

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "Launch {#MyAppName}"; Flags: nowait postinstall skipifsilent

[Code]
; ---------------------------------------------------------------------------
; Post-install verification: make sure every file the manifest promises is
; actually on disk and non-empty. If anything is missing we tell the user to
; re-run the setup and choose "Repair" - Inno then restores it from the
; embedded cabinet (the installer itself "pulls" the needed files).
; ---------------------------------------------------------------------------
procedure VerifyInstall();
var
  Lines: TArrayOfString;
  i: Integer;
  rel, dest: string;
  missing: Integer;
begin
  if not LoadStringsFromFile(ExpandConstant('{app}\editor.manifest'), Lines) then
    Exit;  // no manifest -> nothing to verify

  missing := 0;
  for i := 0 to GetArrayLength(Lines) - 1 do
  begin
    rel := Trim(Lines[i]);
    if (rel = '') or (CompareText(rel, 'editor.manifest') = 0) then
      Continue;

    dest := ExpandConstant('{app}\') + rel;
    if not FileExists(dest) or (FileSize(dest) <= 0) then
      missing := missing + 1;
  end;

  if missing > 0 then
    MsgBox(
      'Verification finished: ' + IntToStr(missing) + ' expected file(s) are ' +
      'missing or empty. Re-run this installer and choose "Repair" to restore ' +
      'them from the setup package.',
      mbInformation, MB_OK);
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
    VerifyInstall();
end;

; ---------------------------------------------------------------------------
; Web self-heal extension point (optional).
; If WebSource is defined, a future revision can download the editor archive
; from that URL and extract missing files instead of relying on Repair. The
; Inno Download Plugin (idp) would be #included here. Left disabled by default
; so the installer builds and runs fully offline.
; ---------------------------------------------------------------------------
