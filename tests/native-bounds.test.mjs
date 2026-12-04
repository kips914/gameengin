import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {execFileSync} from 'node:child_process';
const tmp=mkdtempSync(join(tmpdir(),'af-native-bounds-'));
try{const exe=join(tmp,'test');execFileSync('g++',['-std=c++17','-Wall','-Wextra','-Werror','-pedantic','-I',resolve('.'),resolve('tests/native_bounds.cpp'),'-o',exe],{stdio:'inherit'});execFileSync(exe,[],{stdio:'inherit'});console.log('Rotated collider AABBs conservatively contain geometry and sphere contacts');}finally{rmSync(tmp,{recursive:true,force:true})}
