import importlib.util
from pathlib import Path
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('package_engine_zip', ROOT / 'tools/package_engine_zip.py')
package = importlib.util.module_from_spec(spec)
spec.loader.exec_module(package)


class ReleasePackagingTests(unittest.TestCase):
    def populate(self, root):
        dirs = {'docs', 'pc-benchmark', 'engine', 'studio', 'visual-editor', 'desktop-studio', 'tests', 'tools', 'examples', 'android-test-app'}
        for rel in package.INCLUDE_PATHS:
            path = root / rel
            if rel in dirs:
                path.mkdir(parents=True, exist_ok=True)
            else:
                path.write_bytes(('fixture ' + rel).encode())
        for rel in package.REQUIRED_ENTRIES:
            path = root / rel
            path.parent.mkdir(parents=True, exist_ok=True)
            if not path.exists():
                path.write_bytes(('fixture ' + rel).encode())

    def test_complete_archive_excludes_secrets_and_cache(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d); self.populate(root)
            for rel in ('tools/secret.keystore', 'tools/.env.production', 'tests/test.jks', 'engine/generated.idsig', 'engine/__pycache__/bad.pyc', 'engine/node_modules/x.js', 'desktop-studio/out/studio.exe'):
                path = root / rel; path.parent.mkdir(parents=True, exist_ok=True); path.write_text('secret')
            out = root / 'result.zip'
            count = package.package(str(root), str(out))
            with zipfile.ZipFile(out) as archive:
                names = archive.namelist()
                self.assertEqual(count, len(names)); self.assertIsNone(archive.testzip())
                self.assertIn('AstraForge3D-Engine/docs/native-validation.md', names)
                self.assertIn('AstraForge3D-Engine/tools/prepare_project_meshes.mjs', names)
                self.assertFalse(any('secret' in n or '.env' in n or n.endswith(('.jks', '.idsig', '.pyc')) or 'node_modules' in n or 'desktop-studio/out/' in n for n in names))
                self.assertEqual(archive.read('AstraForge3D-Engine/README.md'), (root / 'README.md').read_bytes())

    def test_failure_preserves_previous_archive(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d); self.populate(root); out = root / 'result.zip';out.write_bytes(b'old')
            (root / 'docs/native-validation.md').unlink()
            with self.assertRaisesRegex(RuntimeError, 'Missing archive entry'):
                package.package(str(root), str(out))
            self.assertEqual(out.read_bytes(), b'old')
            self.assertFalse(list(root.glob('.astraforge-package-*.zip')))
            (root / 'README.md').unlink()
            with self.assertRaisesRegex(FileNotFoundError, 'README.md'):
                package.package(str(root), str(out))
            self.assertEqual(out.read_bytes(), b'old')

    def test_symlinked_file_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d); self.populate(root); out = root / 'result.zip';out.write_bytes(b'old')
            (root / 'tools/link.txt').symlink_to(root / 'README.md')
            with self.assertRaisesRegex(ValueError, 'symlink'):
                package.package(str(root), str(out))
            self.assertEqual(out.read_bytes(), b'old')


if __name__ == '__main__':
    unittest.main()
