#include "engine/native/vehicle.hpp"
#include <cassert>
#include <cmath>
#include <limits>
using namespace astra_vehicle;
using astra_physics::Shape;
static bool close(double a,double b,double eps=1e-6){return std::abs(a-b)<eps;}
static void setup(Wheel* w){
    for(int i=0;i<4;i++){
        w[i].anchor={i%2?1.0:-1.0,0,i<2?1.0:-1.0};w[i].radius=.4;w[i].restLength=1;
        w[i].spring=10000;w[i].damper=2400;w[i].maxSuspensionForce=10000;
        w[i].friction=1;w[i].driveForce=2000;w[i].brakeForce=3000;w[i].lateralStiffness=1000;w[i].trackSide=i%2?1:-1;
    }
}
int main(){
    State s;s.position={0,1.1,0};Config cfg;cfg.mass=1200;cfg.inertia={1000,1500,1000};
    Wheel w[4];setup(w);WheelSample contacts[4];Controls controls;
    Collider floor;floor.shape=Shape::Box;floor.pose.position={0,-.5,0};floor.halfExtents={100,.5,100};
    // No ground: integrate gravity semi-implicitly, no fabricated contact.
    State falling=s;assert(step(falling,cfg,w,4,nullptr,0,controls,1.0/60,contacts)==StepStatus::Ok);
    assert(close(falling.linearVelocity.y,-9.81/60));assert(!contacts[0].grounded);
    // Four springs settle at the analytically expected equilibrium; bounded damping.
    for(int i=0;i<600;i++) assert(step(s,cfg,w,4,&floor,1,controls,1.0/120,contacts)==StepStatus::Ok);
    assert(close(s.position.y,1.1057,2e-4));assert(std::abs(s.linearVelocity.y)<1e-3);
    for(auto c:contacts){assert(c.grounded);assert(close(c.normalForce,1200*9.81/4,.05));assert(close(c.normal.y,1));}
    // Differential tracks create yaw without inventing forward translation.
    State turn=s;controls.tracked=true;controls.steering=.8;
    for(int i=0;i<30;i++)assert(step(turn,cfg,w,4,&floor,1,controls,1.0/120,contacts)==StepStatus::Ok);
    assert(turn.angularVelocity.y<-.1);assert(std::abs(turn.linearVelocity.z)<.01);
    // Steerable wheels turn their drive force in wheeled mode.
    Wheel steeringWheels[4];setup(steeringWheels);for(auto& wheel:steeringWheels)wheel.maxSteerRadians=.4;
    State steered=s;Controls road;road.throttle=.5;road.steering=1;
    assert(step(steered,cfg,steeringWheels,4,&floor,1,road,1.0/120,contacts)==StepStatus::Ok);assert(steered.linearVelocity.x>0);
    // Forward throttle produces traction, but not with friction disabled.
    controls.steering=0;controls.throttle=1;State drive=s;
    for(int i=0;i<30;i++)assert(step(drive,cfg,w,4,&floor,1,controls,1.0/120,contacts)==StepStatus::Ok);
    assert(drive.linearVelocity.z>.2);assert(contacts[0].spinDelta>0);
    Wheel slippery[4];setup(slippery);for(auto &wheel:slippery)wheel.friction=0;
    State noGrip=s;for(int i=0;i<30;i++)assert(step(noGrip,cfg,slippery,4,&floor,1,controls,1.0/120,contacts)==StepStatus::Ok);
    assert(std::abs(noGrip.linearVelocity.z)<1e-9);
    // Braking opposes velocity; friction circle still limits the available force.
    State braking=s;braking.linearVelocity.z=2;controls.throttle=0;controls.brake=1;
    assert(step(braking,cfg,w,4,&floor,1,controls,1.0/120,contacts)==StepStatus::Ok);assert(braking.linearVelocity.z<2);
    // Reversed triangle winding remains drivable as a double-sided static floor.
    astra_physics::Vec3 v[]={{-10,0,-10},{10,0,-10},{10,0,10},{-10,0,10}};
    std::uint32_t idx[]={0,1,2,0,2,3};Collider mesh;mesh.shape=Shape::Mesh;mesh.mesh={v,4,idx,6};
    controls.brake=0;State overMesh=s;
    assert(step(overMesh,cfg,w,4,&mesh,1,controls,1.0/120,contacts)==StepStatus::Ok);
    for(auto c:contacts){assert(c.grounded);assert(c.normal.y>0.99);}
    // Java float representation of 1/30 remains a valid fixed step.
    State maxStep=s;assert(step(maxStep,cfg,w,4,&floor,1,controls,(double)(1.0f/30.0f),contacts)==StepStatus::Ok);
    // Invalid dt/config/geometry never partially commit state or output.
    State old=s;contacts[0].normalForce=123;Config broken=cfg;broken.mass=0;
    assert(step(s,broken,w,4,&floor,1,controls,1.0/120,contacts)==StepStatus::Invalid);
    assert(close(s.position.y,old.position.y)&&contacts[0].normalForce==123);
    assert(step(s,cfg,w,4,&floor,1,controls,1.0,contacts)==StepStatus::Invalid);
    w[0].radius=std::numeric_limits<double>::quiet_NaN();assert(step(s,cfg,w,4,&floor,1,controls,1.0/120,contacts)==StepStatus::Invalid);
}
