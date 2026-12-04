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
    void unpackBodies(astra_sphere_world::Body* bodies) const {
        for(std::size_t i=0;i<entityIds.size();i++) {
            const float* p=&packed[i*13];auto& b=bodies[i];
            b.position={p[0],p[1],p[2]};b.velocity={p[3],p[4],p[5]};b.force={p[6],p[7],p[8]};
            b.radius=p[9];b.inverseMass=p[10];b.restitution=p[11];b.friction=p[12];
        }
    }
public:
    void initialize(const float* data,const int* entities,int count,const int* types,const float* shapes,int staticCount,const float* surfaceMaterials=nullptr,const int* staticEntities=nullptr) {
        packed.assign(data,data+count*13);entityIds.assign(entities,entities+count);statics.resize(staticCount);materials.clear();if(surfaceMaterials)materials.resize(staticCount);accumulator=0;
        staticEntityIds.assign(staticCount,-1);if(staticEntities)std::copy(staticEntities,staticEntities+staticCount,staticEntityIds.begin());
        for(int i=0;i<staticCount;i++) {
            auto& c=statics[i];const float* p=shapes+i*10;
            if(surfaceMaterials)materials[i]={surfaceMaterials[2*i],surfaceMaterials[2*i+1]};
            c.shape=static_cast<astra_physics::Shape>(types[i]);c.pose={{p[0],p[1],p[2]},{p[3],p[4],p[5],p[6]}};
            if(types[i]==0)c.halfExtents={p[7],p[8],p[9]};
            if(types[i]==1||types[i]==2)c.radius=p[7];
            if(types[i]==2)c.halfSegment=p[8];
        }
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
    // Queries the last completed physics state; caller must serialize with advance.
    // This API is for the embedding C++ application, not project JavaScript.
    astra_physics::Status raycast(const astra_physics::Ray& ray,int ignoreBody,astra_sphere_world::WorldRayHit& hit) const {
        if(entityIds.size()>128)return astra_physics::Status::Invalid;
        astra_sphere_world::Body bodies[128];unpackBodies(bodies);
        return astra_sphere_world::raycastWorld(bodies,entityIds.size(),statics.data(),statics.size(),ray,ignoreBody,hit);
    }
    // Parent-first scene index; -1 denotes the implicit floor or unmapped static.
    int entityForHit(const astra_sphere_world::WorldRayHit& hit) const {
        if(hit.index<0)return -1;
        auto index=static_cast<std::size_t>(hit.index);
        if(hit.kind==astra_sphere_world::RayHitKind::Body)return index<entityIds.size()?entityIds[index]:-1;
        if(hit.kind==astra_sphere_world::RayHitKind::Static)return index<staticEntityIds.size()?staticEntityIds[index]:-1;
        return -1;
    }
    void apply(float (*world)[16]) const {
        for(std::size_t i=0;i<entityIds.size();i++) {
            int id=entityIds[i];world[id][12]=packed[i*13];world[id][13]=packed[i*13+1];world[id][14]=packed[i*13+2];
        }
    }
};
