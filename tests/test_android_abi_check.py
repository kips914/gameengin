import importlib.util
from pathlib import Path
import struct
import tempfile
import unittest
import zipfile
import warnings

ROOT=Path(__file__).resolve().parent.parent
spec=importlib.util.spec_from_file_location('verify_android_abi',ROOT/'tools/verify_android_abi.py')
v=importlib.util.module_from_spec(spec);spec.loader.exec_module(v)

def elf(bits,machine,script=True,alignment=16384):
    entry_size=56 if bits==2 else 32
    data=bytearray(64+entry_size);data[:7]=b'\x7fELF'+bytes([bits,1,1]);struct.pack_into('<HH',data,16,3,machine)
    if bits==2:
        struct.pack_into('<Q',data,32,64);struct.pack_into('<HH',data,54,entry_size,1);struct.pack_into('<I',data,64,1);struct.pack_into('<Q',data,64+48,alignment)
    else:
        struct.pack_into('<I',data,28,64);struct.pack_into('<HH',data,42,entry_size,1);struct.pack_into('<I',data,64,1);struct.pack_into('<I',data,64+28,alignment)
    return bytes(data)+v.CORE_SYMBOL+(v.SCRIPT_SYMBOL if script else b'')

def apk(path, overrides=None, omit=None):
    overrides=overrides or {}
    with zipfile.ZipFile(path,'w') as out:
        for abi,(bits,machine) in v.ABIS.items():
            if abi!=omit:out.writestr('lib/'+abi+'/libastracore.so',overrides.get(abi,elf(bits,machine)))

class AndroidAbiTests(unittest.TestCase):
    def test_headers_and_required_symbols(self):
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)/'test.apk';apk(path)
            self.assertEqual(v.verify(path,True,True),tuple(v.ABIS))
            with self.assertRaisesRegex(ValueError,'World ray JNI'):v.verify(path,True,True,True)
            apk(path,{abi:elf(bits,machine)+v.WORLD_RAY_SYMBOL for abi,(bits,machine) in v.ABIS.items()})
            with self.assertRaisesRegex(ValueError,'World ray batch JNI'):v.verify(path,True,True,True)
            apk(path,{abi:elf(bits,machine)+v.WORLD_RAY_SYMBOL+v.WORLD_RAY_BATCH_SYMBOL for abi,(bits,machine) in v.ABIS.items()})
            self.assertEqual(v.verify(path,True,True,True),tuple(v.ABIS))
            with self.assertRaisesRegex(ValueError,'Script physics JNI'):v.verify(path,True,True,True,True)
            apk(path,{abi:elf(bits,machine)+v.WORLD_RAY_SYMBOL+v.WORLD_RAY_BATCH_SYMBOL+v.SCRIPT_PHYSICS_SYMBOL for abi,(bits,machine) in v.ABIS.items()})
            self.assertEqual(v.verify(path,True,True,True,True),tuple(v.ABIS))
            apk(path,{'arm64-v8a':elf(2,62)})
            with self.assertRaisesRegex(ValueError,'Wrong ELF'):v.verify(path,True)
            apk(path,{'x86':elf(1,3,True,4096)})
            with self.assertRaisesRegex(ValueError,'16 KiB aligned'):v.verify(path,True,True)
            self.assertEqual(v.verify(path,True),tuple(v.ABIS))
            malformed=bytearray(elf(2,183));struct.pack_into('<Q',malformed,64+32,999999)
            apk(path,{'arm64-v8a':bytes(malformed)})
            with self.assertRaisesRegex(ValueError,'LOAD segment size'):v.verify(path,True,True)
            apk(path,{'x86':elf(1,3,False)})
            with self.assertRaisesRegex(ValueError,'Script JNI'):v.verify(path,True)
            self.assertEqual(v.verify(path,False),tuple(v.ABIS))
            apk(path,omit='x86')
            with self.assertRaisesRegex(ValueError,'exactly one'):v.verify(path)
            apk(path,{'x86':b'bad'})
            with self.assertRaisesRegex(ValueError,'size'):v.verify(path)
            apk(path,{'x86':b'not elf'+bytes(80)})
            with self.assertRaisesRegex(ValueError,'ELF class'):v.verify(path)
            apk(path)
            with warnings.catch_warnings():
                warnings.simplefilter('ignore',UserWarning)
                with zipfile.ZipFile(path,'a') as out:out.writestr('lib/x86/libastracore.so',elf(1,3))
            with self.assertRaisesRegex(ValueError,'exactly one'):v.verify(path)

    def test_missing_or_not_zip(self):
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)/'bad.apk';path.write_bytes(b'not zip')
            with self.assertRaisesRegex(ValueError,'Cannot inspect'):v.verify(path)
            with self.assertRaisesRegex(ValueError,'Cannot inspect'):v.verify(Path(d)/'missing.apk')

if __name__=='__main__':unittest.main()
