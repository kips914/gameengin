#include "engine/native/scene_runtime.hpp"
#include <cassert>
#include <cmath>
#include <fstream>
#include <iterator>
#include <string>
int main(int argc,char** argv) {
 assert(argc==3);
 for(int i=1;i<argc;i++) {
  std::ifstream file(argv[i],std::ios::binary);assert(file);
  std::string source((std::istreambuf_iterator<char>(file)),std::istreambuf_iterator<char>());
  AstraAnimationNode node{-1,{0,0,0},{0,0,0},{1,1,1},0,false,0,nullptr};
  astra_scene::Runtime scene;int id=-1;astra_script::Status status;
  assert(scene.addNode(node,id)==astra_scene::Status::Ok);
  assert(scene.addScript(0,source.data(),source.size(),status)==astra_scene::Status::Ok);
  assert(scene.start()==astra_scene::Status::Ok && scene.tick(.25)==astra_scene::Status::Ok);
  astra_scene::ScriptResult result;float matrix[16];
  assert(scene.scriptResult(0,result) && result.enabled && scene.matrix(0,matrix));
  assert(std::abs(matrix[13]-(1+std::sin(.25)*.5))<1e-5);
  assert(std::abs(matrix[0]-std::cos(7.5*3.14159265358979323846/180))<1e-5);
 }
}
