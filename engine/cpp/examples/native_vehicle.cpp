#include "../../native/vehicle.hpp"
#include <cstdio>
int main() {
    using namespace astra_vehicle;
    State chassis; chassis.position={0,1.1,0};
    Config config; config.mass=1200; config.inertia={1000,1500,1000};
    Wheel wheels[4]; WheelSample contacts[4];
    for (int i=0;i<4;i++) {
        wheels[i].anchor={i%2?1.0:-1.0,0,i<2?1.0:-1.0};
        wheels[i].radius=.4;wheels[i].restLength=1;wheels[i].spring=10000;wheels[i].damper=2400;
        wheels[i].maxSuspensionForce=10000;wheels[i].friction=1;wheels[i].driveForce=2000;
        wheels[i].trackSide=i%2?1:-1;
    }
    Collider floor;floor.shape=astra_physics::Shape::Box;floor.pose.position={0,-.5,0};floor.halfExtents={50,.5,50};
    Controls controls;controls.tracked=true;controls.throttle=.1;
    for (int i=0;i<240;i++)
        if(step(chassis,config,wheels,4,&floor,1,controls,1.0/120,contacts)!=StepStatus::Ok)return 1;
    std::printf("position %.2f %.2f %.2f; wheel contact %d\n",chassis.position.x,chassis.position.y,chassis.position.z,(int)contacts[0].grounded);
}
