#pragma once
#include "../third_party/quickjs/quickjs.h"
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <memory>
#include <new>

// Experimental isolated JavaScript VM: no quickjs-libc, module loader, jobs,
// filesystem or network bindings. It is not an OS security sandbox. One VM
// per Script. Build QuickJS with ASTRA_QUICKJS_NO_ATOMICS and use all VMs on
// one thread, including creation and destruction.
namespace astra_script {
struct Transform {
    double x=0,y=0,z=0;
    double rx=0,ry=0,rz=0;
    double sx=1,sy=1,sz=1;
};
enum class Status { Ok, InvalidInput, NotReady, ScriptError, Interrupted };
struct Limits {std::size_t memoryBytes=8*1024*1024;int interruptChecks=100;};
// Per-call metadata. A standalone host may omit it; scene hosts supply the
// current parent-first node index and scene time after advancing this frame.
struct FrameInfo {int nodeIndex=-1;double elapsedSeconds=0;bool hasElapsed=false;};
constexpr int ScriptApiVersion=1;
// Optional synchronous, read-only host query. The host owns the data and must
// keep it immutable for the duration of tick. -1 invalid, 0 miss, 1 hit;
// hits use indices 0..127 and node indices -1 (unmapped) or 0..255.
struct RayHit {int kind=0,index=-1;double distance=0,point[3]{},normal[3]{};int nodeIndex=-1;};
// nodeIndex is the parent-first scene index, or -1 if the host has no mapping.
struct BodyView {double position[3]{},velocity[3]{},radius=0;int nodeIndex=-1;};
using RayQuery = int (*)(void* data,const double ray[7],int ignoreBody,RayHit& hit);
// Filter bit 1=body, 2=static. Optional: legacy hosts retain default raycasts,
// but non-default masks throw rather than silently ignoring the requested filter.
using FilteredRayQuery = int (*)(void* data,const double ray[7],int ignoreBody,int mask,RayHit& hit);
using BodyQuery = bool (*)(void* data,int index,BodyView& body);
struct Raycaster {void* data=nullptr;RayQuery query=nullptr;int bodyCount=0;BodyQuery body=nullptr;FilteredRayQuery filtered=nullptr;};
constexpr int MaxRaycastsPerUpdate=16, MaxBodyReadsPerUpdate=16, MaxCoordinateConversionsPerUpdate=16;
// Match exported-scene UTF-8 rules at the lower-level C++ and JNI APIs too.
// Reject NUL, overlong encodings, surrogates, truncated sequences and > U+10FFFF.
inline bool validUtf8Source(const char* source,std::size_t length) {
    if(!source)return false;
    const auto* bytes=reinterpret_cast<const unsigned char*>(source);
    for(std::size_t i=0;i<length;) {
        unsigned c=bytes[i++];
        if(c==0)return false;
        if(c<0x80)continue;
        unsigned extra=0,lo=0x80,hi=0xbf;
        if(c>=0xc2 && c<=0xdf)extra=1;
        else if(c>=0xe0 && c<=0xef) {extra=2;if(c==0xe0)lo=0xa0;if(c==0xed)hi=0x9f;}
        else if(c>=0xf0 && c<=0xf4) {extra=3;if(c==0xf0)lo=0x90;if(c==0xf4)hi=0x8f;}
        else return false;
        if(extra>length-i || bytes[i]<lo || bytes[i]>hi)return false;
        for(unsigned j=1;j<extra;j++)if(bytes[i+j]<0x80 || bytes[i+j]>0xbf)return false;
        i+=extra;
    }
    return true;
}
class Script {
    JSRuntime* runtime=nullptr;
    JSContext* context=nullptr;
    JSValue update=JS_UNDEFINED;
    int limit=0,remaining=0;
    bool interrupted=false,ready=false;
    const Raycaster* activeRaycaster=nullptr;
    const float* activeParentWorld=nullptr; // null denotes an identity parent
    int rayCalls=0,bodyReads=0,conversions=0;
    static int interrupt(JSRuntime*,void* data) {
        Script* s=static_cast<Script*>(data);
        if(--s->remaining<=0){s->interrupted=true;return 1;}return 0;
    }
    void resetBudget(){remaining=limit;interrupted=false;JS_UpdateStackTop(runtime);}
    Status failed() {
        // Do not coerce user-thrown values to strings: toString may run code.
        JSValue error=JS_GetException(context);JS_FreeValue(context,error);
        ready=false;return interrupted?Status::Interrupted:Status::ScriptError;
    }
    void close() {
        if(context){JS_FreeValue(context,update);JS_FreeContext(context);context=nullptr;}
        if(runtime){JS_FreeRuntime(runtime);runtime=nullptr;}
        update=JS_UNDEFINED;ready=false;
    }
    static bool validPosition(double n){return std::isfinite(n)&&std::abs(n)<=1e9;}
    static bool validRotation(double n){return std::isfinite(n)&&std::abs(n)<=36000;}
    static bool validScale(double n){return std::isfinite(n)&&n>=static_cast<double>(.01f)&&n<=100;}
    // Property setters consume the value, including when they fail.
    bool setVector(JSValue self,const char* name,double x,double y,double z) {
        JSValue v=JS_NewObject(context);if(JS_IsException(v))return false;
        if(JS_SetPropertyStr(context,v,"x",JS_NewFloat64(context,x))<0 ||
           JS_SetPropertyStr(context,v,"y",JS_NewFloat64(context,y))<0 ||
           JS_SetPropertyStr(context,v,"z",JS_NewFloat64(context,z))<0){JS_FreeValue(context,v);return false;}
        return JS_SetPropertyStr(context,self,name,v)>=0;
    }
    // The function exists only on update's self object. It never coerces JS
    // values or calls back into Java. A saved function is usable only during
    // the current VM update and always sees that update's snapshot.
    static JSValue raycast(JSContext* ctx,JSValueConst,int argc,JSValueConst* argv) {
        auto* self=static_cast<Script*>(JS_GetContextOpaque(ctx));
        if(!self || !self->activeRaycaster)return JS_ThrowTypeError(ctx,"raycast outside update");
        if(self->rayCalls>=MaxRaycastsPerUpdate)return JS_ThrowRangeError(ctx,"raycast limit exceeded");
        ++self->rayCalls;
        if(argc<7 || argc>9)return JS_ThrowTypeError(ctx,"raycast requires 7 numbers and optional ignore index and mask");
        double ray[7];
        for(int i=0;i<7;i++) {
            if(!JS_IsNumber(argv[i]) || JS_ToFloat64(ctx,&ray[i],argv[i])<0 || !std::isfinite(ray[i]) || std::abs(ray[i])>1e9)
                return JS_ThrowTypeError(ctx,"invalid ray number");
        }
        if(ray[6]<0 || std::sqrt(ray[3]*ray[3]+ray[4]*ray[4]+ray[5]*ray[5])<1e-12)
            return JS_ThrowRangeError(ctx,"invalid ray direction or distance");
        int ignore=-1;
        if(argc>=8) {
            double value=0;
            if(!JS_IsNumber(argv[7]) || JS_ToFloat64(ctx,&value,argv[7])<0 || !std::isfinite(value) || value< -1 || value>127 || std::floor(value)!=value)
                return JS_ThrowRangeError(ctx,"invalid ignored body index");
            ignore=static_cast<int>(value);
        }
        int mask=3;
        if(argc==9) {
            double value=0;
            if(!JS_IsNumber(argv[8]) || JS_ToFloat64(ctx,&value,argv[8])<0 || !std::isfinite(value) || value<1 || value>3 || std::floor(value)!=value)
                return JS_ThrowRangeError(ctx,"invalid raycast mask");
            mask=static_cast<int>(value);
        }
        const auto* host=self->activeRaycaster;
        if(!host->query && !host->filtered)return JS_NULL;
        RayHit hit{};int status;
        if(mask==3 && host->query)status=host->query(host->data,ray,ignore,hit);
        else if(host->filtered)status=host->filtered(host->data,ray,ignore,mask,hit);
        else return JS_ThrowTypeError(ctx,"filtered raycast unavailable");
        if(status==0)return JS_NULL;
        if(status!=1 || (hit.kind!=0 && hit.kind!=1) || !(mask & (1<<hit.kind)) || hit.index<0 || hit.index>127 || hit.nodeIndex< -1 || hit.nodeIndex>255 || !std::isfinite(hit.distance) || hit.distance<0 || hit.distance>ray[6])
            return JS_ThrowRangeError(ctx,"invalid physics query or result");
        for(int i=0;i<3;i++)if(!std::isfinite(hit.point[i])||!std::isfinite(hit.normal[i]))return JS_ThrowRangeError(ctx,"invalid physics query result");
        JSValue result=JS_NewObject(ctx);if(JS_IsException(result))return result;
        if(JS_SetPropertyStr(ctx,result,"kind",JS_NewInt32(ctx,hit.kind))<0 ||
           JS_SetPropertyStr(ctx,result,"index",JS_NewInt32(ctx,hit.index))<0 ||
           JS_SetPropertyStr(ctx,result,"nodeIndex",JS_NewInt32(ctx,hit.nodeIndex))<0 ||
           JS_SetPropertyStr(ctx,result,"distance",JS_NewFloat64(ctx,hit.distance))<0 ||
           !self->setVector(result,"point",hit.point[0],hit.point[1],hit.point[2]) ||
           !self->setVector(result,"normal",hit.normal[0],hit.normal[1],hit.normal[2])) {
            JS_FreeValue(ctx,result);return JS_EXCEPTION;
        }
        return result;
    }
    static bool validBodyView(const BodyView& view) {
        if(view.nodeIndex< -1 || view.nodeIndex>255 || !std::isfinite(view.radius) || view.radius<1e-6 || view.radius>1e6)return false;
        for(int i=0;i<3;i++)if(!validPosition(view.position[i]) || !validPosition(view.velocity[i]))return false;
        return true;
    }
    // Both lookups consume the same per-update quota. By-node lookup is bounded
    // to 128 entries, and the returned object is detached from host memory.
    static JSValue bodyLookup(JSContext* ctx,int argc,JSValueConst* argv,bool byNode) {
        auto* self=static_cast<Script*>(JS_GetContextOpaque(ctx));
        if(!self || !self->activeRaycaster)return JS_ThrowTypeError(ctx,"body outside update");
        if(self->bodyReads>=MaxBodyReadsPerUpdate)return JS_ThrowRangeError(ctx,"body query limit exceeded");
        ++self->bodyReads;
        double value=0;
        if(argc!=1 || !JS_IsNumber(argv[0]) || JS_ToFloat64(ctx,&value,argv[0])<0 ||
           !std::isfinite(value) || value<0 || value>(byNode?255:127) || std::floor(value)!=value)
            return JS_ThrowRangeError(ctx,"invalid body or node index");
        const int target=static_cast<int>(value),count=self->activeRaycaster->bodyCount;
        int index=byNode?0:target;BodyView view{};bool found=false;
        for(;index<count;index++) {
            if(!self->activeRaycaster->body || !self->activeRaycaster->body(self->activeRaycaster->data,index,view) || !validBodyView(view))
                return JS_ThrowRangeError(ctx,"invalid physics body");
            if(!byNode || view.nodeIndex==target){found=true;break;}
        }
        if(!found)return JS_NULL;
        JSValue result=JS_NewObject(ctx);if(JS_IsException(result))return result;
        if(JS_SetPropertyStr(ctx,result,"index",JS_NewInt32(ctx,index))<0 ||
           JS_SetPropertyStr(ctx,result,"nodeIndex",JS_NewInt32(ctx,view.nodeIndex))<0 ||
           JS_SetPropertyStr(ctx,result,"radius",JS_NewFloat64(ctx,view.radius))<0 ||
           !self->setVector(result,"position",view.position[0],view.position[1],view.position[2]) ||
           !self->setVector(result,"velocity",view.velocity[0],view.velocity[1],view.velocity[2])) {
            JS_FreeValue(ctx,result);return JS_EXCEPTION;
        }
        return result;
    }
    static JSValue body(JSContext* ctx,JSValueConst,int argc,JSValueConst* argv) {return bodyLookup(ctx,argc,argv,false);}
    static JSValue bodyForNode(JSContext* ctx,JSValueConst,int argc,JSValueConst* argv) {return bodyLookup(ctx,argc,argv,true);}
    // Convert points (not directions) using the immutable parent frame captured
    // before any script runs. Returned vectors never alias engine state.
    static JSValue convertPoint(JSContext* ctx,int argc,JSValueConst* argv,bool toParent) {
        auto* self=static_cast<Script*>(JS_GetContextOpaque(ctx));
        if(!self || !self->activeRaycaster)return JS_ThrowTypeError(ctx,"coordinate conversion outside update");
        if(self->conversions>=MaxCoordinateConversionsPerUpdate)return JS_ThrowRangeError(ctx,"coordinate conversion limit exceeded");
        ++self->conversions;
        if(argc!=3)return JS_ThrowTypeError(ctx,"coordinate conversion requires three numbers");
        double v[3],out[3];
        for(int i=0;i<3;i++)if(!JS_IsNumber(argv[i]) || JS_ToFloat64(ctx,&v[i],argv[i])<0 || !validPosition(v[i]))
            return JS_ThrowTypeError(ctx,"invalid coordinate");
        const float* m=self->activeParentWorld;
        if(!m) {for(int i=0;i<3;i++)out[i]=v[i];}
        else {
            for(int i=0;i<16;i++)if(!validPosition(m[i]))return JS_ThrowRangeError(ctx,"invalid parent frame");
            if(m[3]!=0 || m[7]!=0 || m[11]!=0 || m[15]!=1)return JS_ThrowRangeError(ctx,"parent frame must be affine");
            const double a=m[0],b=m[4],c=m[8],d=m[1],e=m[5],f=m[9],g=m[2],h=m[6],i=m[10];
            const double det=a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g);
            if(!std::isfinite(det)||std::abs(det)<1e-12)return JS_ThrowRangeError(ctx,"singular parent frame");
            if(!toParent) {
                out[0]=a*v[0]+b*v[1]+c*v[2]+m[12];
                out[1]=d*v[0]+e*v[1]+f*v[2]+m[13];
                out[2]=g*v[0]+h*v[1]+i*v[2]+m[14];
            } else {
                const double x=v[0]-m[12],y=v[1]-m[13],z=v[2]-m[14];
                out[0]=((e*i-f*h)*x+(c*h-b*i)*y+(b*f-c*e)*z)/det;
                out[1]=((f*g-d*i)*x+(a*i-c*g)*y+(c*d-a*f)*z)/det;
                out[2]=((d*h-e*g)*x+(b*g-a*h)*y+(a*e-b*d)*z)/det;
            }
        }
        for(double value:out)if(!validPosition(value))return JS_ThrowRangeError(ctx,"converted coordinate out of range");
        JSValue result=JS_NewObject(ctx);if(JS_IsException(result))return result;
        if(JS_SetPropertyStr(ctx,result,"x",JS_NewFloat64(ctx,out[0]))<0 ||
           JS_SetPropertyStr(ctx,result,"y",JS_NewFloat64(ctx,out[1]))<0 ||
           JS_SetPropertyStr(ctx,result,"z",JS_NewFloat64(ctx,out[2]))<0) {JS_FreeValue(ctx,result);return JS_EXCEPTION;}
        return result;
    }
    static JSValue worldToParent(JSContext* ctx,JSValueConst,int argc,JSValueConst* argv) {return convertPoint(ctx,argc,argv,true);}
    static JSValue parentToWorld(JSContext* ctx,JSValueConst,int argc,JSValueConst* argv) {return convertPoint(ctx,argc,argv,false);}
    bool setFunction(JSValue self,const char* name,JSCFunction* function,int arity) {
        JSValue fn=JS_NewCFunction(context,function,name,arity);
        if(JS_IsException(fn))return false;
        return JS_SetPropertyStr(context,self,name,fn)>=0;
    }
    bool setFrameInfo(JSValue self,const FrameInfo* frame) {
        JSValue api=JS_NewObject(context);if(JS_IsException(api))return false;
        if(JS_DefinePropertyValueStr(context,api,"version",JS_NewInt32(context,ScriptApiVersion),JS_PROP_ENUMERABLE)<0 ||
           JS_DefinePropertyValueStr(context,api,"nodeIndex",JS_NewInt32(context,frame ? frame->nodeIndex : -1),JS_PROP_ENUMERABLE)<0 ||
           JS_DefinePropertyValueStr(context,api,"elapsedSeconds",frame && frame->hasElapsed ? JS_NewFloat64(context,frame->elapsedSeconds) : JS_NULL,JS_PROP_ENUMERABLE)<0 ||
           JS_PreventExtensions(context,api)<0) {JS_FreeValue(context,api);return false;}
        // This property and its fields are read-only snapshots, not live handles.
        return JS_DefinePropertyValueStr(context,self,"astra",api,JS_PROP_ENUMERABLE)>=0;
    }
    // 0=success, 1=JS exception, 2=invalid value. Never coerce user values.
    int readVector(JSValue self,const char* name,double* out,bool (*valid)(double)) {
        JSValue vector=JS_GetPropertyStr(context,self,name);
        if(JS_IsException(vector))return 1;
        if(!JS_IsObject(vector)){JS_FreeValue(context,vector);return 2;}
        const char* keys[]={"x","y","z"};
        for(int i=0;i<3;i++) {
            JSValue value=JS_GetPropertyStr(context,vector,keys[i]);
            if(JS_IsException(value)){JS_FreeValue(context,vector);return 1;}
            bool ok=JS_IsNumber(value)&&JS_ToFloat64(context,&out[i],value)==0&&valid(out[i]);
            JS_FreeValue(context,value);
            if(!ok){JS_FreeValue(context,vector);return 2;}
        }
        JS_FreeValue(context,vector);return 0;
    }
public:
    Script()=default;~Script(){close();}
    Script(const Script&)=delete;Script& operator=(const Script&)=delete;
    // Plain global JS must define function update(dt, self). Self is a fresh
    // object containing x/y/z and rotation/scale XYZ vectors, copied only on success.
    Status load(const char* source,std::size_t length,Limits limits={}) {
        close();
        if(!source||length==0||length>65536||limits.memoryBytes<1024*1024||limits.memoryBytes>128*1024*1024||limits.interruptChecks<1||limits.interruptChecks>10000 || !validUtf8Source(source,length))return Status::InvalidInput;
        runtime=JS_NewRuntime();if(!runtime)return Status::ScriptError;
        JS_SetMemoryLimit(runtime,limits.memoryBytes);JS_SetMaxStackSize(runtime,512*1024);
        limit=limits.interruptChecks;JS_SetInterruptHandler(runtime,interrupt,this);
        context=JS_NewContext(runtime);if(!context){close();return Status::ScriptError;}
        JS_SetContextOpaque(context,this);
        // QuickJS requires a trailing NUL even when an explicit length is supplied.
        // Callers may provide an exact-length byte buffer (e.g. JNI byte[]).
        std::unique_ptr<char[]> terminated(new(std::nothrow) char[length+1]);
        if(!terminated){close();return Status::ScriptError;}
        std::memcpy(terminated.get(),source,length);terminated[length]='\0';
        resetBudget();JSValue result=JS_Eval(context,terminated.get(),length,"game.js",JS_EVAL_TYPE_GLOBAL);
        if(JS_IsException(result)){Status status=failed();close();return status;}
        JS_FreeValue(context,result);
        if(JS_IsJobPending(runtime)){close();return Status::ScriptError;}
        JSValue global=JS_GetGlobalObject(context);update=JS_GetPropertyStr(context,global,"update");JS_FreeValue(context,global);
        if(JS_IsException(update)){update=JS_UNDEFINED;Status status=failed();close();return status;}
        if(!JS_IsFunction(context,update)||JS_IsJobPending(runtime)){close();return Status::ScriptError;}
        ready=true;return Status::Ok;
    }
    // parentWorld is an optional immutable column-major affine snapshot for
    // this update. Null means identity; the host owns it until tick returns.
    Status tick(double dt,Transform& transform,const Raycaster* raycaster=nullptr,const float* parentWorld=nullptr,const FrameInfo* frame=nullptr) {
        if(!ready)return Status::NotReady;
        if((frame && (frame->nodeIndex < -1 || frame->nodeIndex > 255 || (frame->hasElapsed && (!std::isfinite(frame->elapsedSeconds) || frame->elapsedSeconds<0)))) ||
           !std::isfinite(dt)||dt<0||dt>.25||!validPosition(transform.x)||!validPosition(transform.y)||!validPosition(transform.z)||
           !validRotation(transform.rx)||!validRotation(transform.ry)||!validRotation(transform.rz)||
           !validScale(transform.sx)||!validScale(transform.sy)||!validScale(transform.sz) ||
           (raycaster && (raycaster->bodyCount<0 || raycaster->bodyCount>128 || (raycaster->bodyCount && !raycaster->body))))return Status::InvalidInput;
        const Raycaster empty{};activeRaycaster=raycaster?raycaster:&empty;activeParentWorld=parentWorld;rayCalls=bodyReads=conversions=0;
        struct Clear {Script* script;~Clear(){script->activeRaycaster=nullptr;script->activeParentWorld=nullptr;}} clear{this};
        resetBudget();JSValue self=JS_NewObject(context);
        if(JS_IsException(self))return failed();
        if(JS_SetPropertyStr(context,self,"x",JS_NewFloat64(context,transform.x))<0 ||
           JS_SetPropertyStr(context,self,"y",JS_NewFloat64(context,transform.y))<0 ||
           JS_SetPropertyStr(context,self,"z",JS_NewFloat64(context,transform.z))<0 ||
           !setVector(self,"rotation",transform.rx,transform.ry,transform.rz) ||
           !setVector(self,"scale",transform.sx,transform.sy,transform.sz) ||
           !setFrameInfo(self,frame) ||
           JS_SetPropertyStr(context,self,"bodyCount",JS_NewInt32(context,activeRaycaster->bodyCount))<0 ||
           !setFunction(self,"raycast",raycast,7) || !setFunction(self,"body",body,1) || !setFunction(self,"bodyForNode",bodyForNode,1) ||
           !setFunction(self,"worldToParent",worldToParent,3) || !setFunction(self,"parentToWorld",parentToWorld,3)){JS_FreeValue(context,self);return failed();}
        JSValue args[2]={JS_NewFloat64(context,dt),self};
        JSValue result=JS_Call(context,update,JS_UNDEFINED,2,args);
        if(JS_IsException(result)){JS_FreeValue(context,self);return failed();}
        bool asyncResult=(int)JS_PromiseState(context,result)>=0 || JS_IsJobPending(runtime);
        JS_FreeValue(context,result);
        if(asyncResult){JS_FreeValue(context,self);ready=false;return Status::ScriptError;}
        Transform next;double* coords[]={&next.x,&next.y,&next.z};const char* keys[]={"x","y","z"};
        for(int i=0;i<3;i++){
            JSValue value=JS_GetPropertyStr(context,self,keys[i]);
            if(JS_IsException(value)){JS_FreeValue(context,self);return failed();}
            bool valid=JS_IsNumber(value)&&JS_ToFloat64(context,coords[i],value)==0&&validPosition(*coords[i]);
            JS_FreeValue(context,value);
            if(!valid){JS_FreeValue(context,self);ready=false;return Status::ScriptError;}
        }
        double rotation[3],scale[3];
        int resultCode=readVector(self,"rotation",rotation,validRotation);
        if(resultCode==0)resultCode=readVector(self,"scale",scale,validScale);
        if(resultCode!=0) {
            JS_FreeValue(context,self);
            if(resultCode==1)return failed();
            ready=false;return Status::ScriptError;
        }
        if(JS_IsJobPending(runtime)){JS_FreeValue(context,self);ready=false;return Status::ScriptError;}
        next.rx=rotation[0];next.ry=rotation[1];next.rz=rotation[2];
        next.sx=scale[0];next.sy=scale[1];next.sz=scale[2];
        JS_FreeValue(context,self);transform=next;return Status::Ok;
    }
};
} // namespace astra_script
