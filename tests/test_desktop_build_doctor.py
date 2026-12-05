import os
from pathlib import Path
import tempfile
import unittest

from tools.desktop_build_doctor import diagnose


class DesktopBuildDoctorTests(unittest.TestCase):
    def test_missing_is_not_ready_and_zig_bootstrap_is_only_warning(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            report=diagnose('exe',root=root,env={'PATH':''},host='Linux',zig_python=root/'missing')
            self.assertEqual(report['format'],'AstraForgeBuildDoctor')
            states={x['id']:x['state'] for x in report['checks']}
            self.assertEqual(states['bash'],'missing')
            self.assertEqual(states['zig'],'warning')
            self.assertGreater(report['missing'],0)
            self.assertIn('не проверены',report['notice'])

    def test_android_checks_all_four_compilers_and_explicit_tool_paths(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);bin_dir=root/'bin';bin_dir.mkdir()
            for name in ('bash','node','find','zip'):
                f=bin_dir/name;f.write_text('');f.chmod(0o755)
            for name in ('tools/build_scene.py','tools/prepare_project_materials.mjs','engine/web/editor/sceneProject.js',
                         'engine/native/scene_runtime.hpp','android-test-app/AndroidManifest.xml','tools/verify_android_abi.py'):
                f=root/name;f.parent.mkdir(parents=True,exist_ok=True);f.write_text('')
            env={'PATH':str(bin_dir),'ANDROID_NDK_HOME':str(root/'ndk')}
            for key in ('JAVA_BIN','KEYTOOL_BIN','AAPT2_BIN','ZIPALIGN_BIN','ANDROID_JAR','ECJ_JAR','D8_JAR','APKSIGNER_JAR'):
                f=root/key;f.write_text('');f.chmod(0o755);env[key]=str(f)
            ndk=root/'ndk/toolchains/llvm/prebuilt/linux-x86_64/bin';ndk.mkdir(parents=True)
            names=('aarch64-linux-android24','armv7a-linux-androideabi24','x86_64-linux-android24','i686-linux-android24')
            for name in names:
                f=ndk/(name+'-clang++');f.write_text('');f.chmod(0o755)
            report=diagnose('apk',root=root,env=env,host='Linux')
            self.assertEqual(report['missing'],0)
            self.assertEqual(len([item for item in report['checks'] if item['id'].startswith('ndk:')]),4)
            (ndk/(names[0]+'-clang++')).unlink()
            self.assertEqual(diagnose('apk',root=root,env=env,host='Linux')['missing'],1)
            # Found paths are not a claim that these empty files are valid SDK or NDK tools.
            self.assertIn('Версии, компиляция и устройства не проверены',report['notice'])

    def test_explicit_zig_takes_priority_over_venv(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);python=root/'python';python.write_text('');python.chmod(0o755)
            result=diagnose('exe',root=root,env={'PATH':'','ASTRA_ZIG_BIN':str(root/'missing')},zig_python=python)
            self.assertEqual(next(item for item in result['checks'] if item['id']=='zig')['state'],'missing')
            zig=root/'zig with spaces';zig.write_text('');zig.chmod(0o755)
            result=diagnose('exe',root=root,env={'PATH':'','ASTRA_ZIG_BIN':str(zig)},zig_python=python)
            self.assertEqual(next(item for item in result['checks'] if item['id']=='zig')['state'],'ok')

    def test_target_validation(self):
        with self.assertRaises(ValueError):diagnose('other')


if __name__=='__main__':unittest.main()
