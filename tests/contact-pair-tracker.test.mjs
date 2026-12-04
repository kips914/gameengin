import {mkdtempSync,rmSync,existsSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
const dir=mkdtempSync(join(tmpdir(),'af-pair-tracker-'));
try {
  const cases=Number(process.env.ASTRA_PAIR_TEST_STEPS||3000);
  if(!Number.isInteger(cases)||cases<1||cases>10000)throw Error('ASTRA_PAIR_TEST_STEPS must be 1..10000');
  let rng=0x62b84d71;const random=()=>{rng^=rng<<13;rng^=rng>>>17;rng^=rng<<5;return (rng>>>0)/4294967296;};
  const samples=[];let last=[];
  for(let s=0;s<cases;s++) {
    const keys=new Set(),pairs=[];
    // Keep some identities to exercise Stay, add and remove the rest.
    for(const p of last)if(random()<.65){const key=p.join(':');if(!keys.has(key)){keys.add(key);pairs.push(p);}}
    const desired=Math.floor(random()*70);
    while(pairs.length<desired) {
      const kind=random()<.5?0:1,body=Math.floor(random()*(kind?32:31));
      const other=kind?Math.floor(random()*16):body+1+Math.floor(random()*(31-body));
      const p=[kind,body,other],key=p.join(':');if(!keys.has(key)){keys.add(key);pairs.push(p);}
    }
    if(pairs.length>desired)pairs.length=desired;
    last=pairs.slice();
    let count=pairs.length,total=count,capacity=512;
    if(s%31===5 && count)total=count+1; // truncation clears the tracker
    if(s%47===7 && count) pairs.push(pairs[0]),count++,total=count; // invalid duplicate
    if(s%53===11 && count) {capacity=0; samples.push({pairs:pairs.slice(),count,total,capacity,step:s});capacity=512;} // retry exactly the same snapshot
    samples.push({pairs,count,total,capacity,step:s});
  }
  const tokens=[samples.length];for(const s of samples)tokens.push(s.count,s.total,s.capacity,s.step,...s.pairs.flat());
  const input=join(dir,'input.txt');writeFileSync(input,tokens.join(' '));
  const demo=join(dir,'example');execFileSync('g++',['-std=c++17','-O2','-Wall','-Wextra','-Werror','-pedantic',resolve('engine/cpp/examples/contact_pair_tracker.cpp'),'-o',demo],{stdio:'inherit'});
  const example=execFileSync(demo,[],{encoding:'utf8'});if(example!=='Begin body=0 static=0\nStay body=0 static=0\nEnd body=0 static=0\n')throw Error('Example transitions');
  const sanitize=process.env.ASTRA_TRACKER_SANITIZERS==='1';
  const flags=sanitize?['-O1','-g','-fsanitize=address,undefined','-fno-omit-frame-pointer']:['-O2'];
  const exe=join(dir,'tracker');execFileSync('g++',['-std=c++17',...flags,'-Wall','-Wextra','-Werror','-pedantic','-I',resolve('.'),resolve('tests/contact_pair_tracker.cpp'),'-o',exe],{stdio:'inherit'});
  const cpp=execFileSync(exe,[input],{encoding:'utf8',maxBuffer:32*1024*1024});
  // A separate small reference model checks semantics, not just cross-language parity.
  let previous=null,lastStep=-1;const expected=[];
  for(const sample of samples) {
    if(previous!==null && sample.step!==lastStep+1) {previous=null;expected.push('5 0');continue;}
    const current=sample.pairs.map(p=>p.join(':'));
    if(new Set(current).size!==current.length) {expected.push(`1 ${previous===null?0:1}`);continue;}
    if(sample.total!==sample.count) {previous=null;expected.push('3 0');continue;}
    if(previous===null) {previous=sample.pairs.map(p=>p.slice());lastStep=sample.step;expected.push('0 1');continue;}
    const oldKeys=new Set(previous.map(p=>p.join(':'))),newKeys=new Set(current),transitions=[];
    for(const p of sample.pairs)transitions.push(oldKeys.has(p.join(':'))?1:0,...p);
    for(const p of previous)if(!newKeys.has(p.join(':')))transitions.push(2,...p);
    if(transitions.length/4>sample.capacity) {expected.push('4 1');continue;}
    expected.push(['0','1',...transitions].join(' '));previous=sample.pairs.map(p=>p.slice());lastStep=sample.step;
  }
  const actual=cpp.trim().split('\n').map(x=>x.trim());
  if(actual.length!==expected.length)throw Error('Wrong C++ result count');
  for(let i=0;i<expected.length;i++)if(actual[i]!==expected[i])throw Error(`Tracker oracle mismatch at step ${i}: ${actual[i]} vs ${expected[i]}`);
  const java=process.env.JAVA_BIN||'/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java',ecj=process.env.ECJ_JAR||'/tmp/android-sdk/ecj.jar',android=process.env.ANDROID_JAR||'/tmp/android-sdk/platforms/android-34/android.jar';
  if([java,ecj,android].every(existsSync)) {
    execFileSync(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-d',dir,resolve('engine/android/com/astraforge/engine/core/ContactPairTracker.java'),resolve('tests/contact_pair_tracker.java')],{stdio:'inherit'});
    const j=execFileSync(java,['-cp',dir,'ContactPairTrackerTest',input],{encoding:'utf8',maxBuffer:32*1024*1024});
    const a=cpp.trim().split('\n').map(x=>x.trim()),b=j.trim().split('\n').map(x=>x.trim());
    if(a.length!==samples.length||a.length!==b.length)throw Error('Wrong result count');
    for(let i=0;i<a.length;i++)if(a[i]!==b[i])throw Error(`Tracker C++ / Java mismatch at step ${i}: ${a[i]} vs ${b[i]}`);
    console.log(`${samples.length} contact-pair snapshots match between C++ and Java`);
  } else console.log('Contact tracker Java skipped: configure JAVA_BIN, ECJ_JAR and ANDROID_JAR');
  console.log('Contact pair tracker: lifecycle, gaps, retry, bounds and world integration OK');
} finally {rmSync(dir,{recursive:true,force:true});}
