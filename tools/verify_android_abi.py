#!/usr/bin/env python3
"""Check packaged libastracore ELF headers; this does NOT establish Android runtime compatibility."""
import argparse
from pathlib import Path
import struct
import sys
import zipfile
import zlib

ABIS={'arm64-v8a':(2,183),'armeabi-v7a':(1,40),'x86_64':(2,62),'x86':(1,3)}
SCRIPT_SYMBOL=b'Java_com_astraforge_engine_core_NativeSceneRuntime_createNative'
SCRIPT_PHYSICS_SYMBOL=b'Java_com_astraforge_engine_core_NativeSceneRuntime_tickWithPhysicsNative'
CORE_SYMBOL=b'Java_com_astraforge_engine_core_NativeSceneAnimation_'
WORLD_RAY_SYMBOL=b'Java_com_astraforge_engine_core_NativeSphereWorld_raycastWorldNative'
WORLD_RAY_BATCH_SYMBOL=b'Java_com_astraforge_engine_core_NativeSphereWorld_raycastWorldBatchNative'
MAX_LIBRARY_BYTES=50*1024*1024

def verify_page_alignment(data, name):
    """Check all PT_LOAD ELF segments for 16 KiB alignment and congruent offsets."""
    bits=data[4]
    if bits==2:
        if len(data)<64: raise ValueError('Truncated ELF header: '+name)
        offset=struct.unpack_from('<Q',data,32)[0];size,count=struct.unpack_from('<HH',data,54)
        entry_size=56
    elif bits==1:
        if len(data)<52: raise ValueError('Truncated ELF header: '+name)
        offset=struct.unpack_from('<I',data,28)[0];size,count=struct.unpack_from('<HH',data,42)
        entry_size=32
    else: raise ValueError('Invalid ELF class: '+name)
    if count<1 or count>1024 or size<entry_size or offset>len(data) or count>(len(data)-offset)//size:
        raise ValueError('Invalid ELF program headers: '+name)
    loads=0
    for i in range(count):
        at=offset+i*size
        if struct.unpack_from('<I',data,at)[0]!=1:continue
        loads+=1
        if bits==2:
            p_offset,p_vaddr=struct.unpack_from('<QQ',data,at+8);file_size,mem_size=struct.unpack_from('<QQ',data,at+32);alignment=struct.unpack_from('<Q',data,at+48)[0]
        else:
            p_offset,p_vaddr=struct.unpack_from('<II',data,at+4);file_size,mem_size=struct.unpack_from('<II',data,at+16);alignment=struct.unpack_from('<I',data,at+28)[0]
        if p_offset>len(data) or file_size>len(data)-p_offset or mem_size<file_size:
            raise ValueError('Invalid ELF LOAD segment size: '+name)
        if alignment<16384 or alignment&(alignment-1) or p_offset%alignment!=p_vaddr%alignment:
            raise ValueError('ELF LOAD segment is not 16 KiB aligned: '+name)
    if not loads: raise ValueError('ELF has no LOAD segments: '+name)


def verify(path, require_script=False, require_16k_pages=False, require_world_ray=False, require_script_physics=False):
    try:
        with zipfile.ZipFile(path) as apk:
            names=apk.namelist()
            for abi,(bits,machine) in ABIS.items():
                name='lib/'+abi+'/libastracore.so'
                if names.count(name)!=1: raise ValueError('Expected exactly one '+name)
                info=apk.getinfo(name)
                if info.file_size<64 or info.file_size>MAX_LIBRARY_BYTES: raise ValueError('Invalid library size: '+name)
                data=apk.read(info)
                if data[:4]!=b'\x7fELF' or data[4]!=bits or data[5]!=1 or data[6]!=1:
                    raise ValueError('Invalid ELF class, byte order or header: '+name)
                kind,actual=struct.unpack_from('<HH',data,16)
                if kind!=3 or actual!=machine: raise ValueError('Wrong ELF type or machine for '+abi+': '+str(actual))
                if CORE_SYMBOL not in data: raise ValueError('Animation JNI symbols missing: '+name)
                if require_script and SCRIPT_SYMBOL not in data: raise ValueError('Script JNI symbol missing: '+name)
                if require_script_physics and SCRIPT_PHYSICS_SYMBOL not in data: raise ValueError('Script physics JNI symbol missing: '+name)
                if require_world_ray and WORLD_RAY_SYMBOL not in data: raise ValueError('World ray JNI symbol missing: '+name)
                if require_world_ray and WORLD_RAY_BATCH_SYMBOL not in data: raise ValueError('World ray batch JNI symbol missing: '+name)
                if require_16k_pages: verify_page_alignment(data,name)
    except (OSError,zipfile.BadZipFile,struct.error,RuntimeError,NotImplementedError,EOFError,zlib.error) as ex:
        raise ValueError('Cannot inspect APK: '+str(ex)) from ex
    return tuple(ABIS)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('apk',type=Path);parser.add_argument('--require-script',action='store_true');parser.add_argument('--require-16k-pages',action='store_true');parser.add_argument('--require-world-ray',action='store_true');parser.add_argument('--require-script-physics',action='store_true')
    args=parser.parse_args()
    try: abis=verify(args.apk,args.require_script,args.require_16k_pages,args.require_world_ray,args.require_script_physics)
    except ValueError as ex: parser.exit(1,'ABI check failed: '+str(ex)+'\n')
    print('ELF header and JNI symbol checks passed:',', '.join(abis))
    print('This check alone does not prove an Android toolchain, Bionic linking or device execution.')

if __name__=='__main__':main()
