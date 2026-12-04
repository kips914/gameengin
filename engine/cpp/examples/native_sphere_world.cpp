#include "../../native/sphere_world.hpp"
#include <cstdio>

int main() {
    using namespace astra_sphere_world;
    Body sphere;sphere.position={0,3,0};sphere.radius=0.5;sphere.inverseMass=1;
    Collider floor;floor.shape=astra_physics::Shape::Box;floor.pose.position={0,-.5,0};floor.halfExtents={5,.5,5};
    Config config;
    for(int i=0;i<600;i++) {
        if(step(&sphere,1,&floor,1,config,1.0/120.0)!=StepStatus::Ok) {
            std::fprintf(stderr,"invalid physics step\n");return 1;
        }
    }
    std::printf("sphere Y = %.4f m\n",sphere.position.y);
}
