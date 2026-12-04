import {mkdtempSync,rmSync,existsSync,writeFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {execFileSync} from 'node:child_process';
const tmp=mkdtempSync(join(tmpdir(),'af-world-ray-'));
try {
 const opts=process.env.ASTRA_RAY_SANITIZERS==='1'?['-O1','-g','-fsanitize=address,undefined','-fno-omit-frame-pointer']:['-O2'];
 const flags=['-std=c++17',...opts,'-Wall','-Wextra','-Werror','-pedantic','-I',resolve('.')];
 const demo=join(tmp,'demo');execFileSync('g++',[...flags,resolve('engine/cpp/examples/sphere_world_ray.cpp'),'-o',demo],{stdio:'inherit'});
 const demoOut=execFileSync(demo,[],{encoding:'utf8'});if(demoOut!=='kind=body index=0 distance=2.50 normal=(0.0,1.0,0.0)\n')throw Error('World ray example');
 const test=join(tmp,'test');execFileSync('g++',[...flags,resolve('tests/sphere_world_query.cpp'),'-o',test],{stdio:'inherit'});execFileSync(test,[],{stdio:'inherit'});
 const ncases=Number(process.env.ASTRA_WORLD_RAY_CASES||2000);if(!Number.isInteger(ncases)||ncases<1||ncases>10000)throw Error('ASTRA_WORLD_RAY_CASES must be 1..10000');
 let state=0x9a534f21;const random=()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)/4294967296;};const f=Math.fround;
 const tokens=[ncases],expected=[];
 for(let s=0;s<ncases;s++) {
  const n=1+Math.floor(random()*12),m=Math.floor(random()*8),ignore=random()<.25?Math.floor(random()*n):-1;
  const bodies=Array.from({length:n},()=>({p:[f(random()*8-4),f(random()*8-4),f(random()*8-4)],radius:f(.2+random())}));
  const shapes=Array.from({length:m},()=>{
   const angle=random()*Math.PI*2,type=Math.floor(random()*3);
   return {type,p:[f(random()*8-4),f(random()*8-4),f(random()*8-4)],radius:f(.2+random()),
    half:f(.2+random()),depth:f(.2+random()),qy:f(Math.sin(angle/2)),qw:f(Math.cos(angle/2))};
  });
  const origin=[f(random()*8-4),f(random()*8-4),f(random()*8-4)],target=bodies[Math.floor(random()*n)].p;
  const direction=origin.map((v,i)=>f(target[i]-v+random()*.6-.3)),max=f(2+random()*15),norm=Math.hypot(...direction),unit=direction.map(x=>x/norm);
  tokens.push(n,m,ignore,...origin,...direction,max);
  for(const b of bodies)tokens.push(...b.p,0,0,0,0,0,0,b.radius,1,0,.5);
  for(const a of shapes)tokens.push(a.type,...a.p,0,a.qy,0,a.qw,a.radius,a.type===1?0:a.half,a.type===0?a.depth:0);
  let best=null;
  function consider(a,kind,index) {
   const type=kind===0?1:a.type,qn=kind===0?1:Math.hypot(a.qy,a.qw),qy=kind===0?0:a.qy/qn,qw=kind===0?1:a.qw/qn;
   const cos=1-2*qy*qy,sin=2*qy*qw;
   const world=origin.map((x,i)=>x-a.p[i]);
   const o=[cos*world[0]-sin*world[2],world[1],sin*world[0]+cos*world[2]];
   const d=[cos*unit[0]-sin*unit[2],unit[1],sin*unit[0]+cos*unit[2]];
   let nearest=Infinity,normal=null;
   function candidate(t,n) {if(t>=0 && t<=max && t<nearest){nearest=t;normal=n;}}
   function sphere(center,r,accept) {
    const v=o.map((x,i)=>x-center[i]),b=v.reduce((sum,x,i)=>sum+x*d[i],0),discriminant=r*r-(v.reduce((sum,x)=>sum+x*x,0)-b*b);
    if(discriminant<0)return;
    const root=Math.sqrt(discriminant);
    for(const t of [-b-root,-b+root])if(t>=0 && accept(t))candidate(t,o.map((x,i)=>(x+d[i]*t-center[i])/r));
   }
   if(type===1) sphere([0,0,0],a.radius,()=>true);
   else if(type===0) {
    const sizes=[a.radius,a.half,a.depth];let near=-Infinity,far=Infinity,nearN=null,farN=null,miss=false;
    for(let k=0;k<3;k++) {
     if(Math.abs(d[k])<1e-15){if(o[k]<-sizes[k]||o[k]>sizes[k])miss=true;continue;}
     let lo=(-sizes[k]-o[k])/d[k],hi=(sizes[k]-o[k])/d[k],loN=[0,0,0],hiN=[0,0,0];loN[k]=-1;hiN[k]=1;
     if(lo>hi){[lo,hi]=[hi,lo];[loN,hiN]=[hiN,loN];}
     if(lo>near){near=lo;nearN=loN;}if(hi<far){far=hi;farN=hiN;}if(near>far)miss=true;
    }
    if(!miss) {if(near>=0)candidate(near,nearN);else candidate(far,farN);}
   } else {
    const aa=d[0]*d[0]+d[2]*d[2],bb=o[0]*d[0]+o[2]*d[2],cc=o[0]*o[0]+o[2]*o[2]-a.radius*a.radius,disc=bb*bb-aa*cc;
    if(aa>1e-30 && disc>=0)for(const t of [(-bb-Math.sqrt(disc))/aa,(-bb+Math.sqrt(disc))/aa]) {
     const y=o[1]+t*d[1];if(y>=-a.half&&y<=a.half)candidate(t,[(o[0]+t*d[0])/a.radius,0,(o[2]+t*d[2])/a.radius]);
    }
    for(const sign of [-1,1])sphere([0,sign*a.half,0],a.radius,t=>sign*(o[1]+t*d[1])>=a.half);
   }
   if(!normal || (best&&nearest>=best.distance))return;
   const point=origin.map((x,i)=>x+unit[i]*nearest),worldNormal=[cos*normal[0]+sin*normal[2],normal[1],-sin*normal[0]+cos*normal[2]],nn=Math.hypot(...worldNormal);
   best={kind,index,distance:nearest,point,normal:worldNormal.map(x=>x/nn)};
  }
  for(let i=0;i<n;i++)if(i!==ignore)consider(bodies[i],0,i);
  for(let i=0;i<m;i++)consider(shapes[i],1,i);
  expected.push(best);
 }
 const input=join(tmp,'cases.txt');writeFileSync(input,tokens.join(' '));
 const exe=join(tmp,'parity');execFileSync('g++',[...flags,resolve('tests/sphere_world_query_parity.cpp'),'-o',exe],{stdio:'inherit'});
 const parse=output=>output.trim().split('\n').map(x=>x.trim().split(/\s+/).map(Number));
 const native=parse(execFileSync(exe,[input],{encoding:'utf8',maxBuffer:32*1024*1024}));
 if(native.length!==ncases)throw Error('Wrong ray result count');
 for(let i=0;i<ncases;i++) {
  const row=native[i],want=expected[i];
  if(!want){if(row.length!==1||row[0]!==0)throw Error(`Oracle miss ${i}: ${row}`);continue;}
  const values=[1,want.kind,want.index,-1,want.distance,...want.point,...want.normal];
  if(row.length!==values.length)throw Error(`Oracle row length ${i}`);
  for(let j=0;j<row.length;j++)if(!Number.isFinite(row[j])||Math.abs(row[j]-values[j])>1e-4)throw Error(`Oracle ${i}:${j}: ${row[j]} vs ${values[j]}`);
 }
 const java=process.env.JAVA_BIN||'/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java',ecj=process.env.ECJ_JAR||'/tmp/android-sdk/ecj.jar',android=process.env.ANDROID_JAR||'/tmp/android-sdk/platforms/android-34/android.jar',jni=process.env.JNI_INCLUDE_DIR||'/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/include';
 if([java,ecj,android,join(jni,'jni.h'),join(jni,'linux/jni_md.h')].every(existsSync)) {
  execFileSync('g++',['-std=c++17','-shared','-fPIC','-O2','-Wall','-Wextra','-Werror','-I',jni,'-I',join(jni,'linux'),resolve('engine/native/android_sphere_world_jni.cpp'),'-o',join(tmp,'libastracore.so')],{stdio:'inherit'});
  execFileSync(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-d',tmp,resolve('engine/android/com/astraforge/engine/core/NativeSphereWorld.java'),resolve('tests/sphere_world_query_jni.java'),resolve('examples/android/NativeSphereWorldRayExample.java')],{stdio:'inherit'});
  const j=parse(execFileSync(java,[`-Djava.library.path=${tmp}`,'-cp',tmp,'SphereWorldQueryJniTest',input],{encoding:'utf8',maxBuffer:32*1024*1024}));
  if(j.length!==native.length)throw Error('Wrong JNI result count');
  for(let i=0;i<ncases;i++) {if(native[i].length!==j[i].length)throw Error(`JNI result length ${i}`);for(let k=0;k<native[i].length;k++)if(!Number.isFinite(j[i][k])||Math.abs(native[i][k]-j[i][k])>2e-5)throw Error(`JNI mismatch ${i}:${k}`);}
  console.log(`${ncases} world rays match C++, host JNI and analytic primitive oracle`);
 } else console.log('World ray host JNI skipped: configure JDK/SDK and JNI headers');
 console.log('Sphere-world ray query: nearest, tie, ignore, mesh and atomic error handling OK');
} finally {rmSync(tmp,{recursive:true,force:true});}
