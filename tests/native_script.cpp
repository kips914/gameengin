#include "engine/native/script_runtime.hpp"
#include "engine/native/project_animation.hpp"
#include <cassert>
#include <cstdio>
#include <initializer_list>
#include <cstring>
#include <cmath>
#include <memory>
#include <limits>
#include <random>
using namespace astra_script;
static Status load(Script& s,const char* source,Limits lim={}){return s.load(source,std::strlen(source),lim);}
struct MockRay {int calls=0;int status=1;int bodyCalls=0;int node=3,index=4;bool badFilter=false;};
static int mockRay(void* ptr,const double ray[7],int ignore,RayHit& hit) {
 auto& mock=*static_cast<MockRay*>(ptr);mock.calls++;
 if(ignore==3 || ray[6]==0)return 0;
 if(mock.status!=1)return mock.status;
 hit.kind=1;hit.index=mock.index;hit.nodeIndex=mock.node;hit.distance=2;hit.point[0]=ray[0]+2;hit.point[1]=ray[1];hit.point[2]=ray[2];hit.normal[0]=-1;return 1;
}
static int mockFiltered(void* ptr,const double ray[7],int ignore,int mask,RayHit& hit) {
 int result=mockRay(ptr,ray,ignore,hit);
 if(result==1 && mask==1 && !static_cast<MockRay*>(ptr)->badFilter)hit.kind=0;
 return result;
}
static bool mockBody(void* ptr,int index,BodyView& out) {
 auto& mock=*static_cast<MockRay*>(ptr);mock.bodyCalls++;if(index!=0)return false;
 out.position[0]=3;out.position[1]=4;out.position[2]=5;out.velocity[0]=6;out.velocity[1]=-7;out.velocity[2]=8;out.radius=mock.status==2?0:.5;out.nodeIndex=mock.status==3?-1:2;return true;
}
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
 assert(load(s,"function update(dt,self){if(self.astra.version!==1||self.astra.nodeIndex!==-1||self.astra.elapsedSeconds!==null||!Object.isFrozen(self.astra))throw 1;}")==Status::Ok);
 assert(s.tick(0,t)==Status::Ok);
 FrameInfo info{17,.5,true};assert(load(s,"function update(dt,self){if(self.astra.version!==1||self.astra.nodeIndex!==17||self.astra.elapsedSeconds!==.5)throw 1;}")==Status::Ok);
 assert(s.tick(.1,t,nullptr,nullptr,&info)==Status::Ok);
 info.nodeIndex=256;assert(s.tick(.1,t,nullptr,nullptr,&info)==Status::InvalidInput);info.nodeIndex=17;
 info.elapsedSeconds=std::numeric_limits<double>::infinity();assert(s.tick(.1,t,nullptr,nullptr,&info)==Status::InvalidInput);
 assert(load(s,"'use strict';function update(dt,self){self.x=99;self.astra.nodeIndex=1;}")==Status::Ok);
 assert(s.tick(.1,t)==Status::ScriptError && t.x==1);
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
 // Synchronous optional host query: strict inputs, quota, no world, and rollback.
 Transform queryTransform{};MockRay mock;Raycaster world{&mock,mockRay};
 assert(load(s,"function update(dt,self){let h=self.raycast(1,2,3,1,0,0,10);if(h.kind!==1||h.index!==4||h.nodeIndex!==3||h.distance!==2||h.point.x!==3||h.normal.x!==-1)throw 1;self.x=h.distance;}")==Status::Ok);
 assert(s.tick(.1,queryTransform,&world)==Status::Ok && queryTransform.x==2 && mock.calls==1);
 assert(load(s,"function update(dt,self){if(self.raycast(0,0,0,1,0,0,10,3)!==null)throw 1;}")==Status::Ok);
 assert(s.tick(.1,queryTransform,&world)==Status::Ok && mock.calls==2);
 assert(load(s,"function update(dt,self){if(self.raycast(0,0,0,1,0,0,10)!==null)throw 1;}")==Status::Ok);
 assert(s.tick(.1,queryTransform)==Status::Ok && mock.calls==2);
 for(const char* expr:{"self.raycast(0,0,0,0,0,0,10)","self.raycast(0,0,0,1,0,0,-1)","self.raycast('0',0,0,1,0,0,10)","self.raycast(0,0,0,1,0,0,10,1.5)","self.raycast(0,0,0,1,0,0,10,128)"}) {
  char source[256];std::snprintf(source,sizeof(source),"function update(dt,self){self.x=99;%s;}",expr);
  assert(load(s,source)==Status::Ok);assert(s.tick(.1,queryTransform,&world)==Status::ScriptError && queryTransform.x==2 && mock.calls==2);
 }
 assert(load(s,"function update(dt,self){self.x=99;for(let i=0;i<17;i++)self.raycast(0,0,0,1,0,0,10);}")==Status::Ok);
 assert(s.tick(.1,queryTransform,&world)==Status::ScriptError && queryTransform.x==2 && mock.calls==18);
 assert(load(s,"let saved;function update(dt,self){if(saved)saved(0,0,0,1,0,0,10);saved=self.raycast;}")==Status::Ok);
 assert(s.tick(.1,queryTransform,&world)==Status::Ok && s.tick(.1,queryTransform,&world)==Status::Ok && mock.calls==19);
 mock.status=-1;assert(load(s,"function update(dt,self){self.x=99;self.raycast(0,0,0,1,0,0,10);}")==Status::Ok);
 assert(s.tick(.1,queryTransform,&world)==Status::ScriptError && queryTransform.x==2);
 // Body views are copies. Mutating JS values cannot alter the world or a later read.
 Raycaster bodyWorld{&mock,mockRay,1,mockBody};
 assert(load(s,"function update(dt,self){if(self.bodyCount!==1)throw 1;let b=self.body(0);if(b.index!==0||b.radius!==.5||b.position.x!==3||b.velocity.y!==-7)throw 2;b.position.x=99;b.velocity.y=99;if(self.body(0).position.x!==3||self.body(0).velocity.y!==-7||self.body(1)!==null)throw 3;self.y=b.radius;}")==Status::Ok);
 assert(s.tick(.1,queryTransform,&bodyWorld)==Status::Ok && queryTransform.y==.5 && mock.bodyCalls==3);
 assert(load(s,"function update(dt,self){if(self.bodyCount!==0||self.body(0)!==null)throw 1;}")==Status::Ok);
 assert(s.tick(.1,queryTransform)==Status::Ok && mock.bodyCalls==3);
 for(const char* expr:{"self.body(-1)","self.body(128)","self.body(1.5)","self.body('0')","self.body()"}) {
  char source[256];std::snprintf(source,sizeof(source),"function update(dt,self){self.y=99;%s;}",expr);
  assert(load(s,source)==Status::Ok);assert(s.tick(.1,queryTransform,&bodyWorld)==Status::ScriptError && queryTransform.y==.5 && mock.bodyCalls==3);
 }
 assert(load(s,"function update(dt,self){self.y=99;for(let i=0;i<17;i++)self.body(0);}")==Status::Ok);
 assert(s.tick(.1,queryTransform,&bodyWorld)==Status::ScriptError && queryTransform.y==.5 && mock.bodyCalls==19);
 Raycaster invalidHost{&mock,mockRay,1,nullptr};assert(load(s,"function update(){}")==Status::Ok);
 assert(s.tick(.1,queryTransform,&invalidHost)==Status::InvalidInput && queryTransform.y==.5);
 mock.status=2;assert(load(s,"function update(dt,self){self.y=99;self.body(0);}")==Status::Ok);
 assert(s.tick(.1,queryTransform,&bodyWorld)==Status::ScriptError && queryTransform.y==.5);mock.status=1;
 assert(load(s,"function update(dt,self){for(let i=0;i<16;i++)try{self.body('bad')}catch(e){};let caught=false;try{self.body(0)}catch(e){caught=true}if(!caught)throw 1;}")==Status::Ok);
 assert(s.tick(.1,queryTransform,&bodyWorld)==Status::Ok);assert(s.tick(.1,queryTransform,&bodyWorld)==Status::Ok);
 assert(load(s,"let saved;function update(dt,self){let f=saved||self.bodyForNode;saved=self.bodyForNode;let b=f(2);if(b===null||b.index!==0||b.nodeIndex!==2||f(1)!==null)throw 1;self.y=b.nodeIndex;}")==Status::Ok);
 assert(s.tick(.1,queryTransform,&bodyWorld)==Status::Ok && queryTransform.y==2);
 assert(s.tick(.1,queryTransform,&bodyWorld)==Status::Ok && queryTransform.y==2);
 mock.status=3;assert(load(s,"function update(dt,self){if(self.body(0).nodeIndex!==-1||self.bodyForNode(2)!==null)throw 1;}")==Status::Ok);
 assert(s.tick(.1,queryTransform,&bodyWorld)==Status::Ok);mock.status=1;
 for(const char* expr:{"self.bodyForNode(-1)","self.bodyForNode(256)","self.bodyForNode(1.5)","self.bodyForNode('2')","self.bodyForNode()","self.bodyForNode(2,3)"}) {
  char source[256];std::snprintf(source,sizeof(source),"function update(dt,self){self.y=99;%s;}",expr);
  assert(load(s,source)==Status::Ok);assert(s.tick(.1,queryTransform,&bodyWorld)==Status::ScriptError && queryTransform.y==2);
 }
 assert(load(s,"function update(dt,self){for(let i=0;i<8;i++){self.body(0);self.bodyForNode(2)}self.bodyForNode(2);}")==Status::Ok);
 assert(s.tick(.1,queryTransform,&bodyWorld)==Status::ScriptError && queryTransform.y==2);
 assert(load(s,"function update(dt,self){if(self.bodyForNode(2)!==null)throw 1;}")==Status::Ok);assert(s.tick(.1,queryTransform)==Status::Ok);
 mock.node=-1;assert(load(s,"function update(dt,self){if(self.raycast(1,2,3,1,0,0,10).nodeIndex!==-1)throw 1;}")==Status::Ok);
 assert(s.tick(.1,queryTransform,&world)==Status::Ok);
 for(int invalidNode:{-2,256}) {mock.node=invalidNode;assert(load(s,"function update(dt,self){self.x=99;self.raycast(1,2,3,1,0,0,10);}")==Status::Ok);
  assert(s.tick(.1,queryTransform,&world)==Status::ScriptError && queryTransform.x==2);}
 mock.node=3;
 for(int invalidIndex:{-1,128}) {mock.index=invalidIndex;assert(load(s,"function update(dt,self){self.x=99;self.raycast(1,2,3,1,0,0,10);}")==Status::Ok);
  assert(s.tick(.1,queryTransform,&world)==Status::ScriptError && queryTransform.x==2);}
 mock.index=4;Raycaster filteredWorld{&mock,mockRay,1,mockBody,mockFiltered};
 assert(load(s,"function update(dt,self){if(self.raycast(0,0,0,1,0,0,10,-1,1).kind!==0||self.raycast(0,0,0,1,0,0,10,-1,2).kind!==1||self.raycast(0,0,0,1,0,0,10,-1,3).kind!==1)throw 1;}")==Status::Ok);
 assert(s.tick(.1,queryTransform,&filteredWorld)==Status::Ok);
 assert(load(s,"function update(dt,self){if(self.raycast(0,0,0,1,0,0,10,-1,2)!==null)throw 1;}")==Status::Ok);assert(s.tick(.1,queryTransform)==Status::Ok);
 assert(load(s,"function update(dt,self){self.x=99;self.raycast(0,0,0,1,0,0,10,-1,1);}")==Status::Ok);
 assert(s.tick(.1,queryTransform,&world)==Status::ScriptError && queryTransform.x==2); // legacy host cannot silently ignore filter
 mock.badFilter=true;assert(load(s,"function update(dt,self){self.x=99;self.raycast(0,0,0,1,0,0,10,-1,1);}")==Status::Ok);
 assert(s.tick(.1,queryTransform,&filteredWorld)==Status::ScriptError && queryTransform.x==2);mock.badFilter=false;
 for(const char* expr:{"self.raycast(0,0,0,1,0,0,10,-1,0)","self.raycast(0,0,0,1,0,0,10,-1,4)","self.raycast(0,0,0,1,0,0,10,-1,1.5)","self.raycast(0,0,0,1,0,0,10,-1,'1')","self.raycast(0,0,0,1,0,0,10,undefined,1)","self.raycast(0,0,0,1,0,0,10,-1,1,1)"}) {
  char source[256];std::snprintf(source,sizeof(source),"function update(dt,self){self.x=99;%s;}",expr);
  assert(load(s,source)==Status::Ok);int calls=mock.calls;
  assert(s.tick(.1,queryTransform,&filteredWorld)==Status::ScriptError && queryTransform.x==2 && mock.calls==calls);
 }
 assert(load(s,"function update(dt,self){for(let i=0;i<16;i++)self.raycast(0,0,0,1,0,0,10,-1,i%2+1);self.raycast(0,0,0,1,0,0,10);}")==Status::Ok);
 assert(s.tick(.1,queryTransform,&filteredWorld)==Status::ScriptError);
 // Parent conversions are detached, bounded, and use the snapshot of each tick.
 float parent[]={0,2,0,0, -3,0,0,0, 0,0,4,0, 10,-5,2,1};
 assert(load(s,"let saved;function update(dt,self){let p=self.parentToWorld(1,2,3),f=saved||self.worldToParent;saved=self.worldToParent;let q=f(p.x,p.y,p.z);if(Math.abs(q.x-1)>1e-9||Math.abs(q.y-2)>1e-9||Math.abs(q.z-3)>1e-9)throw 1;p.x=999;if(self.parentToWorld(1,2,3).x===999)throw 2;self.x=q.x;}")==Status::Ok);
 assert(s.tick(.1,queryTransform,nullptr,parent)==Status::Ok && queryTransform.x==1);
 parent[12]=20;assert(s.tick(.1,queryTransform,nullptr,parent)==Status::Ok && queryTransform.x==1);
 assert(load(s,"function update(dt,self){let q=self.worldToParent(1,2,3),p=self.parentToWorld(1,2,3);if(q.x!==1||q.y!==2||q.z!==3||p.x!==1||p.y!==2||p.z!==3)throw 1;}")==Status::Ok);
 assert(s.tick(.1,queryTransform)==Status::Ok);
 for(const char* expr:{"self.worldToParent()","self.worldToParent(1,2,3,4)","self.worldToParent('1',2,3)","self.worldToParent(NaN,0,0)","self.parentToWorld(Infinity,0,0)","self.parentToWorld(1e10,0,0)"}) {
  char source[256];std::snprintf(source,sizeof(source),"function update(dt,self){self.x=99;%s;}",expr);
  assert(load(s,source)==Status::Ok);assert(s.tick(.1,queryTransform,nullptr,parent)==Status::ScriptError && queryTransform.x==1);
 }
 assert(load(s,"function update(dt,self){for(let i=0;i<8;i++){self.worldToParent(0,0,0);self.parentToWorld(0,0,0)}self.worldToParent(0,0,0);}")==Status::Ok);
 assert(s.tick(.1,queryTransform,nullptr,parent)==Status::ScriptError && queryTransform.x==1);
 assert(load(s,"function update(dt,self){let calls=0,o={valueOf(){calls++;return 1;}};for(let i=0;i<16;i++)try{self.worldToParent(o,0,0)}catch(e){}let limited=false;try{self.parentToWorld(0,0,0)}catch(e){limited=true}if(calls!==0||!limited)throw 1;}")==Status::Ok);
 assert(s.tick(.1,queryTransform,nullptr,parent)==Status::Ok && s.tick(.1,queryTransform,nullptr,parent)==Status::Ok);
 assert(load(s,"function update(dt,self){let p=self.worldToParent(1e9,-1e9,0);if(p.x!==1e9||p.y!==-1e9)throw 1;}")==Status::Ok);
 assert(s.tick(.1,queryTransform)==Status::Ok);
 float singular[]={1,0,0,0,0,0,0,0,0,0,1,0,0,0,0,1};
 assert(load(s,"function update(dt,self){self.x=99;self.worldToParent(0,0,0);}")==Status::Ok);
 assert(s.tick(.1,queryTransform,nullptr,singular)==Status::ScriptError && queryTransform.x==1);
 float projective[]={1,0,0,1,0,1,0,0,0,0,1,0,0,0,0,1};
 assert(load(s,"function update(dt,self){self.parentToWorld(0,0,0);}")==Status::Ok);
 assert(s.tick(.1,queryTransform,nullptr,projective)==Status::ScriptError);
 assert(load(s,"function update(dt,self){self.parentToWorld(1e9,0,0);}")==Status::Ok);
 assert(s.tick(.1,queryTransform,nullptr,parent)==Status::ScriptError);
 // Random rotated nonuniform ancestors produce shear; compare both directions
 // against independent matrix multiplication, not just a round-trip.
 assert(load(s,"function update(dt,self){let p=self.parentToWorld(1,2,3),q=self.worldToParent(p.x,p.y,p.z);if(Math.abs(q.x-1)>1e-7||Math.abs(q.y-2)>1e-7||Math.abs(q.z-3)>1e-7)throw 1;self.x=p.x;self.y=p.y;self.z=p.z;}")==Status::Ok);
 std::mt19937 rng(360);std::uniform_real_distribution<float> angle(-180,180),scale(.1f,5),position(-10,10);
 for(int k=0;k<3000;k++) {
  AstraAnimationNode a{},b{};a.parent=-1;b.parent=0;
  for(int j=0;j<3;j++){a.position[j]=position(rng);b.position[j]=position(rng);a.rotation[j]=angle(rng);b.rotation[j]=angle(rng);a.scale[j]=scale(rng);b.scale[j]=scale(rng);}
  float first[16],frame[16];astraAnimateNode(a,0,nullptr,first);astraAnimateNode(b,0,first,frame);
  assert(s.tick(.1,queryTransform,nullptr,frame)==Status::Ok);
  assert(std::abs(queryTransform.x-(frame[0]+2.*frame[4]+3.*frame[8]+frame[12]))<1e-8);
  assert(std::abs(queryTransform.y-(frame[1]+2.*frame[5]+3.*frame[9]+frame[13]))<1e-8);
  assert(std::abs(queryTransform.z-(frame[2]+2.*frame[6]+3.*frame[10]+frame[14]))<1e-8);
 }
}
