#include <jni.h>
#include <cstdint>
#include <mutex>
#include <new>
#include <thread>
#include <vector>
#include "scene_runtime.hpp"
#include "script_physics_query.hpp"

namespace {
constexpr unsigned MaxScenes=8;
struct Slot {astra_scene::Runtime* scene=nullptr;std::thread::id owner;std::uint32_t generation=0;};
// Raw pointers are deliberate: at process exit no VM is destroyed on the wrong
// thread. Callers must explicitly close on their owner thread.
Slot slots[MaxScenes];std::mutex mutex;
void fail(JNIEnv* env,const char* type,const char* message) {
    if(!env->ExceptionCheck()){jclass cls=env->FindClass(type);if(cls){env->ThrowNew(cls,message);env->DeleteLocalRef(cls);}}
}
void error(JNIEnv* env,astra_scene::Status s) {
    if(s==astra_scene::Status::Ok)return;
    if(s==astra_scene::Status::OutOfMemory)fail(env,"java/lang/OutOfMemoryError","Cannot allocate scene data");
    else if(s==astra_scene::Status::InvalidInput)fail(env,"java/lang/IllegalArgumentException","Invalid scene runtime input");
    else fail(env,"java/lang/IllegalStateException",s==astra_scene::Status::Limit?"Scene runtime limit exceeded":"Invalid scene runtime state or transform");
}
Slot* lookup(JNIEnv* env,jlong handle) {
    std::uint64_t v=static_cast<std::uint64_t>(handle);
    unsigned index=static_cast<unsigned>(v&0xffffffffu);
    std::uint32_t generation=static_cast<std::uint32_t>(v>>32);
    if(index==0||index>MaxScenes||!slots[index-1].scene||slots[index-1].generation!=generation){fail(env,"java/lang/IllegalStateException","Invalid or closed scene runtime");return nullptr;}
    Slot& s=slots[index-1];
    if(s.owner!=std::this_thread::get_id()){fail(env,"java/lang/IllegalStateException","Wrong scene runtime thread");return nullptr;}
    return &s;
}
}
extern "C" JNIEXPORT jlong JNICALL Java_com_astraforge_engine_core_NativeSceneRuntime_createNative(JNIEnv* env,jclass) {
    std::lock_guard<std::mutex> lock(mutex);
    for(unsigned i=0;i<MaxScenes;i++)if(slots[i].scene && slots[i].owner!=std::this_thread::get_id()) {
        fail(env,"java/lang/IllegalStateException","All script scenes must share one owning thread");return 0;
    }
    for(unsigned i=0;i<MaxScenes;i++)if(!slots[i].scene){
        auto* scene=new(std::nothrow) astra_scene::Runtime;
        if(!scene){fail(env,"java/lang/OutOfMemoryError","Cannot allocate scene runtime");return 0;}
        Slot& s=slots[i];s.scene=scene;s.owner=std::this_thread::get_id();if(++s.generation==0)++s.generation;
        return static_cast<jlong>((static_cast<std::uint64_t>(s.generation)<<32)|(i+1));
    }
    fail(env,"java/lang/IllegalStateException","Too many scene runtimes");return 0;
}
extern "C" JNIEXPORT void JNICALL Java_com_astraforge_engine_core_NativeSceneRuntime_closeNative(JNIEnv* env,jclass,jlong handle) {
    std::lock_guard<std::mutex> lock(mutex);Slot* s=lookup(env,handle);if(!s)return;
    delete s->scene;s->scene=nullptr;s->owner=std::thread::id();
}
extern "C" JNIEXPORT jint JNICALL Java_com_astraforge_engine_core_NativeSceneRuntime_addNodeNative(JNIEnv* env,jclass,jlong handle,jint parent,jfloatArray transform) {
    std::lock_guard<std::mutex> lock(mutex);Slot* slot=lookup(env,handle);if(!slot)return -1;
    if(!transform||env->GetArrayLength(transform)!=9){error(env,astra_scene::Status::InvalidInput);return -1;}
    jfloat values[9];env->GetFloatArrayRegion(transform,0,9,values);if(env->ExceptionCheck())return -1;
    AstraAnimationNode n{};n.parent=parent;
    for(int i=0;i<3;i++){n.position[i]=values[i];n.rotation[i]=values[i+3];n.scale[i]=values[i+6];}
    int index=-1;error(env,slot->scene->addNode(n,index));return index;
}
extern "C" JNIEXPORT jint JNICALL Java_com_astraforge_engine_core_NativeSceneRuntime_addAnimatedNodeNative(JNIEnv* env,jclass,jlong handle,jint parent,jfloatArray transform,jdouble duration,jboolean loop,jdoubleArray times,jfloatArray keys) {
    std::lock_guard<std::mutex> lock(mutex);Slot* slot=lookup(env,handle);if(!slot)return -1;
    if(!transform||!times||!keys||env->GetArrayLength(transform)!=9){error(env,astra_scene::Status::InvalidInput);return -1;}
    int n=env->GetArrayLength(times);if(n<2||n>astra_scene::MaxKeys||env->GetArrayLength(keys)!=n*9){error(env,astra_scene::Status::InvalidInput);return -1;}
    jfloat values[9],keyValues[astra_scene::MaxKeys*9];jdouble keyTimes[astra_scene::MaxKeys];
    env->GetFloatArrayRegion(transform,0,9,values);if(env->ExceptionCheck())return -1;
    env->GetFloatArrayRegion(keys,0,n*9,keyValues);if(env->ExceptionCheck())return -1;
    env->GetDoubleArrayRegion(times,0,n,keyTimes);if(env->ExceptionCheck())return -1;
    AstraAnimationKey local[astra_scene::MaxKeys]{};
    for(int k=0;k<n;k++) {local[k].time=keyTimes[k];for(int i=0;i<3;i++){local[k].position[i]=keyValues[k*9+i];local[k].rotation[i]=keyValues[k*9+3+i];local[k].scale[i]=keyValues[k*9+6+i];}}
    AstraAnimationNode node{};node.parent=parent;node.duration=duration;node.loop=loop!=JNI_FALSE;node.keyCount=n;node.keys=local;
    for(int i=0;i<3;i++){node.position[i]=values[i];node.rotation[i]=values[i+3];node.scale[i]=values[i+6];}
    int index=-1;error(env,slot->scene->addNode(node,index));return index;
}
extern "C" JNIEXPORT jint JNICALL Java_com_astraforge_engine_core_NativeSceneRuntime_addScriptNative(JNIEnv* env,jclass,jlong handle,jint node,jbyteArray source) {
    std::lock_guard<std::mutex> lock(mutex);Slot* slot=lookup(env,handle);if(!slot)return -1;
    if(!source){error(env,astra_scene::Status::InvalidInput);return -1;}
    jsize n=env->GetArrayLength(source);if(n<=0||n>static_cast<jsize>(astra_scene::MaxScriptBytes)){error(env,astra_scene::Status::InvalidInput);return -1;}
    int total=0;for(unsigned i=0;i<MaxScenes;i++)if(slots[i].scene)total+=slots[i].scene->scriptsCount();
    if(total>=32){error(env,astra_scene::Status::Limit);return -1;}
    try {
        std::vector<char> bytes(static_cast<std::size_t>(n));env->GetByteArrayRegion(source,0,n,reinterpret_cast<jbyte*>(bytes.data()));if(env->ExceptionCheck())return -1;
        astra_script::Status detail=astra_script::Status::NotReady;
        astra_scene::Status status=slot->scene->addScript(node,bytes.data(),bytes.size(),detail,{2*1024*1024,100});
        if(status==astra_scene::Status::ScriptFailure)return static_cast<jint>(detail);
        error(env,status);return status==astra_scene::Status::Ok?static_cast<jint>(detail):-1;
    }catch(const std::bad_alloc&){fail(env,"java/lang/OutOfMemoryError","Cannot allocate script source");return -1;}
}
extern "C" JNIEXPORT void JNICALL Java_com_astraforge_engine_core_NativeSceneRuntime_startNative(JNIEnv* env,jclass,jlong handle) {
    std::lock_guard<std::mutex> lock(mutex);Slot* slot=lookup(env,handle);if(slot)error(env,slot->scene->start());
}
extern "C" JNIEXPORT void JNICALL Java_com_astraforge_engine_core_NativeSceneRuntime_tickNative(JNIEnv* env,jclass,jlong handle,jdouble dt) {
    std::lock_guard<std::mutex> lock(mutex);Slot* slot=lookup(env,handle);if(slot)error(env,slot->scene->tick(dt));
}
extern "C" JNIEXPORT void JNICALL Java_com_astraforge_engine_core_NativeSceneRuntime_tickWithPhysicsNative(
    JNIEnv* env,jclass,jlong handle,jdouble dt,jfloatArray bodies,jintArray types,jfloatArray shapes,jintArray nodes,jintArray staticNodes) {
    std::lock_guard<std::mutex> lock(mutex);Slot* slot=lookup(env,handle);if(!slot)return;
    if(!bodies||!types||!shapes||!nodes||!staticNodes){error(env,astra_scene::Status::InvalidInput);return;}
    const jsize n=env->GetArrayLength(bodies),m=env->GetArrayLength(types);
    if(n%13 || n/13>128 || m>128 || env->GetArrayLength(shapes)!=m*10 || env->GetArrayLength(nodes)!=n/13 || env->GetArrayLength(staticNodes)!=m){error(env,astra_scene::Status::InvalidInput);return;}
    jfloat rawBodies[128*13],rawShapes[128*10];jint rawTypes[128],rawNodes[128],rawStaticNodes[128];int shapeTypes[128],bodyNodes[128],shapeNodes[128];
    if(n){env->GetFloatArrayRegion(bodies,0,n,rawBodies);env->GetIntArrayRegion(nodes,0,n/13,rawNodes);}
    if(m){env->GetIntArrayRegion(types,0,m,rawTypes);env->GetFloatArrayRegion(shapes,0,m*10,rawShapes);env->GetIntArrayRegion(staticNodes,0,m,rawStaticNodes);}
    if(env->ExceptionCheck())return;
    for(jsize i=0;i<m;i++){shapeTypes[i]=rawTypes[i];shapeNodes[i]=rawStaticNodes[i];}
    for(jsize i=0;i<n/13;i++)bodyNodes[i]=rawNodes[i];
    astra_script_physics::Snapshot snapshot;
    if(!snapshot.initialize(rawBodies,static_cast<std::size_t>(n/13),shapeTypes,rawShapes,static_cast<std::size_t>(m),bodyNodes,shapeNodes,slot->scene->nodeCount())) {
        error(env,astra_scene::Status::InvalidInput);return;
    }
    auto raycaster=snapshot.raycaster();error(env,slot->scene->tick(dt,&raycaster));
}
extern "C" JNIEXPORT jfloatArray JNICALL Java_com_astraforge_engine_core_NativeSceneRuntime_matricesNative(JNIEnv* env,jclass,jlong handle) {
    std::lock_guard<std::mutex> lock(mutex);Slot* slot=lookup(env,handle);if(!slot)return nullptr;
    float values[astra_scene::MaxNodes*16];const int count=slot->scene->nodeCount();
    if(!slot->scene->isRunning()){error(env,astra_scene::Status::InvalidState);return nullptr;}
    for(int i=0;i<count;i++)if(!slot->scene->matrix(i,values+i*16)){error(env,astra_scene::Status::InvalidState);return nullptr;}
    jfloatArray result=env->NewFloatArray(count*16);if(result&&count)env->SetFloatArrayRegion(result,0,count*16,values);return result;
}
extern "C" JNIEXPORT jintArray JNICALL Java_com_astraforge_engine_core_NativeSceneRuntime_scriptResultNative(JNIEnv* env,jclass,jlong handle,jint index) {
    std::lock_guard<std::mutex> lock(mutex);Slot* slot=lookup(env,handle);if(!slot)return nullptr;
    astra_scene::ScriptResult result{};if(!slot->scene->scriptResult(index,result)){error(env,astra_scene::Status::InvalidInput);return nullptr;}
    jint values[]={result.node,static_cast<jint>(result.status),result.enabled?1:0};jintArray out=env->NewIntArray(3);if(out)env->SetIntArrayRegion(out,0,3,values);return out;
}
