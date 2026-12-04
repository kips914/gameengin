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
    Status tick(double dt,Transform& transform) {
        if(!ready)return Status::NotReady;
        if(!std::isfinite(dt)||dt<0||dt>.25||!validPosition(transform.x)||!validPosition(transform.y)||!validPosition(transform.z)||
           !validRotation(transform.rx)||!validRotation(transform.ry)||!validRotation(transform.rz)||
           !validScale(transform.sx)||!validScale(transform.sy)||!validScale(transform.sz))return Status::InvalidInput;
        resetBudget();JSValue self=JS_NewObject(context);
        if(JS_IsException(self))return failed();
        if(JS_SetPropertyStr(context,self,"x",JS_NewFloat64(context,transform.x))<0 ||
           JS_SetPropertyStr(context,self,"y",JS_NewFloat64(context,transform.y))<0 ||
           JS_SetPropertyStr(context,self,"z",JS_NewFloat64(context,transform.z))<0 ||
           !setVector(self,"rotation",transform.rx,transform.ry,transform.rz) ||
           !setVector(self,"scale",transform.sx,transform.sy,transform.sz)){JS_FreeValue(context,self);return failed();}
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
