#include <jni.h>
#include <cstdint>
#include <new>
#include <array>
#include <optional>
#include <vector>
#include "sphere_world_query.hpp"

namespace {
bool same(JNIEnv* env,jobject a,jobject b) {return a && b && env->IsSameObject(a,b);}
// The mesh backing arrays stay alive for all borrowed Collider::mesh views.
struct WorldData {
    std::vector<jfloat> rawBodies;
    std::vector<astra_physics::Vec3> vertices;
    std::vector<std::uint32_t> indices;
    std::vector<astra_sphere_world::Body> bodies;
    std::vector<astra_physics::Collider> colliders;
};
bool decodeWorld(JNIEnv* env,jfloatArray bodyArray,jintArray shapeArray,jfloatArray shapeDataArray,
                 jfloatArray verticesArray,jintArray indicesArray,WorldData& world) {
    if(!bodyArray||!shapeArray||!shapeDataArray)return false;
    const jsize bodyLen=env->GetArrayLength(bodyArray),shapeCount=env->GetArrayLength(shapeArray);
    if(bodyLen%13||bodyLen/13>128||shapeCount>128||env->GetArrayLength(shapeDataArray)!=shapeCount*10)return false;
    world.rawBodies.resize(bodyLen);std::vector<jfloat> rawShapeData(shapeCount*10);std::vector<jint> types(shapeCount);
    if(bodyLen)env->GetFloatArrayRegion(bodyArray,0,bodyLen,world.rawBodies.data());
    if(shapeCount){env->GetIntArrayRegion(shapeArray,0,shapeCount,types.data());env->GetFloatArrayRegion(shapeDataArray,0,shapeCount*10,rawShapeData.data());}
    if(env->ExceptionCheck())return false;
    bool hasMesh=false;for(jint type:types){if(type<0||type>3)return false;if(type==3)hasMesh=true;}
    if(hasMesh) {
        if(!verticesArray||!indicesArray)return false;
        const jsize nv=env->GetArrayLength(verticesArray),ni=env->GetArrayLength(indicesArray);
        if(nv<=0||nv%3||nv>300000||ni<=0||ni%3||ni>150000)return false;
        std::vector<jfloat> v(nv);std::vector<jint> ix(ni);
        env->GetFloatArrayRegion(verticesArray,0,nv,v.data());env->GetIntArrayRegion(indicesArray,0,ni,ix.data());
        if(env->ExceptionCheck())return false;
        world.vertices.resize(nv/3);world.indices.resize(ni);
        for(jsize i=0;i<nv/3;i++)world.vertices[i]={v[3*i],v[3*i+1],v[3*i+2]};
        for(jsize i=0;i<ni;i++){if(ix[i]<0)return false;world.indices[i]=static_cast<std::uint32_t>(ix[i]);}
    }
    world.bodies.resize(bodyLen/13);
    for(std::size_t i=0;i<world.bodies.size();i++) {
        const jfloat* p=&world.rawBodies[13*i];auto& b=world.bodies[i];
        b.position={p[0],p[1],p[2]};b.velocity={p[3],p[4],p[5]};b.force={p[6],p[7],p[8]};
        b.radius=p[9];b.inverseMass=p[10];b.restitution=p[11];b.friction=p[12];
    }
    world.colliders.resize(shapeCount);
    for(jsize i=0;i<shapeCount;i++) {
        const jfloat* p=&rawShapeData[10*i];auto& c=world.colliders[i];c.shape=static_cast<astra_physics::Shape>(types[i]);
        c.pose={{p[0],p[1],p[2]},{p[3],p[4],p[5],p[6]}};
        if(types[i]==0)c.halfExtents={p[7],p[8],p[9]};
        if(types[i]==1||types[i]==2)c.radius=p[7];
        if(types[i]==2)c.halfSegment=p[8];
        if(types[i]==3)c.mesh={world.vertices.data(),world.vertices.size(),world.indices.data(),world.indices.size()};
    }
    return true;
}
jint stepWorld(JNIEnv* env,jfloatArray bodyArray,jfloatArray configArray,jint iterations,
    jintArray shapeArray,jfloatArray shapeDataArray,jfloatArray verticesArray,jintArray indicesArray,jfloatArray materialsArray,jfloat dt,
    jintArray eventIndices,jfloatArray eventData,jintArray eventSummary) {
    if(!bodyArray||!configArray||!shapeArray||!shapeDataArray)return -1;
    jsize bodyLen=env->GetArrayLength(bodyArray),shapeCount=env->GetArrayLength(shapeArray);
    if(bodyLen%13||bodyLen/13>128||shapeCount>128||env->GetArrayLength(shapeDataArray)!=shapeCount*10||env->GetArrayLength(configArray)!=4)return -1;
    if(materialsArray && env->GetArrayLength(materialsArray)!=shapeCount*2)return -1;
    bool report=eventIndices || eventData || eventSummary;jsize eventCapacity=0;
    if(report) {
        if(!eventIndices||!eventData||!eventSummary)return -1;
        jsize ni=env->GetArrayLength(eventIndices),nf=env->GetArrayLength(eventData);
        if(ni%4 || ni/4>static_cast<jsize>(astra_sphere_world::MaxContactEvents) || nf!=(ni/4)*7 || env->GetArrayLength(eventSummary)!=2)return -1;
        if(same(env,eventData,bodyArray)||same(env,eventData,configArray)||same(env,eventData,shapeDataArray)||same(env,eventData,verticesArray)||same(env,eventData,materialsArray)
            ||same(env,eventIndices,shapeArray)||same(env,eventIndices,indicesArray)||same(env,eventIndices,eventSummary)
            ||same(env,eventSummary,shapeArray)||same(env,eventSummary,indicesArray))return -1;
        eventCapacity=ni/4;
    }
    try {
        jfloat config[4];env->GetFloatArrayRegion(configArray,0,4,config);
        WorldData world;if(!decodeWorld(env,bodyArray,shapeArray,shapeDataArray,verticesArray,indicesArray,world))return -1;
        std::vector<jfloat> rawMaterials(materialsArray?shapeCount*2:0);
        if(materialsArray && shapeCount)env->GetFloatArrayRegion(materialsArray,0,shapeCount*2,rawMaterials.data());
        if(env->ExceptionCheck())return -1;
        std::vector<astra_sphere_world::SurfaceMaterial> materials(materialsArray?shapeCount:0);
        for(jsize i=0;i<shapeCount && materialsArray;i++)materials[i]={rawMaterials[i*2],rawMaterials[i*2+1]};
        astra_sphere_world::Config cfg{{config[0],config[1],config[2]},iterations,config[3]};astra_sphere_world::Stats stats;
        std::optional<std::array<astra_sphere_world::ContactEvent,astra_sphere_world::MaxContactEvents>> eventBuffer;
        if(report)eventBuffer.emplace();
        astra_sphere_world::ContactEvents events{report?eventBuffer->data():nullptr,static_cast<std::size_t>(eventCapacity),0,0};
        if(astra_sphere_world::step(world.bodies.data(),world.bodies.size(),world.colliders.data(),world.colliders.size(),cfg,dt,&stats,materialsArray?materials.data():nullptr,report?&events:nullptr)!=astra_sphere_world::StepStatus::Ok)return -1;
        for(std::size_t i=0;i<world.bodies.size();i++){
            jfloat* p=&world.rawBodies[i*13];const auto& b=world.bodies[i];
            p[0]=(jfloat)b.position.x;p[1]=(jfloat)b.position.y;p[2]=(jfloat)b.position.z;
            p[3]=(jfloat)b.velocity.x;p[4]=(jfloat)b.velocity.y;p[5]=(jfloat)b.velocity.z;
            p[6]=(jfloat)b.force.x;p[7]=(jfloat)b.force.y;p[8]=(jfloat)b.force.z;
        }
        if(bodyLen)env->SetFloatArrayRegion(bodyArray,0,bodyLen,world.rawBodies.data());
        if(env->ExceptionCheck())return -1;
        if(report) {
            jint indexValues[astra_sphere_world::MaxContactEvents*4];
            jfloat geometry[astra_sphere_world::MaxContactEvents*7];
            for(std::size_t i=0;i<events.count;i++) {
                const auto& ev=(*eventBuffer)[i];const auto& c=ev.contact;
                indexValues[i*4]=ev.collider>=0?1:0;indexValues[i*4+1]=ev.body;
                indexValues[i*4+2]=ev.collider>=0?ev.collider:ev.otherBody;indexValues[i*4+3]=c.triangle;
                geometry[i*7]=(jfloat)c.point.x;geometry[i*7+1]=(jfloat)c.point.y;geometry[i*7+2]=(jfloat)c.point.z;
                geometry[i*7+3]=(jfloat)c.normal.x;geometry[i*7+4]=(jfloat)c.normal.y;geometry[i*7+5]=(jfloat)c.normal.z;geometry[i*7+6]=(jfloat)c.penetration;
            }
            if(events.count) {
                env->SetIntArrayRegion(eventIndices,0,static_cast<jsize>(events.count*4),indexValues);if(env->ExceptionCheck())return -1;
                env->SetFloatArrayRegion(eventData,0,static_cast<jsize>(events.count*7),geometry);if(env->ExceptionCheck())return -1;
            }
            jint totals[]={static_cast<jint>(events.count),static_cast<jint>(events.total)};env->SetIntArrayRegion(eventSummary,0,2,totals);
        }
        return env->ExceptionCheck()?-1:static_cast<jint>(stats.contacts);
    }catch(const std::bad_alloc&){jclass error=env->FindClass("java/lang/OutOfMemoryError");if(error)env->ThrowNew(error,"Native sphere world allocation failed");return -1;}
    catch(...){return -1;}
}

} // namespace
extern "C" JNIEXPORT jint JNICALL
Java_com_astraforge_engine_core_NativeSphereWorld_stepNative(
    JNIEnv* env,jclass,jfloatArray bodies,jfloatArray config,jint iterations,jintArray types,
    jfloatArray shapes,jfloatArray vertices,jintArray indices,jfloatArray materials,jfloat dt) {
    return stepWorld(env,bodies,config,iterations,types,shapes,vertices,indices,materials,dt,nullptr,nullptr,nullptr);
}
extern "C" JNIEXPORT jint JNICALL
Java_com_astraforge_engine_core_NativeSphereWorld_stepWithContactsNative(
    JNIEnv* env,jclass,jfloatArray bodies,jfloatArray config,jint iterations,jintArray types,
    jfloatArray shapes,jfloatArray vertices,jintArray indices,jfloatArray materials,jfloat dt,
    jintArray eventIndices,jfloatArray eventData,jintArray summary) {
    // Explicit nulls are invalid; never silently degrade into the no-events path.
    if(!eventIndices||!eventData||!summary)return -1;
    return stepWorld(env,bodies,config,iterations,types,shapes,vertices,indices,materials,dt,eventIndices,eventData,summary);
}
extern "C" JNIEXPORT jint JNICALL
Java_com_astraforge_engine_core_NativeSphereWorld_raycastWorldNative(
    JNIEnv* env,jclass,jfloatArray bodies,jintArray types,jfloatArray shapes,
    jfloatArray vertices,jintArray indices,jfloatArray ray,jfloat maxDistance,jint ignoreBody,
    jintArray resultIndices,jfloatArray resultGeometry) {
    if(!bodies||!types||!shapes||!ray||!resultIndices||!resultGeometry ||
       env->GetArrayLength(ray)!=6||env->GetArrayLength(resultIndices)!=3||env->GetArrayLength(resultGeometry)!=7)return -1;
    if(same(env,resultIndices,types)||same(env,resultIndices,indices)||
       same(env,resultGeometry,bodies)||same(env,resultGeometry,shapes)||same(env,resultGeometry,vertices)||same(env,resultGeometry,ray))return -1;
    try {
        WorldData world;if(!decodeWorld(env,bodies,types,shapes,vertices,indices,world))return -1;
        jfloat data[6];env->GetFloatArrayRegion(ray,0,6,data);if(env->ExceptionCheck())return -1;
        astra_physics::Ray query{{data[0],data[1],data[2]},{data[3],data[4],data[5]},maxDistance};
        astra_sphere_world::WorldRayHit hit{};
        const auto status=astra_sphere_world::raycastWorld(world.bodies.data(),world.bodies.size(),world.colliders.data(),world.colliders.size(),query,ignoreBody,hit);
        if(status!=astra_physics::Status::Hit)return static_cast<jint>(status);
        const jint ids[]={(jint)hit.kind,hit.index,hit.hit.triangle};
        const jfloat geometry[]={(jfloat)hit.hit.distance,(jfloat)hit.hit.point.x,(jfloat)hit.hit.point.y,(jfloat)hit.hit.point.z,
            (jfloat)hit.hit.normal.x,(jfloat)hit.hit.normal.y,(jfloat)hit.hit.normal.z};
        env->SetIntArrayRegion(resultIndices,0,3,ids);if(env->ExceptionCheck())return -1;
        env->SetFloatArrayRegion(resultGeometry,0,7,geometry);if(env->ExceptionCheck())return -1;
        return 1;
    } catch(const std::bad_alloc&) {
        jclass error=env->FindClass("java/lang/OutOfMemoryError");if(error)env->ThrowNew(error,"Native sphere world query allocation failed");return -1;
    } catch(...) {return -1;}
}
extern "C" JNIEXPORT jint JNICALL
Java_com_astraforge_engine_core_NativeSphereWorld_raycastWorldBatchNative(
    JNIEnv* env,jclass,jfloatArray bodies,jintArray types,jfloatArray shapes,
    jfloatArray vertices,jintArray indices,jfloatArray rays,jintArray ignores,
    jintArray statuses,jintArray resultIndices,jfloatArray resultGeometry) {
    if(!bodies||!types||!shapes||!rays||!ignores||!statuses||!resultIndices||!resultGeometry)return -1;
    jsize rayCount=env->GetArrayLength(ignores);
    if(rayCount>static_cast<jsize>(astra_sphere_world::MaxWorldRays) || env->GetArrayLength(rays)!=rayCount*7 ||
       env->GetArrayLength(statuses)!=rayCount || env->GetArrayLength(resultIndices)!=rayCount*3 || env->GetArrayLength(resultGeometry)!=rayCount*7)return -1;
    if(same(env,statuses,types)||same(env,statuses,indices)||same(env,statuses,ignores)||same(env,statuses,resultIndices)||
       same(env,resultIndices,types)||same(env,resultIndices,indices)||same(env,resultIndices,ignores)||
       same(env,resultGeometry,bodies)||same(env,resultGeometry,shapes)||same(env,resultGeometry,vertices)||same(env,resultGeometry,rays))return -1;
    try {
        WorldData world;if(!decodeWorld(env,bodies,types,shapes,vertices,indices,world))return -1;
        std::array<jfloat,astra_sphere_world::MaxWorldRays*7> rawRays{};
        std::array<jint,astra_sphere_world::MaxWorldRays> rawIgnores{},rawStatuses{};
        if(rayCount) {
            env->GetFloatArrayRegion(rays,0,rayCount*7,rawRays.data());env->GetIntArrayRegion(ignores,0,rayCount,rawIgnores.data());
            if(env->ExceptionCheck())return -1;
        }
        std::array<astra_sphere_world::WorldRayQuery,astra_sphere_world::MaxWorldRays> queries{};
        std::array<astra_sphere_world::WorldRayHit,astra_sphere_world::MaxWorldRays> hits{};
        std::array<astra_physics::Status,astra_sphere_world::MaxWorldRays> hitStatuses{};
        for(jsize i=0;i<rayCount;i++) {
            const jfloat* r=&rawRays[i*7];queries[i]={{{r[0],r[1],r[2]},{r[3],r[4],r[5]},r[6]},rawIgnores[i]};
        }
        if(astra_sphere_world::raycastWorldBatch(world.bodies.data(),world.bodies.size(),world.colliders.data(),world.colliders.size(),
            queries.data(),static_cast<std::size_t>(rayCount),hits.data(),hitStatuses.data())!=astra_sphere_world::RayBatchStatus::Ok)return -1;
        std::array<jint,astra_sphere_world::MaxWorldRays*3> rawIds{};
        std::array<jfloat,astra_sphere_world::MaxWorldRays*7> rawGeometry{};
        for(jsize i=0;i<rayCount;i++) {
            rawStatuses[i]=static_cast<jint>(hitStatuses[i]);if(hitStatuses[i]!=astra_physics::Status::Hit)continue;
            const auto& h=hits[i];rawIds[i*3]=(jint)h.kind;rawIds[i*3+1]=h.index;rawIds[i*3+2]=h.hit.triangle;
            jfloat* g=&rawGeometry[i*7];g[0]=(jfloat)h.hit.distance;g[1]=(jfloat)h.hit.point.x;g[2]=(jfloat)h.hit.point.y;g[3]=(jfloat)h.hit.point.z;
            g[4]=(jfloat)h.hit.normal.x;g[5]=(jfloat)h.hit.normal.y;g[6]=(jfloat)h.hit.normal.z;
        }
        if(rayCount) {
            env->SetIntArrayRegion(statuses,0,rayCount,rawStatuses.data());if(env->ExceptionCheck())return -1;
            env->SetIntArrayRegion(resultIndices,0,rayCount*3,rawIds.data());if(env->ExceptionCheck())return -1;
            env->SetFloatArrayRegion(resultGeometry,0,rayCount*7,rawGeometry.data());if(env->ExceptionCheck())return -1;
        }
        return 0;
    } catch(const std::bad_alloc&) {
        jclass error=env->FindClass("java/lang/OutOfMemoryError");if(error)env->ThrowNew(error,"Native sphere world ray batch allocation failed");return -1;
    } catch(...) {return -1;}
}
