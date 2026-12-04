#include "scene_generated.hpp"
#include "engine/native/project_sphere_physics.hpp"
#include <cstdio>
int main() {
    AstraProjectScriptScene scene;
    if(!scene.initialize(ASTRA_PROJECT_NODES,ASTRA_PROJECT_COUNT,ASTRA_PROJECT_SCRIPTS,ASTRA_PROJECT_SCRIPT_COUNT))return 1;
    AstraProjectSpherePhysics physics;
    physics.initialize(ASTRA_PHYSICS_BODIES,ASTRA_PHYSICS_ENTITIES,ASTRA_PHYSICS_COUNT,ASTRA_PHYSICS_TYPES,ASTRA_PHYSICS_STATICS,ASTRA_PHYSICS_STATIC_COUNT,ASTRA_PHYSICS_MATERIALS,ASTRA_PHYSICS_STATIC_ENTITIES);
    AstraProjectSpherePhysics control;
    control.initialize(ASTRA_PHYSICS_BODIES,ASTRA_PHYSICS_ENTITIES,ASTRA_PHYSICS_COUNT,ASTRA_PHYSICS_TYPES,ASTRA_PHYSICS_STATICS,ASTRA_PHYSICS_STATIC_COUNT,ASTRA_PHYSICS_MATERIALS);
    float world[ASTRA_PROJECT_COUNT][16];
    for(int frame=0;frame<500;frame++) {
        float dt=frame==100?.25f:1.f/60.f;
        if(!scene.advance(dt,world)||!physics.advance(dt))return 2;
        physics.apply(world);
        if(ASTRA_PROJECT_COUNT==4 && ASTRA_PHYSICS_COUNT==1 && ASTRA_PHYSICS_STATIC_COUNT==2) {
            // A second adapter receives no queries: both trajectories must remain identical.
            float reference[ASTRA_PROJECT_COUNT][16]{};if(!control.advance(dt))return 8;control.apply(reference);
            for(int i=12;i<15;i++)if(reference[2][i]!=world[2][i])return 9;
            astra_sphere_world::WorldRayHit hit{};astra_physics::Ray ray{{world[2][12],world[2][13],world[2][14]},{0,1,0},20};
            if(physics.raycast(ray,-1,hit)!=astra_physics::Status::Hit || physics.entityForHit(hit)!=2 ||
               std::abs(hit.hit.distance-ASTRA_PHYSICS_BODIES[9])>1e-5)return 4;
            ray={{0,10,0},{0,-1,0},20};
            if(physics.raycast(ray,0,hit)!=astra_physics::Status::Hit || physics.entityForHit(hit)!=3)return 5;
            ray.origin={20,0,0};if(physics.raycast(ray,-1,hit)!=astra_physics::Status::Hit || physics.entityForHit(hit)!=-1)return 6;
            hit.index=77;ray.direction={0,0,0};
            if(physics.raycast(ray,-1,hit)!=astra_physics::Status::Invalid || hit.index!=77)return 7;
        }
        if(frame==0||frame==59||frame==239||frame==499) {
            for(int i=0;i<ASTRA_PROJECT_COUNT;i++)for(float x:world[i])std::printf("%.9g ",x);
            std::puts("");
        }
    }
    if(scene.disabledScripts()!=0)return 3;
}
