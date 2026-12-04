#include <jni.h>
#include <cstdint>
#include <cstring>
#include <cmath>
#include "project_animation.hpp"

// Each direct buffer is Java-owned. Fixed-width fields use native byte order;
// memcpy avoids alignment/packing assumptions across Android ABIs.
namespace {
static_assert(sizeof(float)==4 && sizeof(double)==8 && sizeof(std::int32_t)==4, "Unsupported binary layout");
constexpr int NODE_BYTES=60, KEY_BYTES=44, MATRIX_BYTES=64;
template<class T> T read(const unsigned char* p) { T v; std::memcpy(&v,p,sizeof(v)); return v; }
bool readVec(const unsigned char* p, float* out, bool positive) {
    for (int i=0;i<3;i++) {
        out[i]=read<float>(p+4*i);
        if (!std::isfinite(out[i]) || (positive && out[i]<=0)) return false;
    }
    return true;
}
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_astraforge_engine_core_NativeSceneAnimation_evaluateNative(
        JNIEnv* env, jclass, jobject nodeBuffer, jobject keyBuffer,
        jint count, jdouble time, jobject outputBuffer) {
    if (!nodeBuffer || !keyBuffer || !outputBuffer || count<0 || count>256 || !std::isfinite(time) || time<0) return JNI_FALSE;
    jlong nodeLen=env->GetDirectBufferCapacity(nodeBuffer), keyLen=env->GetDirectBufferCapacity(keyBuffer), outLen=env->GetDirectBufferCapacity(outputBuffer);
    if (nodeLen<(jlong)count*NODE_BYTES || keyLen<0 || keyLen%KEY_BYTES || keyLen>(jlong)256*64*KEY_BYTES || outLen<(jlong)count*MATRIX_BYTES) return JNI_FALSE;
    const auto* nodes=static_cast<const unsigned char*>(env->GetDirectBufferAddress(nodeBuffer));
    const auto* keys=static_cast<const unsigned char*>(env->GetDirectBufferAddress(keyBuffer));
    auto* output=static_cast<unsigned char*>(env->GetDirectBufferAddress(outputBuffer));
    if ((count && (!nodes || !output)) || (keyLen && !keys)) return JNI_FALSE;
    const int totalKeys=(int)(keyLen/KEY_BYTES);
    for (int i=0;i<count;i++) {
        const unsigned char* p=nodes+i*NODE_BYTES;
        const int parent=read<std::int32_t>(p), loop=read<std::int32_t>(p+48);
        const int first=read<std::int32_t>(p+52), keyCount=read<std::int32_t>(p+56);
        AstraAnimationNode n{}; n.parent=parent; n.duration=read<double>(p+40);
        if (parent < -1 || parent >= i || (loop!=0 && loop!=1) || first<0 || keyCount<0 || keyCount>64 || first>totalKeys || keyCount>totalKeys-first || keyCount==1 || !std::isfinite(n.duration) || (keyCount>0 && n.duration<=0)) return JNI_FALSE;
        if (!readVec(p+4,n.position,false) || !readVec(p+16,n.rotation,false) || !readVec(p+28,n.scale,true)) return JNI_FALSE;
        n.loop=loop!=0; n.keyCount=keyCount;
        AstraAnimationKey localKeys[64];
        for (int j=0;j<keyCount;j++) {
            const unsigned char* k=keys+(first+j)*KEY_BYTES;
            localKeys[j].time=read<double>(k);
            if (!std::isfinite(localKeys[j].time) || localKeys[j].time<0 || (j && localKeys[j].time<=localKeys[j-1].time) || localKeys[j].time>n.duration || !readVec(k+8,localKeys[j].position,false) || !readVec(k+20,localKeys[j].rotation,false) || !readVec(k+32,localKeys[j].scale,true)) return JNI_FALSE;
        }
        if (keyCount && (localKeys[0].time!=0 || localKeys[keyCount-1].time!=n.duration)) return JNI_FALSE;
        n.keys=keyCount ? localKeys : nullptr;
        float parentMatrix[16], world[16];
        if (parent>=0) std::memcpy(parentMatrix,output+parent*MATRIX_BYTES,MATRIX_BYTES);
        astraAnimateNode(n,time,parent>=0 ? parentMatrix : nullptr,world);
        for (float v : world) if (!std::isfinite(v)) return JNI_FALSE;
        std::memcpy(output+i*MATRIX_BYTES,world,MATRIX_BYTES);
    }
    return JNI_TRUE;
}
