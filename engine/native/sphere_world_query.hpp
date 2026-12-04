#pragma once
#include "sphere_world.hpp"
#include <array>

// Read-only experimental query over the same borrowed arrays as sphere_world::step.
// It is not connected to project scripts, editor physics or the demo world.
namespace astra_sphere_world {
enum class RayHitKind {Body=0, Static=1};
struct WorldRayHit {astra_physics::Hit hit{};RayHitKind kind=RayHitKind::Body;int index=-1;};
struct WorldRayQuery {astra_physics::Ray ray{};int ignoreBody=-1;};
constexpr int RayBodies=1, RayStatics=2, RayAll=RayBodies|RayStatics;
constexpr std::size_t MaxWorldRays=64, MaxBatchTriangleWork=2000000, MaxBatchVertexWork=4000000;
enum class RayBatchStatus {Invalid=-1, Ok=0};
namespace world_query_detail {
inline bool validWorld(const Body* bodies,std::size_t count,const Collider* statics,std::size_t staticCount,
                       std::size_t& vertices,std::size_t& triangles,std::array<astra_physics::Quat,128>& rotations) {
    if(count>128 || staticCount>128 || (count&&!bodies) || (staticCount&&!statics))return false;
    for(std::size_t i=0;i<count;i++)if(!validBody(bodies[i]))return false;
    vertices=triangles=0;
    for(std::size_t i=0;i<staticCount;i++) {
        if(!astra_physics::colliderValid(statics[i],rotations[i]))return false;
        if(statics[i].shape==astra_physics::Shape::Mesh) {
            vertices+=statics[i].mesh.vertexCount;triangles+=statics[i].mesh.indexCount/3;
            if(vertices>200000||triangles>100000)return false;
        }
    }
    return true;
}
inline bool validQuery(const WorldRayQuery& query,std::size_t count,astra_physics::Vec3& direction) {
    return query.ignoreBody>=-1 && (query.ignoreBody<0 || (std::size_t)query.ignoreBody<count) && astra_physics::rayValid(query.ray,direction);
}
inline astra_physics::Status cast(const Body* bodies,std::size_t count,const Collider* statics,std::size_t staticCount,
                                 const std::array<astra_physics::Quat,128>& rotations,const WorldRayQuery& query,
                                 astra_physics::Vec3 direction,WorldRayHit& out,int mask=RayAll) {
    bool found=false;WorldRayHit best{};
    for(std::size_t i=0;(mask&RayBodies) && i<count;i++) {
        if((int)i==query.ignoreBody)continue;
        astra_physics::Hit candidate{};const auto status=astra_physics::ray_detail::validatedRaycast(asSphere(bodies[i]),query.ray,{},direction,candidate);
        if(status==astra_physics::Status::Invalid)return status;
        if(status==astra_physics::Status::Hit && (!found||candidate.distance<best.hit.distance)) {
            best={candidate,RayHitKind::Body,(int)i};found=true;
        }
    }
    for(std::size_t i=0;(mask&RayStatics) && i<staticCount;i++) {
        astra_physics::Hit candidate{};const auto status=astra_physics::ray_detail::validatedRaycast(statics[i],query.ray,rotations[i],direction,candidate);
        if(status==astra_physics::Status::Invalid)return status;
        if(status==astra_physics::Status::Hit && (!found||candidate.distance<best.hit.distance)) {
            best={candidate,RayHitKind::Static,(int)i};found=true;
        }
    }
    if(!found)return astra_physics::Status::Miss;
    out=best;return astra_physics::Status::Hit;
}
}
// On Invalid or Miss `out` remains unchanged. Ignore may be -1 or a body
// index; ignored bodies are still validated. Ties prefer bodies in ascending
// order, then statics in ascending order. Rays originating inside a solid report
// its exit. Meshes are two-sided; triangle normals follow original winding.
// mask selects bodies (1), statics (2), or both (3). The entire world and
// ignoreBody are validated even when excluded; Invalid/Miss leave out intact.
inline astra_physics::Status raycastWorldFiltered(const Body* bodies,std::size_t count,
    const Collider* statics,std::size_t staticCount,const astra_physics::Ray& ray,
    int ignoreBody,int mask,WorldRayHit& out) {
    const WorldRayQuery query{ray,ignoreBody};std::size_t vertices=0,triangles=0;
    std::array<astra_physics::Quat,128> rotations{};astra_physics::Vec3 direction{};
    if(mask<RayBodies || mask>RayAll || !world_query_detail::validQuery(query,count,direction) ||
       !world_query_detail::validWorld(bodies,count,statics,staticCount,vertices,triangles,rotations))return astra_physics::Status::Invalid;
    return world_query_detail::cast(bodies,count,statics,staticCount,rotations,query,direction,out,mask);
}
inline astra_physics::Status raycastWorld(const Body* bodies,std::size_t count,
    const Collider* statics,std::size_t staticCount,const astra_physics::Ray& ray,
    int ignoreBody,WorldRayHit& out) {
    return raycastWorldFiltered(bodies,count,statics,staticCount,ray,ignoreBody,RayAll,out);
}
// Maximum 64 queries. No allocation. On Invalid both output arrays remain
// unchanged, including when a later query is invalid. On success, results[i]
// is Hit or Miss; hits[i] is written only for Hit. Even a zero-query batch
// validates the world. Output arrays must not overlap inputs or each other.
// The conservative mesh work limits bound aggregate batch geometry and triangle tests.
inline RayBatchStatus raycastWorldBatch(const Body* bodies,std::size_t count,const Collider* statics,std::size_t staticCount,
    const WorldRayQuery* queries,std::size_t queryCount,WorldRayHit* hits,astra_physics::Status* results) {
    if(queryCount>MaxWorldRays || (queryCount&&(!queries||!hits||!results)))return RayBatchStatus::Invalid;
    std::size_t vertices=0,triangles=0;std::array<astra_physics::Quat,128> rotations{};
    if(!world_query_detail::validWorld(bodies,count,statics,staticCount,vertices,triangles,rotations) ||
       vertices*queryCount>MaxBatchVertexWork || triangles*queryCount>MaxBatchTriangleWork)return RayBatchStatus::Invalid;
    std::array<WorldRayHit,MaxWorldRays> stagedHits{};std::array<astra_physics::Status,MaxWorldRays> stagedStatus{};
    for(std::size_t i=0;i<queryCount;i++) {
        astra_physics::Vec3 direction{};
        if(!world_query_detail::validQuery(queries[i],count,direction))return RayBatchStatus::Invalid;
        stagedStatus[i]=world_query_detail::cast(bodies,count,statics,staticCount,rotations,queries[i],direction,stagedHits[i]);
        if(stagedStatus[i]==astra_physics::Status::Invalid)return RayBatchStatus::Invalid;
    }
    for(std::size_t i=0;i<queryCount;i++){if(stagedStatus[i]==astra_physics::Status::Hit)hits[i]=stagedHits[i];results[i]=stagedStatus[i];}
    return RayBatchStatus::Ok;
}
}
