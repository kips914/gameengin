import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
const tmp=mkdtempSync(join(tmpdir(),'af-script-mapping-'));
try {
 const flags=process.env.ASTRA_SCRIPT_MAPPING_SANITIZERS==='1'?['-O1','-g','-fsanitize=address,undefined','-fno-omit-frame-pointer']:['-O2'];
 const executable=join(tmp,'mapping');
 execFileSync('g++',['-std=c++17',...flags,'-Wall','-Wextra','-Werror','-Wno-unused-parameter','-I',resolve('.'),resolve('tests/script_physics_mapping.cpp'),'-o',executable],{stdio:'inherit'});
 execFileSync(executable,[],{stdio:'inherit',timeout:process.env.ASTRA_SCRIPT_MAPPING_CASES?600000:60000});
} finally {rmSync(tmp,{recursive:true,force:true});}
