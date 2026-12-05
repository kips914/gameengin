"""Atomic output publication for native project builds; toolchains are mocked."""
import importlib.util
import os
from pathlib import Path
import stat
import subprocess
import tempfile
import threading
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parent.parent
spec=importlib.util.spec_from_file_location('atomic_build_scene',ROOT/'tools/build_scene.py')
b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)

class AtomicBuildTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name);self.src=self.root/'built.exe';self.out=self.root/'game.exe'
        self.src.write_bytes(b'new executable contents');self.out.write_bytes(b'previous build')
        self.out.chmod(0o640)
    def no_staging(self): self.assertEqual(list(self.root.glob('.astraforge-output-*')),[])
    def assert_previous(self):
        self.assertEqual(self.out.read_bytes(),b'previous build')
        self.assertEqual(stat.S_IMODE(self.out.stat().st_mode),0o640);self.no_staging()

    def test_success_preserves_output_mode_and_replaces_whole_file(self):
        b.publish_build_atomically(self.src,self.out)
        self.assertEqual(self.out.read_bytes(),self.src.read_bytes())
        self.assertEqual(stat.S_IMODE(self.out.stat().st_mode),0o640);self.no_staging()

    def test_new_file_honours_umask(self):
        self.out.unlink();old=os.umask(0o027)
        try:b.publish_build_atomically(self.src,self.out)
        finally:os.umask(old)
        self.assertEqual(self.out.read_bytes(),self.src.read_bytes())
        self.assertEqual(stat.S_IMODE(self.out.stat().st_mode),0o640);self.no_staging()

    def test_copy_flush_chmod_and_replace_failures_preserve_old(self):
        def partial_copy(source,dest,*args):
            dest.write(b'partial');raise OSError('disk full')
        for module,name,kwargs in [(b.shutil,'copyfileobj',{'side_effect':partial_copy}),
                                   (b.os,'fsync',{'side_effect':OSError('fsync failed')}),
                                   (b.os,'chmod',{'side_effect':OSError('chmod failed')}),
                                   (b.os,'replace',{'side_effect':OSError('rename failed')})]:
            with self.subTest(target=name),patch.object(module,name,**kwargs):
                with self.assertRaises(OSError):b.publish_build_atomically(self.src,self.out)
            self.assert_previous()

    def test_missing_build_and_directory_destination(self):
        self.src.unlink()
        with self.assertRaises(FileNotFoundError):b.publish_build_atomically(self.src,self.out)
        self.assert_previous()
        self.src.write_bytes(b'data');directory=self.root/'existing-directory';directory.mkdir()
        with self.assertRaises(OSError):b.publish_build_atomically(self.src,directory)
        self.assertTrue(directory.is_dir());self.assert_previous()

    def test_reader_sees_old_until_complete_publication(self):
        started=threading.Event();release=threading.Event();failures=[]
        def blocked(source,dest,*args):
            dest.write(b'new ');dest.flush();started.set()
            if not release.wait(10):raise RuntimeError('test timed out')
            source.read(4);dest.write(source.read())
        def writer():
            try:b.publish_build_atomically(self.src,self.out)
            except BaseException as exc:failures.append(exc)
        with patch.object(b.shutil,'copyfileobj',side_effect=blocked):
            thread=threading.Thread(target=writer);thread.start()
            try:
                self.assertTrue(started.wait(10))
                for _ in range(50):self.assertEqual(self.out.read_bytes(),b'previous build')
            finally:release.set();thread.join(10)
        self.assertFalse(thread.is_alive());self.assertEqual(failures,[])
        self.assertEqual(self.out.read_bytes(),self.src.read_bytes());self.no_staging()

    def test_builder_success_and_publish_failure(self):
        data=b.read_project_file(ROOT/'examples/legacy_v1_scene.json')
        def fake_compiler(cmd,cwd,**kwargs):
            (Path(cwd)/'AstraForge3D-Studio-PC.exe').write_bytes(b'compiled fixture')
        with patch.object(b,'cpp_header',return_value='// test only'),patch.object(b.subprocess,'run',side_effect=fake_compiler):
            with patch.object(b.os,'replace',side_effect=OSError('rename failed')):
                with self.assertRaisesRegex(OSError,'rename failed'):b.build(data,'exe',self.out)
            self.assert_previous()
            self.assertEqual(b.build(data,'exe',self.out),self.out.resolve())
        self.assertEqual(self.out.read_bytes(),b'compiled fixture');self.no_staging()

    def test_build_apk_publishes_to_resolved_symlink_target(self):
        data=b.read_project_file(ROOT/'examples/legacy_v1_scene.json')
        link=self.root/'game.apk'
        try:link.symlink_to(self.out)
        except (OSError,NotImplementedError) as exc:self.skipTest('symlinks unavailable: '+str(exc))
        def fake_compiler(cmd,cwd,**kwargs):
            (Path(cwd)/'AstraForge3D-TestApp.apk').write_bytes(b'apk fixture')
        with patch.object(b,'java_bootstrap',return_value='// test only'),patch.object(b,'prepare_project_primitives',return_value=[]),patch.object(b.subprocess,'run',side_effect=fake_compiler):
            self.assertEqual(b.build(data,'apk',link),self.out.resolve())
        self.assertTrue(link.is_symlink());self.assertEqual(link.read_bytes(),b'apk fixture')
        self.no_staging()

    def test_replacing_hardlink_leaves_other_alias_unchanged(self):
        alias=self.root/'old-link.exe'
        try:os.link(self.out,alias)
        except (OSError,NotImplementedError) as exc:self.skipTest('hardlinks unavailable: '+str(exc))
        b.publish_build_atomically(self.src,self.out)
        self.assertEqual(self.out.read_bytes(),self.src.read_bytes())
        self.assertEqual(alias.read_bytes(),b'previous build');self.no_staging()

    def test_builder_never_publishes_after_tool_failure(self):
        data=b.read_project_file(ROOT/'examples/legacy_v1_scene.json')
        with patch.object(b,'cpp_header',return_value='// test only'),patch.object(b.subprocess,'run',side_effect=subprocess.CalledProcessError(1,'compiler')):
            with self.assertRaises(subprocess.CalledProcessError):b.build(data,'exe',self.out)
        self.assert_previous()
        # A compiler returning success but failing to create its output must
        # also leave the prior artifact in place.
        with patch.object(b,'cpp_header',return_value='// test only'),patch.object(b.subprocess,'run',return_value=None):
            with self.assertRaises(FileNotFoundError):b.build(data,'exe',self.out)
        self.assert_previous()

if __name__=='__main__':unittest.main()
