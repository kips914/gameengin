"""Verify checked-in release artifacts, without asserting execution on target devices."""
import os
from pathlib import Path
import re
import subprocess
import unittest
import zipfile
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent


class ReleaseArtifactTests(unittest.TestCase):
    def test_version_metadata_and_demo_apk(self):
        manifest = ET.parse(ROOT / 'android-test-app/AndroidManifest.xml').getroot()
        ns = '{http://schemas.android.com/apk/res/android}'
        version = manifest.attrib[ns + 'versionName']
        code = manifest.attrib[ns + 'versionCode']
        self.assertRegex(version, r'^\d+\.\d+\.\d+$')
        rc = (ROOT / 'pc-benchmark/astraforge.rc').read_text()
        self.assertIn('VALUE "ProductVersion", "' + version + '"', rc)
        exe = (ROOT / 'AstraForge3D-Studio-PC.exe').read_bytes()
        self.assertTrue(exe.startswith(b'MZ'))
        self.assertIn(version.encode('utf-16le'), exe)
        apk = ROOT / 'AstraForge3D-TestApp-Dev.apk'
        with zipfile.ZipFile(apk) as z:
            self.assertIsNone(z.testzip())
            self.assertIn('classes.dex', z.namelist())
            self.assertFalse(any(name.startswith('lib/') for name in z.namelist()), 'Release demo APK must be Java-only')
        aapt = Path(os.environ.get('AAPT2_BIN', '/tmp/android-sdk/build-tools/aapt2'))
        if aapt.is_file() and os.access(aapt, os.X_OK):
            output = subprocess.run([str(aapt), 'dump', 'badging', str(apk)], check=True, capture_output=True, text=True).stdout
            self.assertRegex(output, r"versionCode='" + re.escape(code) + r"' versionName='" + re.escape(version) + "'")

    @unittest.skipUnless((ROOT / 'AstraForge3D-Engine.zip').is_file(), 'Distribution archive is not contained inside itself')
    def test_archive_has_current_release_inputs(self):
        with zipfile.ZipFile(ROOT / 'AstraForge3D-Engine.zip') as archive:
            names = archive.namelist()
            self.assertIsNone(archive.testzip())
            self.assertEqual(len(names), len(set(names)))
            self.assertTrue(all(name.startswith('AstraForge3D-Engine/') and '..' not in name.split('/') for name in names))
            self.assertFalse(any(name.endswith(('.keystore', '.jks', '.idsig', '.pyc')) or '/.env' in name for name in names))
            # The checked-in ZIP is a release snapshot; source/docs may evolve
            # after that release. Only the paired release binaries must match.
            for rel in ('README.md', 'ИНСТРУКЦИЯ.md', 'RELEASE_NOTES_v3.5.9.md', 'docs/native-validation.md',
                        'tools/build_scene.py', 'tools/prepare_project_meshes.mjs', 'engine/native/sphere_world_query.hpp',
                        'engine/third_party/quickjs/LICENSE'):
                self.assertTrue(archive.read('AstraForge3D-Engine/' + rel), rel)
            for rel in ('AstraForge3D-Studio-PC.exe', 'AstraForge3D-TestApp-Dev.apk'):
                self.assertEqual(archive.read('AstraForge3D-Engine/' + rel), (ROOT / rel).read_bytes(), rel)


if __name__ == '__main__':
    unittest.main()
