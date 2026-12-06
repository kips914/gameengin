#include "engine/native/scene_runtime.hpp"
#include <cassert>
#include <cmath>
#include <cstring>
#include <limits>
#include <string>
using namespace astra_scene;
static AstraAnimationNode node(int parent,float x=0) {return {parent,{x,0,0},{0,0,0},{1,1,1},0,false,0,nullptr};}
static Status add(Runtime& scene,int i,const char* text,astra_script::Status& detail,astra_script::Limits limits={}) {
    return scene.addScript(i,text,std::strlen(text),detail,limits);
}
int main(){
 Runtime scene;int i=-1;astra_script::Status detail=astra_script::Status::NotReady;
 auto root=node(-1,1),child=node(0,2),bad=node(2);
 assert(scene.addNode(bad,i)==Status::InvalidInput);
 assert(scene.addNode(root,i)==Status::Ok&&i==0);assert(scene.addNode(child,i)==Status::Ok&&i==1);
 assert(add(scene,0,"function update(dt,self){if(self.astra.version!==1||self.astra.nodeIndex!==0||Math.abs(self.astra.elapsedSeconds-dt-self.x/2+.5)>1e-9)throw 1;self.x+=2*dt;}",detail)==Status::Ok);
 assert(add(scene,0,"function update(){}",detail)==Status::InvalidInput);
 assert(add(scene,1,"function update(dt,self){self.x=999;throw Error('bad');}",detail)==Status::Ok);
 assert(scene.start()==Status::Ok);float m[16];assert(scene.matrix(1,m)&&m[12]==3);
 assert(scene.addNode(child,i)==Status::InvalidState && scene.start()==Status::InvalidState);
 assert(scene.tick(.25)==Status::Ok && scene.matrix(0,m) && m[12]==1.5f);
 assert(scene.matrix(1,m) && m[12]==3.5f);
 ScriptResult result;assert(scene.scriptResult(1,result)&&result.node==1&&!result.enabled&&result.status==astra_script::Status::ScriptError);
 assert(scene.tick(std::numeric_limits<double>::infinity())==Status::InvalidInput && scene.elapsed()==.25);
 assert(scene.tick(.25)==Status::Ok&&scene.matrix(1,m)&&m[12]==4);
 // Scripts see the same pre-script parent snapshot, independent of execution order.
 Runtime parentFrame;assert(parentFrame.addNode(root,i)==Status::Ok && parentFrame.addNode(child,i)==Status::Ok);
 assert(add(parentFrame,0,"function update(dt,self){self.x+=1;}",detail)==Status::Ok);
 assert(add(parentFrame,1,"let saved;function update(dt,self){let f=saved||self.worldToParent;saved=self.worldToParent;let p=f(10,0,0);self.x=p.x;}",detail)==Status::Ok);
 assert(parentFrame.start()==Status::Ok && parentFrame.tick(.1)==Status::Ok && parentFrame.matrix(1,m) && m[12]==11);
 assert(parentFrame.tick(.1)==Status::Ok && parentFrame.matrix(1,m) && m[12]==11);
 assert(parentFrame.scriptResult(1,result)&&result.enabled);
 Runtime interrupted;assert(interrupted.addNode(root,i)==Status::Ok);
 assert(add(interrupted,0,"function update(dt,self){while(true){}}",detail,{8*1024*1024,2})==Status::Ok);
 assert(interrupted.start()==Status::Ok&&interrupted.tick(.1)==Status::Ok);
 assert(interrupted.scriptResult(0,result)&&!result.enabled&&result.status==astra_script::Status::Interrupted);
 assert(interrupted.matrix(0,m)&&m[12]==1);
 Runtime extreme;auto large=node(-1);large.scale[0]=large.scale[1]=large.scale[2]=100;
 assert(extreme.addNode(large,i)==Status::Ok);large.parent=0;assert(extreme.addNode(large,i)==Status::Ok);
 assert(add(extreme,1,"function update(dt,self){self.x=1e9;}",detail)==Status::Ok);
 assert(extreme.start()==Status::Ok&&extreme.tick(.1)==Status::Ok);
 assert(extreme.scriptResult(0,result)&&!result.enabled&&result.status==astra_script::Status::ScriptError);
 assert(extreme.matrix(1,m)&&m[12]==0);
 // Local rotation/scale update affects descendants, and a failed hierarchy rolls
 // back the entire transform, not only position.
 Runtime transforms;auto parent=node(-1,1),leaf=node(0,2);
 assert(transforms.addNode(parent,i)==Status::Ok && transforms.addNode(leaf,i)==Status::Ok);
 assert(add(transforms,0,"function update(dt,self){self.x=5;self.rotation.z=90;self.scale.x=2;}",detail)==Status::Ok);
 assert(transforms.start()==Status::Ok && transforms.tick(.1)==Status::Ok);
 assert(transforms.matrix(1,m)&&std::abs(m[12]-5)<1e-5&&std::abs(m[13]-4)<1e-5);
 Runtime rollback;
 for(int k=0;k<5;k++){auto a=node(k-1);if(k)for(float& x:a.scale)x=100;assert(rollback.addNode(a,i)==Status::Ok);}
 assert(add(rollback,0,"function update(dt,self){self.x=42;self.rotation.z=40;self.scale.x=100;self.scale.y=100;self.scale.z=100;}",detail)==Status::Ok);
 assert(rollback.start()==Status::Ok && rollback.tick(.1)==Status::Ok);
 assert(rollback.scriptResult(0,result)&&!result.enabled&&result.status==astra_script::Status::ScriptError);
 assert(rollback.matrix(0,m)&&m[12]==0&&m[0]==1&&m[5]==1&&m[10]==1);
 assert(rollback.matrix(4,m)&&m[0]==1e8f&&m[5]==1e8f&&m[10]==1e8f);
 Runtime minimumScale;auto minimum=node(-1);for(float& x:minimum.scale)x=.01f;
 assert(minimumScale.addNode(minimum,i)==Status::Ok&&add(minimumScale,0,"function update(){}",detail)==Status::Ok);
 assert(minimumScale.start()==Status::Ok&&minimumScale.tick(.1)==Status::Ok);
 assert(minimumScale.scriptResult(0,result)&&result.enabled);
 Runtime animation;AstraAnimationKey keys[]={{0,{0,0,0},{0,0,0},{1,1,1}},{1,{2,0,0},{0,0,0},{1,1,1}}};
 auto animated=node(-1);animated.duration=1;animated.keyCount=2;animated.keys=keys;
 assert(animation.addNode(animated,i)==Status::Ok);assert(add(animation,0,"function update(){}",detail)==Status::InvalidInput);
 keys[1].position[0]=100; // runtime owns an immutable copy
 assert(animation.start()==Status::Ok&&animation.tick(.25)==Status::Ok&&animation.matrix(0,m)&&std::abs(m[12]-.5)<1e-6);
 // A frame that would overflow the hierarchy fails before advancing time or scripts.
 Runtime unstable;AstraAnimationKey growth[]={{0,{0,0,0},{0,0,0},{1,1,1}},{1,{0,0,0},{0,0,0},{100,100,100}}};
 for(int k=0;k<5;k++){auto a=node(k-1);a.duration=1;a.keyCount=2;a.keys=growth;assert(unstable.addNode(a,i)==Status::Ok);}
 auto isolated=node(-1);assert(unstable.addNode(isolated,i)==Status::Ok);
 assert(add(unstable,5,"function update(dt,self){self.x+=1;}",detail)==Status::Ok);
 assert(unstable.start()==Status::Ok&&unstable.tick(.25)==Status::Ok&&unstable.tick(.25)==Status::Ok);
 assert(unstable.tick(.25)==Status::TransformFailure && unstable.elapsed()==.5);
 assert(unstable.matrix(5,m)&&m[12]==2);
 Runtime limited;
 for(int k=0;k<17;k++){auto a=node(-1);assert(limited.addNode(a,i)==Status::Ok);}
 for(int k=0;k<16;k++)assert(add(limited,k,"function update(){}",detail)==Status::Ok);
 assert(add(limited,16,"function update(){}",detail)==Status::Limit);
 Runtime bytes;for(int k=0;k<5;k++){auto a=node(-1);assert(bytes.addNode(a,i)==Status::Ok);}
 std::string padded="function update(){}";padded.resize(MaxScriptBytes,' ');
 for(int k=0;k<4;k++)assert(bytes.addScript(k,padded.data(),padded.size(),detail)==Status::Ok);
 assert(add(bytes,4,"function update(){}",detail)==Status::Limit);
}
