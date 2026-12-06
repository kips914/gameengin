#pragma once
#include "project_animation.hpp"
#include "script_runtime.hpp"
#include <cmath>
#include <cstddef>
#include <cstring>
#include <memory>
#include <new>
#include <utility>

// Experimental single-threaded, bounded scene core. No renderer, physics,
// networking, editor integration or security sandbox. Animation keys are copied
// into bounded, runtime-owned storage.
namespace astra_scene {
constexpr int MaxNodes=256, MaxScripts=16, MaxKeys=64;
constexpr std::size_t MaxScriptBytes=64*1024, MaxTotalScriptBytes=256*1024;
enum class Status { Ok, InvalidInput, InvalidState, Limit, ScriptFailure, TransformFailure, OutOfMemory };
struct ScriptResult {int node; astra_script::Status status; bool enabled;};

class Runtime {
    AstraAnimationNode nodes[MaxNodes]{};
    std::unique_ptr<AstraAnimationKey[]> keyStorage[MaxNodes];
    float world[MaxNodes][16]{};
    int count=0,scriptCount=0;
    std::size_t scriptBytes=0;
    double time=0;
    bool running=false;
    struct Entry {int node=-1;bool enabled=false;astra_script::Status status=astra_script::Status::NotReady;astra_script::Script vm;};
    Entry scripts[MaxScripts];
    static bool finiteBound(double x,double bound) {return std::isfinite(x)&&std::abs(x)<=bound;}
    static bool vec(const float* values,double bound,bool scale=false) {
        for(int i=0;i<3;i++)if(!finiteBound(values[i],bound)||(scale&&values[i]<.01f))return false;
        return true;
    }
    static bool validNode(const AstraAnimationNode& n,int count) {
        if(n.parent < -1 || n.parent>=count || !vec(n.position,1000) || !vec(n.rotation,36000) || !vec(n.scale,100,true))return false;
        if(n.keyCount==0)return !n.keys;
        if(n.keyCount<2 || n.keyCount>MaxKeys || !n.keys || !std::isfinite(n.duration) || n.duration<.05 || n.duration>600)return false;
        double previous=-1;
        for(int k=0;k<n.keyCount;k++) {
            const AstraAnimationKey& a=n.keys[k];
            if(!std::isfinite(a.time)||a.time<=previous||a.time>n.duration||!vec(a.position,1000)||!vec(a.rotation,36000)||!vec(a.scale,100,true))return false;
            previous=a.time;
        }
        return n.keys[0].time==0 && n.keys[n.keyCount-1].time==n.duration;
    }
    bool compose(double t,float (*out)[16]) const {
        for(int i=0;i<count;i++) {
            astraAnimateNode(nodes[i],t,nodes[i].parent<0?nullptr:out[nodes[i].parent],out[i]);
            for(float v:out[i])if(!finiteBound(v,1e9))return false;
            const float* m=out[i];
            double determinant=(double)m[0]*(m[5]*double(m[10])-m[9]*double(m[6]))
                -(double)m[4]*(m[1]*double(m[10])-m[9]*double(m[2]))
                +(double)m[8]*(m[1]*double(m[6])-m[5]*double(m[2]));
            if(!std::isfinite(determinant)||std::abs(determinant)<1e-12)return false;
        }
        return true;
    }
public:
    Runtime()=default;
    Runtime(const Runtime&)=delete;Runtime& operator=(const Runtime&)=delete;
    // All operations, including destruction, must occur on the owning thread.
    Status addNode(const AstraAnimationNode& node,int& index) {
        if(running)return Status::InvalidState;
        if(count==MaxNodes)return Status::Limit;
        if(!validNode(node,count))return Status::InvalidInput;
        if(node.keyCount) {
            std::unique_ptr<AstraAnimationKey[]> copy(new(std::nothrow) AstraAnimationKey[node.keyCount]);
            if(!copy)return Status::OutOfMemory;
            std::memcpy(copy.get(),node.keys,sizeof(AstraAnimationKey)*node.keyCount);
            keyStorage[count]=std::move(copy);
        }
        nodes[count]=node;if(node.keyCount)nodes[count].keys=keyStorage[count].get();
        index=count++;return Status::Ok;
    }
    // Script acts on its node's local position, rotation and scale. Animated and
    // scripted nodes cannot coincide; descendants may be animated or scripted.
    Status addScript(int node,const char* source,std::size_t length,astra_script::Status& detail,astra_script::Limits limits={}) {
        if(running)return Status::InvalidState;
        if(node<0||node>=count||nodes[node].keyCount)return Status::InvalidInput;
        for(int i=0;i<scriptCount;i++)if(scripts[i].node==node)return Status::InvalidInput;
        if(!source||!length||length>MaxScriptBytes)return Status::InvalidInput;
        if(scriptCount==MaxScripts||length>MaxTotalScriptBytes-scriptBytes)return Status::Limit;
        Entry& e=scripts[scriptCount];detail=e.vm.load(source,length,limits);
        if(detail!=astra_script::Status::Ok)return Status::ScriptFailure;
        e.node=node;e.status=detail;e.enabled=true;scriptBytes+=length;scriptCount++;return Status::Ok;
    }
    Status start() {
        if(running)return Status::InvalidState;
        float candidate[MaxNodes][16];
        if(!compose(0,candidate))return Status::TransformFailure;
        std::memcpy(world,candidate,count*sizeof(world[0]));time=0;running=true;return Status::Ok;
    }
    // Invalid intervals or animation transforms do not mutate time or output.
    // Each script commits independently; errors disable only that script and
    // retain its prior transform. Script internal state is never rolled back.
    Status tick(double dt,const astra_script::Raycaster* raycaster=nullptr) {
        if(!running)return Status::InvalidState;
        if(!std::isfinite(dt)||dt<0||dt>.25||!std::isfinite(time+dt))return Status::InvalidInput;
        float candidate[MaxNodes][16];
        const double nextTime=time+dt;
        if(!compose(nextTime,candidate))return Status::TransformFailure;
        // Capture every script's parent before any script can mutate the scene.
        // This gives order-independent conversions, including animated ancestors.
        float parentFrames[MaxScripts][16];
        for(int i=0;i<scriptCount;i++) {
            int parent=nodes[scripts[i].node].parent;
            if(parent>=0)std::memcpy(parentFrames[i],candidate[parent],sizeof(parentFrames[i]));
        }
        time=nextTime;std::memcpy(world,candidate,count*sizeof(world[0]));
        for(int i=0;i<scriptCount;i++) {
            Entry& e=scripts[i];if(!e.enabled)continue;
            AstraAnimationNode& n=nodes[e.node];
            astra_script::Transform next{n.position[0],n.position[1],n.position[2],
                n.rotation[0],n.rotation[1],n.rotation[2],n.scale[0],n.scale[1],n.scale[2]};
            const astra_script::FrameInfo frame{e.node,nextTime,true};
            e.status=e.vm.tick(dt,next,raycaster,n.parent<0?nullptr:parentFrames[i],&frame);
            if(e.status!=astra_script::Status::Ok){e.enabled=false;continue;}
            float savedPosition[3],savedRotation[3],savedScale[3];
            std::memcpy(savedPosition,n.position,sizeof(savedPosition));std::memcpy(savedRotation,n.rotation,sizeof(savedRotation));std::memcpy(savedScale,n.scale,sizeof(savedScale));
            n.position[0]=(float)next.x;n.position[1]=(float)next.y;n.position[2]=(float)next.z;
            n.rotation[0]=(float)next.rx;n.rotation[1]=(float)next.ry;n.rotation[2]=(float)next.rz;
            n.scale[0]=(float)next.sx;n.scale[1]=(float)next.sy;n.scale[2]=(float)next.sz;
            if(!compose(time,candidate)) {
                std::memcpy(n.position,savedPosition,sizeof(savedPosition));std::memcpy(n.rotation,savedRotation,sizeof(savedRotation));std::memcpy(n.scale,savedScale,sizeof(savedScale));e.enabled=false;e.status=astra_script::Status::ScriptError;
            } else std::memcpy(world,candidate,count*sizeof(world[0]));
        }
        return Status::Ok;
    }
    bool isRunning() const {return running;}
    int nodeCount() const {return count;}
    int scriptsCount() const {return scriptCount;}
    double elapsed() const {return time;}
    bool matrix(int node,float* out) const {
        if(!running||node<0||node>=count||!out)return false;
        std::memcpy(out,world[node],sizeof(world[node]));return true;
    }
    bool scriptResult(int index,ScriptResult& out) const {
        if(index<0||index>=scriptCount)return false;
        const Entry& e=scripts[index];out={e.node,e.status,e.enabled};return true;
    }
};
} // namespace astra_scene
