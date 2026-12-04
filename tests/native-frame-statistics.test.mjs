import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
const dir=mkdtempSync(join(tmpdir(),'af-frame-stats-'));
try {
 const exe=join(dir,'test');
 execFileSync('g++',['-std=c++17','-Wall','-Wextra','-pedantic','-I',resolve('.'),resolve('tests/native_frame_statistics.cpp'),'-o',exe]);
 execFileSync(exe,[]);console.log('Windows frame statistics: unclamped intervals and low percentiles OK');
} finally {rmSync(dir,{recursive:true,force:true});}
