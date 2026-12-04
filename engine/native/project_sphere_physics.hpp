#pragma once
#include "sphere_world_query.hpp"
#include <algorithm>
#include <cmath>
#include <vector>

// Windows project adapter for the same packed data and fixed step as
// ProjectSpherePhysics/NativeSphereWorld on Android. No interpolation.
class AstraProjectSpherePhysics {
    std::vector<float> packed;
    std::vector<int> entityIds,staticEntityIds;
    std::vector<astra_physics::Collider> statics;
    std::vector<astra_sphere_world::SurfaceMaterial> materials;
    double accumulator=0;
    astra_sphere_world::Body unpackBody(std::size_t i) const {
        const float* p=&packed[i*13];astra_sphere_world::Body b;
        b.position={p[0],p[1],p[2]};b.velocity={p[3],p[4],p[5]};b.force={p[6],p[7],p[8]};
        b.radius=p[9];b.inverseMass=p[10];b.restitution=p[11];b.friction=p[12];return b;
    }
    void unpackBodies(astra_sphere_world::Body* bodies) const {
        for(std::size_t i=0;i<entityIds.size();i++)bodies[i]=unpackBody(i);
    }
public:
    // Validate completely before replacing the previous world. Data and node
    // arrays are copied; unmapped static colliders use -1. The caller must
    // serialize initialization with all queries and steps.
    bool initialize(const float* data,const int* entities,int count,const int* types,const float* shapes,int staticCount,const float* surfaceMaterials=nullptr,const int* staticEntities=nullptr) {
        if(count<0 || count>128 || staticCount<0 || staticCount>128 ||
           (count&&(!data||!entities)) || (staticCount&&(!types||!shapes)))return false;
        astra_sphere_world::Body bodyValues[128]{};
        astra_physics::Collider shapeValues[128]{};
        for(int i=0;i<count;i++) {
            if(entities[i]<0 || entities[i]>=256)return false;
            for(int j=0;j<i;j++)if(entities[i]==entities[j])return false;
            const float* p=data+i*13;auto& b=bodyValues[i];
            b.position={p[0],p[1],p[2]};b.velocity={p[3],p[4],p[5]};b.force={p[6],p[7],p[8]};
            b.radius=p[9];b.inverseMass=p[10];b.restitution=p[11];b.friction=p[12];
        }
        for(int i=0;i<staticCount;i++) {
            int node=staticEntities?staticEntities[i]:-1;
            if(node< -1 || node>=256 || types[i]<0 || types[i]>2)return false;
            if(node>=0) {
                for(int j=0;j<count;j++)if(node==entities[j])return false;
                for(int j=0;j<i;j++)if(node==staticEntities[j])return false;
            }
            if(surfaceMaterials && (!astra_sphere_world::bounded(surfaceMaterials[2*i],0,1) || !astra_sphere_world::bounded(surfaceMaterials[2*i+1],0,2)))return false;
            const float* p=shapes+i*10;auto& c=shapeValues[i];
            c.shape=static_cast<astra_physics::Shape>(types[i]);c.pose={{p[0],p[1],p[2]},{p[3],p[4],p[5],p[6]}};
            if(types[i]==0)c.halfExtents={p[7],p[8],p[9]};
            if(types[i]==1||types[i]==2)c.radius=p[7];
            if(types[i]==2)c.halfSegment=p[8];
        }
        if(astra_sphere_world::raycastWorldBatch(bodyValues,count,shapeValues,staticCount,nullptr,0,nullptr,nullptr)!=astra_sphere_world::RayBatchStatus::Ok)return false;
        std::vector<float> nextPacked;std::vector<int> nextEntities,nextStaticEntities(staticCount,-1);
        std::vector<astra_physics::Collider> nextStatics(shapeValues,shapeValues+staticCount);
        std::vector<astra_sphere_world::SurfaceMaterial> nextMaterials;
        if(count){nextPacked.assign(data,data+count*13);nextEntities.assign(entities,entities+count);}
        if(staticEntities)std::copy(staticEntities,staticEntities+staticCount,nextStaticEntities.begin());
        if(surfaceMaterials)for(int i=0;i<staticCount;i++)nextMaterials.push_back({surfaceMaterials[2*i],surfaceMaterials[2*i+1]});
        packed.swap(nextPacked);entityIds.swap(nextEntities);staticEntityIds.swap(nextStaticEntities);
        statics.swap(nextStatics);materials.swap(nextMaterials);accumulator=0;return true;
    }
    bool advance(double dt) {
        if(!std::isfinite(dt)||dt<0)return false;
        constexpr float fixedStep=1.0f/120.0f;
        accumulator+=std::min(dt,.25);int steps=0;
        while(accumulator>=fixedStep && steps<8) {
            astra_sphere_world::Body bodies[128];
            unpackBodies(bodies);
            astra_sphere_world::Config cfg;cfg.gravity.y=(float)-9.81f;cfg.restitutionThreshold=(float).5f;
            if(astra_sphere_world::step(bodies,entityIds.size(),statics.data(),statics.size(),cfg,fixedStep,nullptr,materials.empty()?nullptr:materials.data())!=astra_sphere_world::StepStatus::Ok)return false;
            for(std::size_t i=0;i<entityIds.size();i++) {
                float* p=&packed[i*13];const auto& b=bodies[i];
                p[0]=(float)b.position.x;p[1]=(float)b.position.y;p[2]=(float)b.position.z;
                p[3]=(float)b.velocity.x;p[4]=(float)b.velocity.y;p[5]=(float)b.velocity.z;
                p[6]=(float)b.force.x;p[7]=(float)b.force.y;p[8]=(float)b.force.z;
            }
            accumulator-=fixedStep;steps++;
        }
        if(accumulator>=fixedStep)accumulator=std::fmod(accumulator,fixedStep); // cap catch-up after stalls
        return true;
    }
    // The packed state is owned by the adapter and must not be read while it is advancing.
    int bodyCount() const {return entityIds.size()<=128?static_cast<int>(entityIds.size()):-1;}
    // Parent-first scene index, or -1 if no mapping is available.
    int nodeForBody(int index) const {
        return index>=0 && static_cast<std::size_t>(index)<entityIds.size()?entityIds[index]:-1;
    }
    bool bodyAt(int index,astra_sphere_world::Body& out) const {
        if(index<0 || static_cast<std::size_t>(index)>=entityIds.size())return false;
        auto body=unpackBody(static_cast<std::size_t>(index));
        if(!astra_sphere_world::validBody(body))return false;
        out=body;return true;
    }
    // Queries the last completed physics state; caller must serialize with advance.
    // Embedding applications can also map hits to scene entity IDs.
    astra_physics::Status raycastFiltered(const astra_physics::Ray& ray,int ignoreBody,int mask,astra_sphere_world::WorldRayHit& hit) const {
        if(entityIds.size()>128)return astra_physics::Status::Invalid;
        astra_sphere_world::Body bodies[128];unpackBodies(bodies);
        return astra_sphere_world::raycastWorldFiltered(bodies,entityIds.size(),statics.data(),statics.size(),ray,ignoreBody,mask,hit);
    }
    astra_physics::Status raycast(const astra_physics::Ray& ray,int ignoreBody,astra_sphere_world::WorldRayHit& hit) const {
        return raycastFiltered(ray,ignoreBody,astra_sphere_world::RayAll,hit);
    }
    // Parent-first scene index; -1 denotes the implicit floor or unmapped static.
    int entityForHit(const astra_sphere_world::WorldRayHit& hit) const {
        if(hit.index<0)return -1;
        auto index=static_cast<std::size_t>(hit.index);
        if(hit.kind==astra_sphere_world::RayHitKind::Body)return index<entityIds.size()?entityIds[index]:-1;
        if(hit.kind==astra_sphere_world::RayHitKind::Static)return index<staticEntityIds.size()?staticEntityIds[index]:-1;
        return -1;
    }
    // Verify the entire output range before writing any matrices.
    bool apply(float (*world)[16],std::size_t count) const {
        if(!world && !entityIds.empty())return false;
        for(int id:entityIds)if(id<0 || static_cast<std::size_t>(id)>=count)return false;
        for(std::size_t i=0;i<entityIds.size();i++) {
            int id=entityIds[i];world[id][12]=packed[i*13];world[id][13]=packed[i*13+1];world[id][14]=packed[i*13+2];
        }
        return true;
    }
    template<std::size_t N> bool apply(float (&world)[N][16]) const {return apply(world,N);}
};
