import {mkdtempSync,rmSync,existsSync,writeFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {execFileSync} from 'node:child_process';
const tmp=mkdtempSync(join(tmpdir(),'af-sphere-events-'));
try {
 const demo=join(tmp,'demo');execFileSync('g++',['-std=c++17','-O2','-Wall','-Wextra','-Werror',resolve('engine/cpp/examples/native_sphere_events.cpp'),'-o',demo],{stdio:'inherit'});execFileSync(demo,[],{stdio:'inherit'});
 const exe=join(tmp,'test');execFileSync('g++',['-std=c++17','-O2','-Wall','-Wextra','-Werror','-pedantic','-I',resolve('.'),resolve('tests/native_sphere_events.cpp'),'-o',exe],{stdio:'inherit'});execFileSync(exe,[],{stdio:'inherit'});
 const java=process.env.JAVA_BIN||'/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java',ecj=process.env.ECJ_JAR||'/tmp/android-sdk/ecj.jar',android=process.env.ANDROID_JAR||'/tmp/android-sdk/platforms/android-34/android.jar',jni=process.env.JNI_INCLUDE_DIR||'/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/include';
 if([java,ecj,android,join(jni,'jni.h'),join(jni,'linux/jni_md.h')].every(existsSync)) {
  execFileSync('g++',['-std=c++17','-shared','-fPIC','-O2','-Wall','-Wextra','-Werror','-I',jni,'-I',join(jni,'linux'),resolve('engine/native/android_sphere_world_jni.cpp'),'-o',join(tmp,'libastracore.so')],{stdio:'inherit'});
  execFileSync(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-d',tmp,resolve('engine/android/com/astraforge/engine/core/NativeSphereWorld.java'),resolve('engine/android/com/astraforge/engine/core/ContactPairTracker.java'),resolve('tests/native_sphere_events_jni.java'),resolve('tests/native_sphere_events_parity.java'),resolve('examples/android/NativeSphereContactExample.java'),resolve('examples/android/NativeContactPairTrackerExample.java')],{stdio:'inherit'});
  execFileSync(java,[`-Djava.library.path=${tmp}`,'-cp',tmp,'NativeSphereEventsJniTest'],{stdio:'inherit'});
  // Differential test the same float inputs and bounded records through C++ and JNI.
  const caseCount=Number(process.env.ASTRA_EVENT_TEST_CASES||80);if(!Number.isInteger(caseCount)||caseCount<1||caseCount>5000)throw Error('ASTRA_EVENT_TEST_CASES must be 1..5000');
  let state=0x12345678;const random=()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)/4294967296;};
  const f=x=>String(Math.fround(x)), tokens=[String(caseCount)],scenarios=[];
  for(let sample=0;sample<caseCount;sample++) {
   const n=1+Math.floor(random()*14),m=Math.floor(random()*6),capacity=[0,1,4,256][sample%4],iterations=1+Math.floor(random()*6);
   scenarios.push({n,m,capacity});
   tokens.push(n,m,capacity,iterations,f(1/120),f(0),f(-2),f(0),f(.5));
   for(let i=0;i<n;i++)tokens.push(f(random()*3-1.5),f(random()*2-.5),f(random()*3-1.5),f(random()*2-1),f(random()*2-1),f(random()*2-1),f(0),f(0),f(0),f(.35+random()*.4),f(.5+random()),f(random()),f(random()));
   const types=Array.from({length:m},()=>Math.floor(random()*3));tokens.push(...types);
   for(const type of types) {const angle=random()*3,half=angle/2;tokens.push(f(random()*3-1.5),f(random()*2-.5),f(random()*3-1.5),f(0),f(Math.sin(half)),f(0),f(Math.cos(half)),f(.3+random()),f(type===0?.3+random():type===2?random():0),f(type===0?.3+random():0));}
   for(let i=0;i<m;i++)tokens.push(f(random()),f(random()));
  }
  const input=join(tmp,'scenarios.txt');writeFileSync(input,tokens.join(' '));
  const native=join(tmp,'parity');execFileSync('g++',['-std=c++17','-O2','-Wall','-Wextra','-Werror','-I',resolve('.'),resolve('tests/native_sphere_events_parity.cpp'),'-o',native],{stdio:'inherit'});
  const cpp=execFileSync(native,[input],{encoding:'utf8',maxBuffer:64*1024*1024}).trim().split('\n').map(x=>x.trim().split(/\s+/).map(Number));
  const j=execFileSync(java,[`-Djava.library.path=${tmp}`,'-cp',tmp,'NativeSphereEventsParity',input],{encoding:'utf8',maxBuffer:64*1024*1024}).trim().split('\n').map(x=>x.trim().split(/\s+/).map(Number));
  if(cpp.length!==caseCount||j.length!==caseCount)throw Error('Wrong parity row count');
  for(let i=0;i<caseCount;i++) {
   const row=cpp[i],{n,m,capacity}=scenarios[i],visits=row[0],count=row[1],total=row[2];
   if(row.length!==j[i].length || row.length!==3+n*13+count*11 || count!==Math.min(total,capacity) || visits<total)throw Error(`Row ${i}: invalid summary/length`);
   for(let k=0;k<row.length;k++)if(!Number.isFinite(row[k])||!Number.isFinite(j[i][k])||Math.abs(row[k]-j[i][k])>2e-5)throw Error(`Row ${i}, field ${k}: ${row[k]} vs ${j[i][k]}`);
   const seen=new Set();
   for(let k=0;k<count;k++) {
    const offset=3+n*13+k*11,[kind,body,other,triangle]=row.slice(offset,offset+4),normal=row.slice(offset+7,offset+10),depth=row[offset+10];
    const key=`${kind}:${body}:${other}`;
    if(!Number.isInteger(body)||!Number.isInteger(other)||body<0||body>=n||other<0||triangle!==-1||
       (kind===0?other<=body||other>=n:kind===1?other>=m:true)||seen.has(key)||depth<0||
       Math.abs(Math.hypot(...normal)-1)>2e-5)throw Error(`Row ${i}, invalid contact ${k}`);
    seen.add(key);
   }
  }
  console.log(`${caseCount} seeded collision scenes match between C++ and host JNI`);

 } else console.log('Sphere event host JNI skipped: configure JDK/SDK');
 console.log('Bounded sphere contact events: unique pairs, normals, truncation and atomic failures OK');
}
finally {rmSync(tmp,{recursive:true,force:true});}
