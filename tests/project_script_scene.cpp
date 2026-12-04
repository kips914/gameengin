#include "scene_generated.hpp"
#include <cassert>
#include <cmath>
#include <string>
int main() {
  assert(ASTRA_PROJECT_SCRIPT_COUNT==1 && ASTRA_PROJECT_COUNT==2);
  AstraProjectScriptScene scene;
  assert(scene.initialize(ASTRA_PROJECT_NODES,ASTRA_PROJECT_COUNT,ASTRA_PROJECT_SCRIPTS,ASTRA_PROJECT_SCRIPT_COUNT));
  float matrices[2][16];assert(scene.copy(matrices));
  assert(std::abs(matrices[0][13]-1)<1e-5 && std::abs(matrices[1][12]-2)<1e-5);
  assert(scene.advance(.25,matrices));
  assert(std::abs(matrices[0][13]-(1+std::sin(.25)*.5))<1e-5);
  assert(std::abs(matrices[1][13]-matrices[0][13])<1e-5);
  assert(scene.disabledScripts()==0);
  assert(!scene.advance(1,matrices));
  AstraProjectScriptScene broken;
  const unsigned char src[]="function update(dt,self){throw Error('failed')}";
  const AstraProjectScriptSource bad[]={{0,src,sizeof(src)-1}};
  assert(broken.initialize(ASTRA_PROJECT_NODES,ASTRA_PROJECT_COUNT,bad,1));
  assert(broken.advance(.1,matrices));assert(broken.disabledScripts()==1);
  astra_scene::ScriptResult result{};assert(broken.scriptResult(0,result)&&result.node==0&&!result.enabled&&result.status==astra_script::Status::ScriptError);
  assert(std::abs(matrices[0][13]-1)<1e-5);
  AstraProjectScriptScene invalid;
  const unsigned char badSource[]="function update(";
  const AstraProjectScriptSource syntax[]={{0,badSource,sizeof(badSource)-1}};
  assert(!invalid.initialize(ASTRA_PROJECT_NODES,ASTRA_PROJECT_COUNT,syntax,1));
  auto problem=invalid.lastFailure();assert(problem.phase==AstraProjectScriptScene::Phase::Script&&problem.script==0&&problem.node==0&&problem.detail==astra_script::Status::ScriptError);
  assert(!invalid.initialize(ASTRA_PROJECT_NODES,ASTRA_PROJECT_COUNT,ASTRA_PROJECT_SCRIPTS,ASTRA_PROJECT_SCRIPT_COUNT));
  assert(invalid.lastFailure().scene==astra_scene::Status::InvalidState);
  const unsigned char loop[]="while(true){};function update(){}";const AstraProjectScriptSource timed[]={{0,loop,sizeof(loop)-1}};
  AstraProjectScriptScene interrupted;assert(!interrupted.initialize(ASTRA_PROJECT_NODES,ASTRA_PROJECT_COUNT,timed,1));
  assert(interrupted.lastFailure().detail==astra_script::Status::Interrupted);
  // Exercise the adapter's production VM budget at both scene limits.
  AstraAnimationNode nodes[16];AstraProjectScriptSource sources[16];
  const unsigned char simple[]="function update(dt,self){self.x+=dt;}";
  for(int i=0;i<16;i++) {nodes[i]={-1,{0,0,0},{0,0,0},{1,1,1},0,false,0,nullptr};sources[i]={i,simple,sizeof(simple)-1};}
  AstraProjectScriptScene maximum;assert(maximum.initialize(nodes,16,sources,16));
  float out[16][16];assert(maximum.advance(.25,out));for(auto& matrix:out)assert(std::abs(matrix[12]-.25)<1e-5);
  std::string padded="function update(){}";padded.resize(65536,' ');
  for(int i=0;i<4;i++)sources[i]={i,reinterpret_cast<const unsigned char*>(padded.data()),padded.size()};
  AstraProjectScriptScene bytes;assert(bytes.initialize(nodes,4,sources,4));assert(bytes.advance(.25,out));
}
