#include <jni.h>
#include <cstdint>
#include <new>
#include <vector>
#include "vehicle.hpp"

extern "C" JNIEXPORT jint JNICALL
Java_com_astraforge_engine_core_NativeVehicleSimulator_stepNative(
    JNIEnv* env, jclass, jfloatArray stateArray, jfloatArray configArray, jfloatArray wheelArray,
    jintArray shapeArray, jfloatArray shapeDataArray, jfloatArray meshVerticesArray, jintArray meshIndicesArray,
    jfloatArray controlArray, jboolean tracked, jfloat dt, jfloatArray sampleArray) {
    if(!stateArray||!configArray||!wheelArray||!shapeArray||!shapeDataArray||!controlArray||!sampleArray)return -1;
    jsize wheelLen=env->GetArrayLength(wheelArray),shapeCount=env->GetArrayLength(shapeArray);
    if(env->GetArrayLength(stateArray)!=13||env->GetArrayLength(configArray)!=7||env->GetArrayLength(controlArray)!=3
       ||wheelLen<=0||wheelLen%14||wheelLen/14>64||shapeCount>256||env->GetArrayLength(shapeDataArray)!=shapeCount*10
       ||env->GetArrayLength(sampleArray)!=(wheelLen/14)*11)return -1;
    try {
        jfloat rawState[13],rawConfig[7],rawControl[3];
        env->GetFloatArrayRegion(stateArray,0,13,rawState);env->GetFloatArrayRegion(configArray,0,7,rawConfig);
        env->GetFloatArrayRegion(controlArray,0,3,rawControl);
        std::vector<jfloat> wheelData(wheelLen),shapeData(shapeCount*10);
        std::vector<jint> shapes(shapeCount);
        env->GetFloatArrayRegion(wheelArray,0,wheelLen,wheelData.data());
        if(shapeCount){env->GetIntArrayRegion(shapeArray,0,shapeCount,shapes.data());env->GetFloatArrayRegion(shapeDataArray,0,shapeCount*10,shapeData.data());}
        if(env->ExceptionCheck())return -1;
        bool hasMesh=false;for(int type:shapes){if(type<0||type>3)return -1;if(type==3)hasMesh=true;}
        std::vector<jfloat> rawVerts;std::vector<jint> rawIdx;
        std::vector<astra_physics::Vec3> vertices;std::vector<std::uint32_t> indices;
        if(hasMesh) {
            if(!meshVerticesArray||!meshIndicesArray)return -1;
            jsize nv=env->GetArrayLength(meshVerticesArray),ni=env->GetArrayLength(meshIndicesArray);
            if(nv<=0||nv%3||nv>300000||ni<=0||ni%3||ni>150000)return -1;
            rawVerts.resize(nv);rawIdx.resize(ni);env->GetFloatArrayRegion(meshVerticesArray,0,nv,rawVerts.data());
            env->GetIntArrayRegion(meshIndicesArray,0,ni,rawIdx.data());if(env->ExceptionCheck())return -1;
            vertices.resize(nv/3);indices.resize(ni);
            for(jsize i=0;i<nv/3;i++)vertices[i]={rawVerts[3*i],rawVerts[3*i+1],rawVerts[3*i+2]};
            for(jsize i=0;i<ni;i++){if(rawIdx[i]<0)return -1;indices[i]=static_cast<std::uint32_t>(rawIdx[i]);}
        }
        astra_vehicle::State state{{rawState[0],rawState[1],rawState[2]}, {rawState[3],rawState[4],rawState[5],rawState[6]},
            {rawState[7],rawState[8],rawState[9]}, {rawState[10],rawState[11],rawState[12]}};
        astra_vehicle::Config cfg{rawConfig[0],{rawConfig[1],rawConfig[2],rawConfig[3]},{rawConfig[4],rawConfig[5],rawConfig[6]}};
        std::vector<astra_vehicle::Wheel> wheels(wheelLen/14);
        for(std::size_t i=0;i<wheels.size();i++) {
            const jfloat* p=&wheelData[i*14];if(p[13]!=-1 && p[13]!=0 && p[13]!=1)return -1;
            auto& w=wheels[i];w.anchor={p[0],p[1],p[2]};w.radius=p[3];w.restLength=p[4];w.spring=p[5];w.damper=p[6];
            w.maxSuspensionForce=p[7];w.friction=p[8];w.driveForce=p[9];w.lateralStiffness=p[10];w.brakeForce=p[11];w.maxSteerRadians=p[12];w.trackSide=(int)p[13];
        }
        std::vector<astra_physics::Collider> colliders(shapeCount);
        for(jsize i=0;i<shapeCount;i++) {
            const jfloat* p=&shapeData[i*10];auto& c=colliders[i];c.shape=static_cast<astra_physics::Shape>(shapes[i]);
            c.pose={{p[0],p[1],p[2]},{p[3],p[4],p[5],p[6]}};
            if(shapes[i]==0)c.halfExtents={p[7],p[8],p[9]};
            if(shapes[i]==1||shapes[i]==2)c.radius=p[7];
            if(shapes[i]==2)c.halfSegment=p[8];
            if(shapes[i]==3)c.mesh={vertices.data(),vertices.size(),indices.data(),indices.size()};
        }
        astra_vehicle::Controls control{rawControl[0],rawControl[1],rawControl[2],tracked!=0};
        std::vector<astra_vehicle::WheelSample> samples(wheels.size());
        if(astra_vehicle::step(state,cfg,wheels.data(),wheels.size(),colliders.data(),colliders.size(),control,dt,samples.data())!=astra_vehicle::StepStatus::Ok)return -1;
        jfloat resultState[13]={(jfloat)state.position.x,(jfloat)state.position.y,(jfloat)state.position.z,
            (jfloat)state.rotation.x,(jfloat)state.rotation.y,(jfloat)state.rotation.z,(jfloat)state.rotation.w,
            (jfloat)state.linearVelocity.x,(jfloat)state.linearVelocity.y,(jfloat)state.linearVelocity.z,
            (jfloat)state.angularVelocity.x,(jfloat)state.angularVelocity.y,(jfloat)state.angularVelocity.z};
        std::vector<jfloat> resultSamples(wheels.size()*11);
        for(std::size_t i=0;i<samples.size();i++) {
            auto& s=samples[i];jfloat* p=&resultSamples[i*11];p[0]=s.grounded?1.0f:0.0f;
            p[1]=(jfloat)s.point.x;p[2]=(jfloat)s.point.y;p[3]=(jfloat)s.point.z;p[4]=(jfloat)s.normal.x;p[5]=(jfloat)s.normal.y;p[6]=(jfloat)s.normal.z;
            p[7]=(jfloat)s.suspensionLength;p[8]=(jfloat)s.normalForce;p[9]=(jfloat)s.spinDelta;p[10]=s.grounded?(jfloat)s.colliderIndex:-1.0f;
        }
        env->SetFloatArrayRegion(stateArray,0,13,resultState);
        env->SetFloatArrayRegion(sampleArray,0,(jsize)resultSamples.size(),resultSamples.data());
        return env->ExceptionCheck()?-1:0;
    } catch(const std::bad_alloc&) {
        jclass error=env->FindClass("java/lang/OutOfMemoryError");if(error)env->ThrowNew(error,"Native vehicle query allocation failed");return -1;
    } catch(...) {return -1;}
}
