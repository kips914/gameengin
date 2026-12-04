#include <jni.h>
#include <cstdint>
#include <new>
#include <vector>
#include "physics_queries.hpp"

using namespace astra_physics;

extern "C" JNIEXPORT jint JNICALL
Java_com_astraforge_engine_core_NativePhysicsQueries_raycastNative(
        JNIEnv* env, jclass, jint shape, jfloatArray poseArray, jfloatArray paramArray,
        jfloatArray verticesArray, jintArray indicesArray, jfloatArray rayArray,
        jfloat maxDistance, jfloatArray outputArray) {
    if (shape<0 || shape>3 || !poseArray || !paramArray || !rayArray || !outputArray) return -1;
    const int requiredParams=shape==0?3:shape==1?1:shape==2?2:0;
    if (env->GetArrayLength(poseArray)!=7 || env->GetArrayLength(paramArray)!=requiredParams || env->GetArrayLength(rayArray)!=6 || env->GetArrayLength(outputArray)<8) return -1;
    jfloat pose[7], param[3]={0,0,0}, ray[6];
    env->GetFloatArrayRegion(poseArray,0,7,pose);
    if(requiredParams) env->GetFloatArrayRegion(paramArray,0,requiredParams,param);
    env->GetFloatArrayRegion(rayArray,0,6,ray);
    if(env->ExceptionCheck()) return -1;
    try {
        Collider collider; collider.shape=static_cast<Shape>(shape);
        collider.pose.position={pose[0],pose[1],pose[2]};collider.pose.rotation={pose[3],pose[4],pose[5],pose[6]};
        if(shape==0)collider.halfExtents={param[0],param[1],param[2]};
        if(shape==1||shape==2)collider.radius=param[0];
        if(shape==2)collider.halfSegment=param[1];
        std::vector<jfloat> rawVertices;std::vector<jint> rawIndices;
        std::vector<Vec3> vertices;std::vector<std::uint32_t> indices;
        if(shape==3) {
            if(!verticesArray||!indicesArray)return -1;
            jsize nv=env->GetArrayLength(verticesArray), ni=env->GetArrayLength(indicesArray);
            if(nv<=0 || nv%3 || nv>300000 || ni<=0 || ni%3 || ni>150000) return -1;
            rawVertices.resize(nv);rawIndices.resize(ni);
            env->GetFloatArrayRegion(verticesArray,0,nv,rawVertices.data());env->GetIntArrayRegion(indicesArray,0,ni,rawIndices.data());
            if(env->ExceptionCheck())return -1;
            vertices.resize(nv/3);indices.resize(ni);
            for(jsize i=0;i<nv/3;i++)vertices[i]={rawVertices[3*i],rawVertices[3*i+1],rawVertices[3*i+2]};
            for(jsize i=0;i<ni;i++) {if(rawIndices[i]<0)return -1;indices[i]=static_cast<std::uint32_t>(rawIndices[i]);}
            collider.mesh={vertices.data(),vertices.size(),indices.data(),indices.size()};
        }
        Ray input{{ray[0],ray[1],ray[2]},{ray[3],ray[4],ray[5]},maxDistance};Hit hit;
        Status status=raycast(collider,input,hit);
        if(status==Status::Hit) {
            jfloat result[8]={(jfloat)hit.distance,(jfloat)hit.point.x,(jfloat)hit.point.y,(jfloat)hit.point.z,
                              (jfloat)hit.normal.x,(jfloat)hit.normal.y,(jfloat)hit.normal.z,(jfloat)hit.triangle};
            env->SetFloatArrayRegion(outputArray,0,8,result);
            if(env->ExceptionCheck())return -1;
        }
        return static_cast<jint>(status);
    } catch(const std::bad_alloc&) {
        jclass error=env->FindClass("java/lang/OutOfMemoryError");
        if(error)env->ThrowNew(error,"Native ray query allocation failed");
        return -1;
    } catch(...) { return -1; }
}
