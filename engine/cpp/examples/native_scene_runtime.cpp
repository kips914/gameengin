#include "../../native/scene_runtime.hpp"
#include <cstdio>
#include <cstring>

// Programmatic example only; not an exported editor scene or security sandbox.
int main() {
    astra_scene::Runtime scene;
    AstraAnimationNode root{-1,{0,0,0},{0,0,0},{1,1,1},0,false,0,nullptr};
    AstraAnimationNode child{0,{1,0,0},{0,0,0},{1,1,1},0,false,0,nullptr};
    int node;astra_script::Status scriptStatus;
    if(scene.addNode(root,node)!=astra_scene::Status::Ok||scene.addNode(child,node)!=astra_scene::Status::Ok)return 1;
    const char script[]="function update(dt,self){self.x+=2*dt;}";
    if(scene.addScript(0,script,std::strlen(script),scriptStatus)!=astra_scene::Status::Ok||scene.start()!=astra_scene::Status::Ok)return 1;
    for(int i=0;i<60;i++)if(scene.tick(1.0/60.0)!=astra_scene::Status::Ok)return 1;
    float matrix[16];if(!scene.matrix(1,matrix))return 1;
    std::printf("child world x = %.3f\n",matrix[12]);
}
