import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {execFileSync} from 'node:child_process';
const tmp=mkdtempSync(join(tmpdir(),'af-capsule-contacts-'));
try{const exe=join(tmp,'test');execFileSync('g++',['-std=c++17','-Wall','-Wextra','-Werror','-pedantic','-I',resolve('.'),resolve('tests/native_capsule_contacts.cpp'),'-o',exe],{stdio:'inherit'});execFileSync(exe,[],{stdio:'inherit'});console.log('Native capsule contacts against spheres and capsules OK');}finally{rmSync(tmp,{recursive:true,force:true})}
