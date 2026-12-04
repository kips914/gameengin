#include "scene_generated.hpp"
#include "engine/native/project_sphere_physics.hpp"
#include "engine/native/script_physics_query.hpp"
#include <cstdio>
int main() {
    AstraProjectScriptScene scene;
    if(!scene.initialize(ASTRA_PROJECT_NODES,ASTRA_PROJECT_COUNT,ASTRA_PROJECT_SCRIPTS,ASTRA_PROJECT_SCRIPT_COUNT))return 1;
    AstraProjectSpherePhysics physics;
    if(!physics.initialize(ASTRA_PHYSICS_BODIES,ASTRA_PHYSICS_ENTITIES,ASTRA_PHYSICS_COUNT,ASTRA_PHYSICS_TYPES,ASTRA_PHYSICS_STATICS,ASTRA_PHYSICS_STATIC_COUNT,ASTRA_PHYSICS_MATERIALS,ASTRA_PHYSICS_STATIC_ENTITIES))return 12;
    AstraProjectSpherePhysics control;
    if(!control.initialize(ASTRA_PHYSICS_BODIES,ASTRA_PHYSICS_ENTITIES,ASTRA_PHYSICS_COUNT,ASTRA_PHYSICS_TYPES,ASTRA_PHYSICS_STATICS,ASTRA_PHYSICS_STATIC_COUNT,ASTRA_PHYSICS_MATERIALS))return 13;
    float world[ASTRA_PROJECT_COUNT][16];
    for(int frame=0;frame<500;frame++) {
        float dt=frame==100?.25f:1.f/60.f;
        if(!physics.advance(dt))return 2;
        auto raycaster=astra_script_physics::project(physics);
        if(!scene.advance(dt,world,ASTRA_PHYSICS_STATIC_COUNT?&raycaster:nullptr))return 2;
        if(!physics.apply(world))return 14;
        if(ASTRA_PROJECT_COUNT==4 && ASTRA_PHYSICS_COUNT==1 && ASTRA_PHYSICS_STATIC_COUNT==2) {
            // A second adapter receives no queries: both trajectories must remain identical.
            float reference[ASTRA_PROJECT_COUNT][16]{};if(!control.advance(dt) || !control.apply(reference))return 8;
            for(int i=12;i<15;i++)if(reference[2][i]!=world[2][i])return 9;
            astra_sphere_world::WorldRayHit hit{};astra_physics::Ray ray{{world[2][12],world[2][13],world[2][14]},{0,1,0},20};
            if(physics.raycast(ray,-1,hit)!=astra_physics::Status::Hit || physics.entityForHit(hit)!=2 ||
               std::abs(hit.hit.distance-ASTRA_PHYSICS_BODIES[9])>1e-5)return 4;
            ray={{0,10,0},{0,-1,0},20};
            if(physics.raycast(ray,0,hit)!=astra_physics::Status::Hit || physics.entityForHit(hit)!=3)return 5;
            ray.origin={20,0,0};if(physics.raycast(ray,-1,hit)!=astra_physics::Status::Hit || physics.entityForHit(hit)!=-1)return 6;
            hit.index=77;ray.direction={0,0,0};
            if(physics.raycast(ray,-1,hit)!=astra_physics::Status::Invalid || hit.index!=77)return 7;
#ifdef ASTRA_FOLLOW_TEST
            astra_sphere_world::Body followBody{};
            if(!physics.bodyAt(0,followBody) || std::abs(world[1][12]-followBody.position.x)>2e-4 ||
               std::abs(world[1][13]-(followBody.position.y+2))>2e-4 || std::abs(world[1][14]-followBody.position.z)>2e-4)return 15;
#endif
#ifdef ASTRA_RAYCAST_TEST
            ray={{0,10,0},{0,-1,0},20};
            astra_sphere_world::Body body{};
            if(physics.raycast(ray,-1,hit)!=astra_physics::Status::Hit || !physics.bodyAt(0,body) || physics.bodyCount()!=1 ||
               std::abs(world[0][12]-hit.hit.distance)>1e-5 || std::abs(world[0][14]-body.position.y)>1e-5 ||
               std::abs(world[0][0]-(1+std::min(std::abs(body.velocity.y)*.01,.5)))>1e-5)return 10;
            if(physics.raycast(ray,0,hit)!=astra_physics::Status::Hit ||
               std::abs(world[0][13]-hit.hit.point.y)>1e-5 || std::abs(hit.hit.point.y-(-.5+1.24/std::cos(5*3.141592653589793/180)))>1e-5)return 11;
#endif
        }
        if(frame==0||frame==59||frame==239||frame==499) {
            for(int i=0;i<ASTRA_PROJECT_COUNT;i++)for(float x:world[i])std::printf("%.9g ",x);
            std::puts("");
        }
    }
    if(scene.disabledScripts()!=0)return 3;
}
