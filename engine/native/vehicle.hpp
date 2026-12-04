#pragma once
#include "physics_queries.hpp"
#include <cstddef>
#include <cmath>

// Experimental fixed-step ray-suspension model. Colliders are static; the
// chassis and wheels do not have collision geometry or wheel angular inertia.
namespace astra_vehicle {
using astra_physics::Vec3;using astra_physics::Quat;using astra_physics::Pose;
using astra_physics::Collider;using astra_physics::Hit;using astra_physics::Ray;
using astra_physics::add;using astra_physics::sub;using astra_physics::mul;
using astra_physics::dot;using astra_physics::cross;using astra_physics::rotate;
using astra_physics::finite;
enum class StepStatus { Invalid=-1, Ok=0 };
struct State { Vec3 position{}; Quat rotation{}; Vec3 linearVelocity{}, angularVelocity{}; };
struct Config { double mass=1; Vec3 inertia{1,1,1}; Vec3 gravity{0,-9.81,0}; };
struct Wheel {
    Vec3 anchor{}; // local chassis space
    double radius=0.5, restLength=0.6;
    double spring=10000, damper=1000, maxSuspensionForce=20000;
    double friction=1, driveForce=0, lateralStiffness=1000, brakeForce=0;
    double maxSteerRadians=0; // steering about local Y, not used for tracks
    int trackSide=0; // -1 left, +1 right, 0 unpowered in tracked mode
};
struct Controls { double throttle=0, steering=0, brake=0; bool tracked=false; };
struct WheelSample {
    bool grounded=false; Vec3 point{}, normal{};
    double suspensionLength=0, normalForce=0, spinDelta=0;
    std::size_t colliderIndex=0;
};
inline double clamp(double x,double a,double b){return x<a?a:(x>b?b:x);}
inline bool bounded(double x,double lo,double hi){return finite(x)&&x>=lo&&x<=hi;}
inline bool wheelValid(const Wheel& w) {
    return finite(w.anchor)&&bounded(w.radius,1e-6,1e5)&&bounded(w.restLength,1e-6,1e5)
        &&bounded(w.spring,0,1e8)&&bounded(w.damper,0,1e8)&&bounded(w.maxSuspensionForce,0,1e8)
        &&bounded(w.friction,0,10)&&bounded(w.driveForce,0,1e8)&&bounded(w.lateralStiffness,0,1e8)
        &&bounded(w.brakeForce,0,1e8)&&bounded(w.maxSteerRadians,0,1.4)&&w.trackSide>=-1&&w.trackSide<=1;
}
// Caller provides one output sample per wheel. Everything is committed only on
// success. dt is explicitly bounded; caller is responsible for fixed stepping.
inline StepStatus step(State& state,const Config& config,const Wheel* wheels,std::size_t wheelCount,
                       const Collider* ground,std::size_t groundCount,const Controls& control,double dt,
                       WheelSample* samples) {
    Quat q;Pose pose{state.position,state.rotation};
    if(!astra_physics::poseValid(pose,q)||!finite(state.linearVelocity)||!finite(state.angularVelocity)
       ||!bounded(config.mass,1e-3,1e8)||!finite(config.inertia)||config.inertia.x<1e-3||config.inertia.y<1e-3||config.inertia.z<1e-3
       ||!finite(config.gravity)||!bounded(control.throttle,-1,1)||!bounded(control.steering,-1,1)||!bounded(control.brake,0,1)
       ||!std::isfinite(dt)||dt<=0||dt>1.0/30.0+1e-8||!wheels||!samples||wheelCount==0||wheelCount>64
       ||groundCount>4096||(groundCount&&!ground))return StepStatus::Invalid;
    for(std::size_t i=0;i<wheelCount;i++)if(!wheelValid(wheels[i]))return StepStatus::Invalid;
    // Validate even unused geometry: no malformed collider is silently ignored.
    for(std::size_t i=0;i<groundCount;i++){Quat checked;if(!astra_physics::colliderValid(ground[i],checked))return StepStatus::Invalid;}
    WheelSample nextSamples[64]{};
    Vec3 totalForce=mul(config.gravity,config.mass),totalTorque{};
    const Vec3 up=rotate(q,{0,1,0});
    for(std::size_t i=0;i<wheelCount;i++) {
        const Wheel& wheel=wheels[i];WheelSample& sample=nextSamples[i];sample.suspensionLength=wheel.restLength;
        const Vec3 anchor=add(state.position,rotate(q,wheel.anchor));
        Ray ray{anchor,mul(up,-1),wheel.restLength+wheel.radius};Hit hit;std::size_t index=0;
        auto status=astra_physics::raycastClosest(ground,groundCount,ray,hit,index);
        if(status==astra_physics::Status::Invalid)return StepStatus::Invalid;
        if(status==astra_physics::Status::Miss)continue;
        Vec3 normal=hit.normal;if(dot(normal,up)<0)normal=mul(normal,-1);
        if(dot(normal,up)<0.1)continue; // vertical walls cannot carry suspension load
        const double length=clamp(hit.distance-wheel.radius,0,wheel.restLength);
        const double compression=wheel.restLength-length;
        const Vec3 offset=sub(hit.point,state.position);
        const Vec3 velocity=add(state.linearVelocity,cross(state.angularVelocity,offset));
        const double load=clamp(wheel.spring*compression-wheel.damper*dot(velocity,up),0,wheel.maxSuspensionForce);
        double angle=control.tracked?0:control.steering*wheel.maxSteerRadians;
        Vec3 forward=rotate(q,{std::sin(angle),0,std::cos(angle)});
        forward=sub(forward,mul(normal,dot(forward,normal)));
        double fwdLen=std::sqrt(dot(forward,forward));if(fwdLen<1e-9)continue;
        forward=mul(forward,1/fwdLen);const Vec3 side=cross(normal,forward);
        const double longSpeed=dot(velocity,forward),sideSpeed=dot(velocity,side);
        double drive=control.tracked ? (wheel.trackSide==0 ? 0 : clamp(control.throttle+wheel.trackSide*control.steering,-1,1)) : control.throttle;
        double brake=0;
        if(std::abs(longSpeed)>1e-9) {
            const double stoppingForce=std::abs(longSpeed)*config.mass/(dt*wheelCount);
            brake=std::copysign(std::fmin(control.brake*wheel.brakeForce,stoppingForce),longSpeed);
        }
        double longitudinal=drive*wheel.driveForce-brake, lateral=-sideSpeed*wheel.lateralStiffness;
        const double magnitude=std::hypot(longitudinal,lateral), limit=wheel.friction*load;
        if(magnitude>limit && magnitude>0){const double scale=limit/magnitude;longitudinal*=scale;lateral*=scale;}
        const Vec3 force=add(mul(normal,load),add(mul(forward,longitudinal),mul(side,lateral)));
        totalForce=add(totalForce,force);totalTorque=add(totalTorque,cross(offset,force));
        sample.grounded=true;sample.point=hit.point;sample.normal=normal;sample.suspensionLength=length;
        sample.normalForce=load;sample.spinDelta=longSpeed*dt/wheel.radius;sample.colliderIndex=index;
    }
    State next=state;next.rotation=q;
    next.linearVelocity=add(state.linearVelocity,mul(totalForce,dt/config.mass));
    const Quat inv{-q.x,-q.y,-q.z,q.w};Vec3 localTorque=rotate(inv,totalTorque);
    Vec3 localAcceleration{localTorque.x/config.inertia.x,localTorque.y/config.inertia.y,localTorque.z/config.inertia.z};
    next.angularVelocity=add(state.angularVelocity,mul(rotate(q,localAcceleration),dt));
    next.position=add(state.position,mul(next.linearVelocity,dt));
    const Vec3 o=next.angularVelocity;const double half=0.5*dt;
    Quat nq{q.x+half*(o.x*q.w+o.y*q.z-o.z*q.y),q.y+half*(-o.x*q.z+o.y*q.w+o.z*q.x),
            q.z+half*(o.x*q.y-o.y*q.x+o.z*q.w),q.w+half*(-o.x*q.x-o.y*q.y-o.z*q.z)};
    Pose resultPose{next.position,nq};Quat normalized{};
    if(!finite(next.position)||!finite(next.linearVelocity)||!finite(next.angularVelocity)||!astra_physics::poseValid(resultPose,normalized))return StepStatus::Invalid;
    next.rotation=normalized;state=next;
    for(std::size_t i=0;i<wheelCount;i++)samples[i]=nextSamples[i];
    return StepStatus::Ok;
}
} // namespace astra_vehicle
