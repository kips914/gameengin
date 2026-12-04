#pragma once
#include "project_sphere_physics.hpp"
#include "script_runtime.hpp"
#include <cstddef>

// Synchronous adapters for Script::tick. Borrowed state must not be mutated
// until the update completes. Exported project physics supports primitives
// only: meshes are deliberately not accepted in Java's snapshot.
namespace astra_script_physics {
inline int convert(astra_physics::Status status,const astra_sphere_world::WorldRayHit& source,astra_script::RayHit& out) {
    if(status!=astra_physics::Status::Hit)return static_cast<int>(status);
    out.kind=static_cast<int>(source.kind);out.index=source.index;out.distance=source.hit.distance;
    out.point[0]=source.hit.point.x;out.point[1]=source.hit.point.y;out.point[2]=source.hit.point.z;
    out.normal[0]=source.hit.normal.x;out.normal[1]=source.hit.normal.y;out.normal[2]=source.hit.normal.z;
    return 1;
}
inline astra_physics::Ray makeRay(const double r[7]) {return {{r[0],r[1],r[2]},{r[3],r[4],r[5]},r[6]};}
inline int projectFiltered(void* data,const double ray[7],int ignore,int mask,astra_script::RayHit& out) {
    const auto* physics=static_cast<const AstraProjectSpherePhysics*>(data);
    astra_sphere_world::WorldRayHit hit{};auto status=physics->raycastFiltered(makeRay(ray),ignore,mask,hit);
    int result=convert(status,hit,out);
    if(result==1)out.nodeIndex=physics->entityForHit(hit);
    return result;
}
inline int projectQuery(void* data,const double ray[7],int ignore,astra_script::RayHit& out) {
    return projectFiltered(data,ray,ignore,astra_sphere_world::RayAll,out);
}
inline void copyBody(const astra_sphere_world::Body& src,astra_script::BodyView& dst) {
    dst.position[0]=src.position.x;dst.position[1]=src.position.y;dst.position[2]=src.position.z;
    dst.velocity[0]=src.velocity.x;dst.velocity[1]=src.velocity.y;dst.velocity[2]=src.velocity.z;dst.radius=src.radius;
}
inline bool projectBody(void* data,int index,astra_script::BodyView& out) {
    astra_sphere_world::Body body{};
    if(!static_cast<const AstraProjectSpherePhysics*>(data)->bodyAt(index,body))return false;
    copyBody(body,out);out.nodeIndex=static_cast<const AstraProjectSpherePhysics*>(data)->nodeForBody(index);return true;
}
inline astra_script::Raycaster project(AstraProjectSpherePhysics& physics) {return {&physics,projectQuery,physics.bodyCount(),projectBody,projectFiltered};}

struct Snapshot {
    astra_sphere_world::Body bodies[128]{};
    int nodes[128]{},shapeNodes[128]{};
    astra_physics::Collider shapes[128]{};
    std::size_t bodyCount=0,shapeCount=0;
    bool initialize(const float* rawBodies,std::size_t n,const int* types,const float* rawShapes,std::size_t m,const int* bodyNodes,const int* staticNodes,int nodeCount) {
        if(n>128 || m>128 || nodeCount<0 || nodeCount>256 || (n&&(!rawBodies||!bodyNodes)) || (m&&(!types||!rawShapes||!staticNodes)))return false;
        for(std::size_t i=0;i<n;i++) {
            if(bodyNodes[i]<-1 || bodyNodes[i]>=nodeCount)return false;
            if(bodyNodes[i]>=0)for(std::size_t j=0;j<i;j++)if(bodyNodes[j]==bodyNodes[i])return false;
            nodes[i]=bodyNodes[i];
        }
        for(std::size_t i=0;i<m;i++) {
            if(staticNodes[i]<-1 || staticNodes[i]>=nodeCount)return false;
            if(staticNodes[i]>=0) {
                for(std::size_t j=0;j<n;j++)if(bodyNodes[j]==staticNodes[i])return false;
                for(std::size_t j=0;j<i;j++)if(staticNodes[j]==staticNodes[i])return false;
            }
            shapeNodes[i]=staticNodes[i];
        }
        bodyCount=n;shapeCount=m;
        for(std::size_t i=0;i<n;i++) {
            const float* p=rawBodies+13*i;auto& b=bodies[i];
            b.position={p[0],p[1],p[2]};b.velocity={p[3],p[4],p[5]};b.force={p[6],p[7],p[8]};
            b.radius=p[9];b.inverseMass=p[10];b.restitution=p[11];b.friction=p[12];
        }
        for(std::size_t i=0;i<m;i++) {
            if(types[i]<0 || types[i]>2)return false;
            const float* p=rawShapes+10*i;auto& c=shapes[i];c.shape=static_cast<astra_physics::Shape>(types[i]);
            c.pose={{p[0],p[1],p[2]},{p[3],p[4],p[5],p[6]}};
            if(types[i]==0)c.halfExtents={p[7],p[8],p[9]};
            if(types[i]==1||types[i]==2)c.radius=p[7];
            if(types[i]==2)c.halfSegment=p[8];
        }
        return astra_sphere_world::raycastWorldBatch(bodies,bodyCount,shapes,shapeCount,nullptr,0,nullptr,nullptr)==astra_sphere_world::RayBatchStatus::Ok;
    }
    static int filtered(void* data,const double ray[7],int ignore,int mask,astra_script::RayHit& out) {
        const auto* snapshot=static_cast<const Snapshot*>(data);astra_sphere_world::WorldRayHit hit{};
        auto status=astra_sphere_world::raycastWorldFiltered(snapshot->bodies,snapshot->bodyCount,snapshot->shapes,snapshot->shapeCount,makeRay(ray),ignore,mask,hit);
        int result=convert(status,hit,out);
        if(result==1) {
            if(hit.index<0)return -1;
            auto index=static_cast<std::size_t>(hit.index);
            if(hit.kind==astra_sphere_world::RayHitKind::Body && index<snapshot->bodyCount)out.nodeIndex=snapshot->nodes[index];
            else if(hit.kind==astra_sphere_world::RayHitKind::Static && index<snapshot->shapeCount)out.nodeIndex=snapshot->shapeNodes[index];
            else return -1;
        }
        return result;
    }
    static int query(void* data,const double ray[7],int ignore,astra_script::RayHit& out) {
        return filtered(data,ray,ignore,astra_sphere_world::RayAll,out);
    }
    static bool body(void* data,int index,astra_script::BodyView& out) {
        const auto* snapshot=static_cast<const Snapshot*>(data);
        if(index<0 || static_cast<std::size_t>(index)>=snapshot->bodyCount)return false;
        copyBody(snapshot->bodies[index],out);out.nodeIndex=snapshot->nodes[index];return true;
    }
    astra_script::Raycaster raycaster() {return {this,query,static_cast<int>(bodyCount),body,filtered};}
};
}
