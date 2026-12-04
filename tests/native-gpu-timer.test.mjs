import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
const dir=mkdtempSync(join(tmpdir(),'af-native-gpu-timer-'));
try {
  const exe=join(dir,'test');
  execFileSync('g++',['-std=c++17','-Wall','-Wextra','-pedantic','-I',resolve('.'),resolve('tests/native_gpu_timer.cpp'),'-o',exe]);
  execFileSync(exe,[]);console.log('Native GPU timer asynchronous ring, fallback and cleanup OK');
} finally {rmSync(dir,{recursive:true,force:true});}
