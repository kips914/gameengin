#include "engine/native/sphere_world_query.hpp"
#include <cassert>
#include <cmath>
#include <limits>
#include <vector>
using namespace astra_sphere_world;
int main() {
    Body bodies[2];bodies[0].position={3,0,0};bodies[1].position={6,0,0};
    Collider boxes[2];for(auto& box:boxes){box.shape=astra_physics::Shape::Box;box.halfExtents={.5,.5,.5};}
    boxes[0].pose.position={3,0,0};boxes[1].pose.position={10,0,0};
    astra_physics::Ray ray{{0,0,0},{3,0,0},20};WorldRayHit hit;
    assert(raycastWorld(bodies,2,boxes,2,ray,-1,hit)==astra_physics::Status::Hit);
    assert(hit.kind==RayHitKind::Body && hit.index==0 && std::abs(hit.hit.distance-2.5)<1e-9 && hit.hit.normal.x<-.99);
    assert(raycastWorldFiltered(bodies,2,boxes,2,ray,-1,RayBodies,hit)==astra_physics::Status::Hit && hit.kind==RayHitKind::Body && hit.index==0);
    assert(raycastWorldFiltered(bodies,2,boxes,2,ray,-1,RayStatics,hit)==astra_physics::Status::Hit && hit.kind==RayHitKind::Static && hit.index==0);
    assert(raycastWorldFiltered(bodies,2,boxes,2,ray,0,RayBodies,hit)==astra_physics::Status::Hit && hit.kind==RayHitKind::Body && hit.index==1);
    assert(raycastWorldFiltered(bodies,2,boxes,2,ray,0,RayAll,hit)==astra_physics::Status::Hit && hit.kind==RayHitKind::Static && hit.index==0);
    hit.index=77;hit.hit.distance=88;
    for(int mask:{-1,0,4,255})assert(raycastWorldFiltered(bodies,2,boxes,2,ray,-1,mask,hit)==astra_physics::Status::Invalid && hit.index==77 && hit.hit.distance==88);
    boxes[1].pose.rotation={0,0,0,0};
    assert(raycastWorldFiltered(bodies,2,boxes,2,ray,-1,RayBodies,hit)==astra_physics::Status::Invalid && hit.index==77);
    boxes[1].pose.rotation={0,0,0,1};bodies[1].radius=0;
    assert(raycastWorldFiltered(bodies,2,boxes,2,ray,-1,RayStatics,hit)==astra_physics::Status::Invalid && hit.index==77);
    bodies[1].radius=.5;
    assert(raycastWorldFiltered(bodies,2,boxes,2,ray,2,RayStatics,hit)==astra_physics::Status::Invalid && hit.index==77);
    assert(raycastWorldFiltered(nullptr,0,nullptr,0,ray,-1,RayBodies,hit)==astra_physics::Status::Miss && hit.index==77);
    assert(raycastWorld(bodies,2,boxes,2,ray,0,hit)==astra_physics::Status::Hit && hit.kind==RayHitKind::Static && hit.index==0);
    boxes[0].pose.position.x=20;assert(raycastWorld(bodies,2,boxes,2,ray,0,hit)==astra_physics::Status::Hit && hit.kind==RayHitKind::Body && hit.index==1);
    ray.origin={6,0,0};assert(raycastWorld(bodies,2,boxes,2,ray,-1,hit)==astra_physics::Status::Hit && hit.kind==RayHitKind::Body && hit.index==1 && std::abs(hit.hit.distance-.5)<1e-9);
    ray={{0,0,0},{0,1,0},20};hit.index=42;hit.hit.distance=7;
    assert(raycastWorld(bodies,2,boxes,2,ray,-1,hit)==astra_physics::Status::Miss && hit.index==42 && hit.hit.distance==7);
    ray={{0,0,0},{1,0,0},20};bodies[1].radius=0;
    assert(raycastWorld(bodies,2,boxes,2,ray,-1,hit)==astra_physics::Status::Invalid && hit.index==42 && hit.hit.distance==7);
    bodies[1].radius=.5;boxes[1].pose.rotation={0,0,0,0};
    assert(raycastWorld(bodies,2,boxes,2,ray,-1,hit)==astra_physics::Status::Invalid && hit.index==42);
    boxes[1].pose.rotation={0,0,0,1};
    assert(raycastWorld(bodies,2,boxes,2,ray,2,hit)==astra_physics::Status::Invalid);
    assert(raycastWorld(nullptr,1,boxes,2,ray,-1,hit)==astra_physics::Status::Invalid);
    assert(raycastWorld(bodies,129,boxes,2,ray,-1,hit)==astra_physics::Status::Invalid);
    assert(raycastWorld(nullptr,0,nullptr,0,ray,-1,hit)==astra_physics::Status::Miss);
    ray.direction={0,0,0};assert(raycastWorld(nullptr,0,nullptr,0,ray,-1,hit)==astra_physics::Status::Invalid);
    Collider capsule;capsule.shape=astra_physics::Shape::Capsule;capsule.radius=.5;capsule.halfSegment=1;
    ray={{0,3,0},{0,-1,0},10};assert(raycastWorld(nullptr,0,&capsule,1,ray,-1,hit)==astra_physics::Status::Hit);
    assert(hit.kind==RayHitKind::Static && hit.index==0 && std::abs(hit.hit.distance-1.5)<1e-9 && hit.hit.normal.y>.99);
    // Two-sided triangle hit retains its original winding and triangle index.
    astra_physics::Vec3 vertices[]={{0,-1,-1},{0,1,-1},{0,0,1}};std::uint32_t indices[]={0,1,2};
    Collider mesh;mesh.shape=astra_physics::Shape::Mesh;mesh.pose.position={2,0,0};mesh.mesh={vertices,3,indices,3};
    ray={{0,0,0},{1,0,0},10};assert(raycastWorld(nullptr,0,&mesh,1,ray,-1,hit)==astra_physics::Status::Hit);
    assert(hit.kind==RayHitKind::Static && hit.index==0 && hit.hit.triangle==0 && hit.hit.normal.x>.99 && std::abs(hit.hit.distance-2)<1e-9);
    // The shared mesh is counted per instance, even when the ray hit an earlier collider.
    std::vector<std::uint32_t> manyIndices(150000);for(std::size_t i=0;i<manyIndices.size();i++)manyIndices[i]=i%3;
    Collider meshes[3]={mesh,mesh,mesh};for(auto& c:meshes)c.mesh={vertices,3,manyIndices.data(),manyIndices.size()};
    hit.index=77;hit.hit.distance=88;
    assert(raycastWorld(bodies,2,meshes,3,ray,-1,hit)==astra_physics::Status::Invalid && hit.index==77 && hit.hit.distance==88);
    std::vector<astra_physics::Vec3> manyVertices(100000);for(auto& v:manyVertices)v={0,1,0};
    for(auto& c:meshes)c.mesh={manyVertices.data(),manyVertices.size(),indices,3};
    assert(raycastWorld(bodies,2,meshes,3,ray,-1,hit)==astra_physics::Status::Invalid && hit.index==77 && hit.hit.distance==88);
    Body maxBodies[128];Collider maxStatics[128];
    for(int i=0;i<128;i++) {maxBodies[i].position={1000.0+10*i,0,0};maxStatics[i]=boxes[0];maxStatics[i].pose.position={-1000.0-10*i,0,0};}
    ray={{0,0,0},{1,0,0},3000};assert(raycastWorld(maxBodies,128,maxStatics,128,ray,0,hit)==astra_physics::Status::Hit);
    assert(hit.kind==RayHitKind::Body && hit.index==1 && std::abs(hit.hit.distance-1009.5)<1e-9);
    WorldRayQuery queries[65]{};WorldRayHit hits[65];astra_physics::Status results[65];
    for(int i=0;i<65;i++){queries[i]={ray,-1};hits[i].index=77;results[i]=astra_physics::Status::Invalid;}
    queries[1].ray.direction={0,1,0};queries[2].ignoreBody=0;
    assert(raycastWorldBatch(maxBodies,128,maxStatics,128,queries,3,hits,results)==RayBatchStatus::Ok);
    assert(results[0]==astra_physics::Status::Hit && hits[0].index==0);
    assert(results[1]==astra_physics::Status::Miss && hits[1].index==77);
    assert(results[2]==astra_physics::Status::Hit && hits[2].index==1);
    hits[0].index=77;results[0]=astra_physics::Status::Miss;queries[2].ray.direction={0,0,0};
    assert(raycastWorldBatch(maxBodies,128,maxStatics,128,queries,3,hits,results)==RayBatchStatus::Invalid);
    assert(hits[0].index==77 && results[0]==astra_physics::Status::Miss);
    // Inputs may be individually valid yet a computed hit can exceed coordinate limits.
    Body extreme[2];extreme[0].position={3,0,0};extreme[1].position={1e9,0,0};
    WorldRayQuery extremeQueries[2]={{{{0,0,0},{1,0,0},10},-1},{{{1e9,0,0},{1,0,0},1},-1}};
    assert(raycastWorldBatch(extreme,2,nullptr,0,extremeQueries,2,hits,results)==RayBatchStatus::Invalid);
    assert(hits[0].index==77 && results[0]==astra_physics::Status::Miss);
    assert(raycastWorldBatch(maxBodies,128,maxStatics,128,queries,65,hits,results)==RayBatchStatus::Invalid);
    assert(raycastWorldBatch(maxBodies,128,maxStatics,128,nullptr,0,nullptr,nullptr)==RayBatchStatus::Ok);
    maxBodies[127].radius=0;
    assert(raycastWorldBatch(maxBodies,128,maxStatics,128,nullptr,0,nullptr,nullptr)==RayBatchStatus::Invalid);
    maxBodies[127].radius=.5;
    for(auto& q:queries)q={ray,-1};
    for(auto& c:meshes)c.mesh={vertices,3,manyIndices.data(),manyIndices.size()};
    assert(raycastWorldBatch(nullptr,0,meshes,2,queries,20,hits,results)==RayBatchStatus::Ok); // 2 million triangles
    assert(raycastWorldBatch(nullptr,0,meshes,2,queries,21,hits,results)==RayBatchStatus::Invalid); // 2.1 million triangles
    for(auto& c:meshes)c.mesh={manyVertices.data(),manyVertices.size(),indices,3};
    assert(raycastWorldBatch(nullptr,0,meshes,2,queries,20,hits,results)==RayBatchStatus::Ok); // 4 million vertices
    assert(raycastWorldBatch(nullptr,0,meshes,2,queries,21,hits,results)==RayBatchStatus::Invalid); // 4.2 million vertices
}
