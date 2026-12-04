#include "engine/native/script_runtime.hpp"
#include <cassert>
#include <cstring>
#include <cmath>
#include <memory>
using namespace astra_script;
static Status load(Script& s,const char* source,Limits lim={}){return s.load(source,std::strlen(source),lim);}
int main(){
 Script s;Transform t{1,2,3};
 const char embeddedNul[]={'f','u','n','c','t','i','o','n',0,'x'};
 const char overlong[]={(char)0xc0,(char)0xaf},surrogate[]={(char)0xed,(char)0xa0,(char)0x80};
 const char truncated[]={(char)0xf0,(char)0x9f,(char)0x98};
 assert(s.load(embeddedNul,sizeof(embeddedNul))==Status::InvalidInput);
 assert(s.load(overlong,sizeof(overlong))==Status::InvalidInput);
 assert(s.load(surrogate,sizeof(surrogate))==Status::InvalidInput);
 assert(s.load(truncated,sizeof(truncated))==Status::InvalidInput);
 assert(load(s,"// UTF-8: Привет 🌍\nfunction update(dt,self){}")==Status::Ok);
 const char* raw="function update(dt,self){self.z+=1;}";size_t rawLength=std::strlen(raw);
 std::unique_ptr<char[]> exact(new char[rawLength]);std::memcpy(exact.get(),raw,rawLength);
 assert(s.load(exact.get(),rawLength)==Status::Ok);
 Script unready;assert(unready.tick(.1,t)==Status::NotReady);
 assert(load(s,"let calls=0; function update(dt,self){ calls++; self.x += dt*2; self.y += calls; }")==Status::Ok);
 assert(s.tick(.25,t)==Status::Ok&&std::abs(t.x-1.5)<1e-9&&t.y==3);
 assert(s.tick(.25,t)==Status::Ok&&t.x==2&&t.y==5);
 assert(s.tick(1,t)==Status::InvalidInput&&t.x==2);
 assert(load(s,"function update(dt,self){self.x=99;throw new Error('no');}")==Status::Ok);
 assert(s.tick(.1,t)==Status::ScriptError&&t.x==2&&s.tick(.1,t)==Status::NotReady);
 assert(load(s,"function update(dt,self){self.x=Infinity;}")==Status::Ok);assert(s.tick(.1,t)==Status::ScriptError&&t.x==2);
 assert(load(s,"function update(dt,self){self.x='4';}")==Status::Ok);assert(s.tick(.1,t)==Status::ScriptError&&t.x==2);
 assert(load(s,"function update(dt,self){while(true){};}",{8*1024*1024,2})==Status::Ok);
 assert(s.tick(.1,t)==Status::Interrupted&&t.x==2);
 assert(load(s,"while(true){}",{8*1024*1024,2})==Status::Interrupted);
 assert(load(s,"function update(dt,self){Object.defineProperty(self,'x',{get(){while(true){}}});}",{8*1024*1024,2})==Status::Ok);
 assert(s.tick(.1,t)==Status::Interrupted&&t.x==2);
 assert(load(s,"function update(dt,self){let a=[];while(true)a.push(new Array(10000).fill(123));}",{1024*1024,1000})==Status::Ok);
 Status memory=s.tick(.1,t);assert((memory==Status::ScriptError||memory==Status::Interrupted)&&t.x==2);
 assert(load(s,"function update(dt,self){if(typeof std!=='undefined'||typeof os!=='undefined'||typeof require!=='undefined'||typeof fetch!=='undefined')throw 1;self.z+=1;}")==Status::Ok);
 assert(s.tick(.1,t)==Status::Ok&&t.z==4);
 assert(load(s,"async function update(dt,self){self.x=88;await 1;self.x=99;}")==Status::Ok);
 assert(s.tick(.1,t)==Status::ScriptError&&t.x==2);
 assert(load(s,"Promise.resolve().then(()=>{});function update(){}")==Status::ScriptError);
 assert(load(s,"Object.defineProperty(globalThis,'update',{get(){Promise.resolve().then(()=>{});return function(){};}})")==Status::ScriptError);
 assert(load(s,"function update(dt,self){try{while(true){}}catch(e){self.x=7;}}",{8*1024*1024,2})==Status::Ok);
 assert(s.tick(.1,t)==Status::Interrupted&&t.x==2);
 assert(load(s,"let a=1;")==Status::ScriptError);
 assert(load(s,"function update(dt,self){")==Status::ScriptError);
 assert(load(s,"function update(dt,self){}",{16,2})==Status::InvalidInput);
 assert(load(s,"function update(dt,self){self.x+=1;}")==Status::Ok&&s.tick(.1,t)==Status::Ok&&t.x==3);
 // Rotation and scale are local XYZ vectors, and all nine components commit atomically.
 Transform full{1,2,3,10,20,30,1,2,3};
 assert(load(s,"function update(dt,self){self.x+=1;self.rotation.y+=15;self.scale.z=4;}")==Status::Ok);
 assert(s.tick(.1,full)==Status::Ok && full.x==2 && full.ry==35 && full.sz==4);
 assert(s.tick(.1,full)==Status::Ok && full.x==3 && full.ry==50 && full.sz==4);
 assert(load(s,"function update(dt,self){self.x=99;self.rotation.x=36001;}")==Status::Ok);
 assert(s.tick(.1,full)==Status::ScriptError && full.x==3 && full.rx==10 && full.ry==50 && full.sz==4);
 assert(load(s,"function update(dt,self){self.x=99;self.scale.y=0;}")==Status::Ok);
 assert(s.tick(.1,full)==Status::ScriptError && full.x==3 && full.sy==2);
 assert(load(s,"function update(dt,self){self.rotation=null;}")==Status::Ok);
 assert(s.tick(.1,full)==Status::ScriptError && full.ry==50);
 assert(load(s,"function update(dt,self){self.scale={x:1,y:'1',z:1};}")==Status::Ok);
 assert(s.tick(.1,full)==Status::ScriptError && full.sy==2);
 assert(load(s,"function update(dt,self){Object.defineProperty(self.rotation,'x',{get(){while(true){}}});}",{8*1024*1024,2})==Status::Ok);
 assert(s.tick(.1,full)==Status::Interrupted && full.x==3 && full.rx==10);
 assert(load(s,"function update(dt,self){Object.defineProperty(self.scale,'x',{get(){Promise.resolve().then(()=>{});return 1;}});}")==Status::Ok);
 assert(s.tick(.1,full)==Status::ScriptError && full.sx==1);
 assert(load(s,"function update(dt,self){self.rotation={x:-36000,y:36000,z:0};self.scale={x:0.01,y:100,z:1};}")==Status::Ok);
 assert(s.tick(.1,full)==Status::Ok && full.rx==-36000 && full.ry==36000 && full.sx==.01 && full.sy==100);
 full.sx=(double).01f;assert(s.tick(.1,full)==Status::Ok); // a valid float minimum round-trips
 full.sy=0;assert(s.tick(.1,full)==Status::InvalidInput); // caller state not mutated
}
