#pragma once
#include "scene_runtime.hpp"

// Generated scene adapter; source bytes are data, never interpolated into C++.
struct AstraProjectScriptSource {int node;const unsigned char* source;std::size_t length;};
class AstraProjectScriptScene {
public:
    enum class Phase {None, Input, Node, Script, Start, Frame};
    struct Failure {
        Phase phase=Phase::None;
        int node=-1,script=-1;
        astra_scene::Status scene=astra_scene::Status::Ok;
        astra_script::Status detail=astra_script::Status::NotReady;
    };
private:
    astra_scene::Runtime scene;
    bool ready=false,attempted=false;
    Failure failure{};
    bool failed(Phase phase,int node,int script,astra_scene::Status status,astra_script::Status detail=astra_script::Status::NotReady) {
        failure={phase,node,script,status,detail};return false;
    }
public:
    // Initialization is single-use: partial VM state is destroyed with the adapter.
    bool initialize(const AstraAnimationNode* nodes,int count,const AstraProjectScriptSource* sources,int scriptCount) {
        if(attempted)return failed(Phase::Input,-1,-1,astra_scene::Status::InvalidState);
        attempted=true;
        if(count<0 || count>astra_scene::MaxNodes || scriptCount<1 || scriptCount>astra_scene::MaxScripts || (count && !nodes) || !sources)
            return failed(Phase::Input,-1,-1,astra_scene::Status::InvalidInput);
        for(int i=0;i<count;i++) {
            int index=-1;auto status=scene.addNode(nodes[i],index);
            if(status!=astra_scene::Status::Ok || index!=i)return failed(Phase::Node,i,-1,status==astra_scene::Status::Ok?astra_scene::Status::InvalidState:status);
        }
        for(int i=0;i<scriptCount;i++) {
            astra_script::Status detail=astra_script::Status::NotReady;
            auto status=scene.addScript(sources[i].node,reinterpret_cast<const char*>(sources[i].source),sources[i].length,detail,{2*1024*1024,100});
            if(status!=astra_scene::Status::Ok)return failed(Phase::Script,sources[i].node,i,status,detail);
        }
        auto status=scene.start();
        if(status!=astra_scene::Status::Ok)return failed(Phase::Start,-1,-1,status);
        ready=true;return true;
    }
    bool copy(float (*world)[16]) const {
        if(!ready || (!world && scene.nodeCount()))return false;
        for(int i=0;i<scene.nodeCount();i++)if(!scene.matrix(i,world[i]))return false;
        return true;
    }
    bool advance(double dt,float (*world)[16],const astra_script::Raycaster* raycaster=nullptr) {
        if(!ready || (!world && scene.nodeCount()))return failed(Phase::Frame,-1,-1,astra_scene::Status::InvalidState);
        auto status=scene.tick(dt,raycaster);
        if(status!=astra_scene::Status::Ok)return failed(Phase::Frame,-1,-1,status);
        if(!copy(world))return failed(Phase::Frame,-1,-1,astra_scene::Status::InvalidState);
        return true;
    }
    Failure lastFailure() const {return failure;}
    bool scriptResult(int index,astra_scene::ScriptResult& result) const {return scene.scriptResult(index,result);}
    int disabledScripts() const {
        int failures=0;for(int i=0;i<scene.scriptsCount();i++) {astra_scene::ScriptResult result{};if(!scene.scriptResult(i,result)||!result.enabled)failures++;}
        return failures;
    }
};
