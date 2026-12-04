#include "../../native/sphere_world.hpp"
#include <cstdio>

// Programmatic example only; exported scene scripts do not receive contacts.
int main() {
    using namespace astra_sphere_world;
    Body sphere;sphere.position={0,.49,0};sphere.velocity={0,-1,0};
    Collider floor;floor.shape=astra_physics::Shape::Box;floor.pose.position={0,-.5,0};floor.halfExtents={5,.5,5};
    Config config;ContactEvent storage[16];ContactEvents events{storage,16,0,0};
    Stats stats;
    if(step(&sphere,1,&floor,1,config,1.0/120.0,&stats,nullptr,&events)!=StepStatus::Ok)return 1;
    std::printf("solver visits=%zu, contacts=%zu of %zu\n",stats.contacts,events.count,events.total);
    for(std::size_t i=0;i<events.count;i++) {
        const auto& event=events.data[i];
        std::printf("body=%d collider=%d normal=(%.2f,%.2f,%.2f) depth=%.4f\n",event.body,event.collider,
                    event.contact.normal.x,event.contact.normal.y,event.contact.normal.z,event.contact.penetration);
    }
}
