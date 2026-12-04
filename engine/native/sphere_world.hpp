#pragma once
#include "physics_contacts.hpp"
#include "physics_bounds.hpp"
#include <cstddef>
#include <cmath>
#include <optional>

// Experimental discrete, translation-only sphere dynamics over static geometry.
// This is a bounded stepping primitive, not a general-purpose physics world.
// No angular motion, CCD, sleeping, joints, dynamic non-spheres or mesh volume.
namespace astra_sphere_world {
using astra_physics::Vec3;using astra_physics::Collider;using astra_physics::Contact;using astra_physics::Status;
using astra_physics::add;using astra_physics::sub;using astra_physics::mul;using astra_physics::dot;using astra_physics::finite;
struct Body {
    Vec3 position{},velocity{},force{};double radius=0.5,inverseMass=1,restitution=0,friction=0.5;
};
struct SurfaceMaterial { double restitution=1,friction=0.5; };
struct Config {Vec3 gravity{0,-9.81,0};int iterations=4;double restitutionThreshold=0.5;};
struct Stats {std::size_t contacts=0;}; // Number of solver contact visits, not unique pairs.
// A contact observed during one fixed step. Normal points from B/collider to A.
// For a body pair, otherBody>=0 and collider=-1. For a static collider,
// otherBody=-1 and collider>=0. One first-observed contact per pair per step;
// these are not begin/end/stay events and do not include immovable-immovable pairs.
struct ContactEvent {int body=-1,otherBody=-1,collider=-1;Contact contact{};};
constexpr std::size_t MaxContactEvents=256;
struct ContactEvents {ContactEvent* data=nullptr;std::size_t capacity=0,count=0,total=0;};

enum class StepStatus { Invalid=-1, Ok=0 };
inline bool bounded(double x,double lo,double hi) {return finite(x)&&x>=lo&&x<=hi;}
inline bool validBody(const Body& b) {
    return finite(b.position)&&finite(b.velocity)&&finite(b.force)&&bounded(b.radius,1e-6,1e6)
       &&bounded(b.inverseMass,0,1e6)&&(b.inverseMass==0||b.inverseMass>=1e-9)
       &&bounded(b.restitution,0,1)&&bounded(b.friction,0,2)
       &&(b.inverseMass!=0 || (b.velocity.x==0 && b.velocity.y==0 && b.velocity.z==0));
}
inline Collider asSphere(const Body& b) {Collider c;c.shape=astra_physics::Shape::Sphere;c.pose.position=b.position;c.radius=b.radius;return c;}
// b may be null for a static collider. Contact normal is B -> A.
inline void solve(Body& a,Body* b,const Contact& contact,const Config& cfg,const SurfaceMaterial* surface=nullptr) {
    const double ia=a.inverseMass,ib=b?b->inverseMass:0,denom=ia+ib;
    if(denom<=0)return;
    Vec3 relative=sub(a.velocity,b?b->velocity:Vec3{});
    double vn=dot(relative,contact.normal),impulse=0;
    if(vn<0) {
        const double e=(-vn>=cfg.restitutionThreshold) ? (b?std::min(a.restitution,b->restitution):surface?std::min(a.restitution,surface->restitution):a.restitution) : 0;
        impulse=-(1+e)*vn/denom;
        Vec3 nImpulse=mul(contact.normal,impulse);
        a.velocity=add(a.velocity,mul(nImpulse,ia));if(b)b->velocity=sub(b->velocity,mul(nImpulse,ib));
        relative=sub(a.velocity,b?b->velocity:Vec3{});
        Vec3 tangent=sub(relative,mul(contact.normal,dot(relative,contact.normal)));
        double speed=std::sqrt(dot(tangent,tangent));
        if(speed>1e-12) {
            double mu=b?std::sqrt(a.friction*b->friction):surface?std::sqrt(a.friction*surface->friction):a.friction;
            double jt=std::min(speed/denom,mu*impulse);
            Vec3 friction=mul(tangent,-jt/speed);
            a.velocity=add(a.velocity,mul(friction,ia));if(b)b->velocity=sub(b->velocity,mul(friction,ib));
        }
    }
    // Scale the slop down for small bodies so it never swallows their diameter.
    const double slop=std::min(0.0001,0.001*(b?std::min(a.radius,b->radius):a.radius));
    double correction=std::max(0.0,contact.penetration-slop)*0.8/denom;
    Vec3 displacement=mul(contact.normal,correction);
    a.position=add(a.position,mul(displacement,ia));if(b)b->position=sub(b->position,mul(displacement,ib));
}
// Commits bodies and optional stats only on success. Forces are consumed on
// success. Bodies with inverseMass=0 are immovable sphere obstacles. Colliders
// are borrowed immutable geometry and treated as stationary; zero-mass bodies
// must also have zero velocity. Caller supplies
// fixed dt in (0, 1/30]; mesh contact workload is explicitly bounded.
inline StepStatus step(Body* bodies,std::size_t count,const Collider* statics,std::size_t staticCount,
                       const Config& cfg,double dt,Stats* stats=nullptr,const SurfaceMaterial* materials=nullptr,ContactEvents* events=nullptr) {
    if(count>128 || staticCount>128 || (count&&!bodies) || (staticCount&&!statics)
       || (events && (events->capacity>MaxContactEvents || (events->capacity&&!events->data)))
       || !finite(cfg.gravity) || cfg.iterations<1 || cfg.iterations>16 || !bounded(cfg.restitutionThreshold,0,1000)
       || !std::isfinite(dt) || dt<=0 || dt>1.0/30.0+1e-8)return StepStatus::Invalid;
    for(std::size_t i=0;i<count;i++)if(!validBody(bodies[i]))return StepStatus::Invalid;
    std::size_t totalTriangles=0,totalVertices=0;astra_physics::Quat rotations[128];astra_physics::Aabb bounds[128];
    for(std::size_t i=0;i<staticCount;i++){
        if(!astra_physics::colliderValid(statics[i],rotations[i]))return StepStatus::Invalid;
        if(materials && (!bounded(materials[i].restitution,0,1) || !bounded(materials[i].friction,0,2)))return StepStatus::Invalid;
        if(statics[i].shape==astra_physics::Shape::Mesh){
            totalTriangles+=statics[i].mesh.indexCount/3;totalVertices+=statics[i].mesh.vertexCount;
            if(totalTriangles>100000 || totalVertices>200000)return StepStatus::Invalid;
        }
        bounds[i]=astra_physics::bounds_detail::validatedBounds(statics[i],rotations[i]);
    }
    if(totalTriangles*count*(std::size_t)cfg.iterations>4000000)return StepStatus::Invalid;
    Body next[128];for(std::size_t i=0;i<count;i++)next[i]=bodies[i];
    for(std::size_t i=0;i<count;i++){
        Body& b=next[i];
        if(b.inverseMass>0){b.velocity=add(b.velocity,mul(add(cfg.gravity,mul(b.force,b.inverseMass)),dt));b.position=add(b.position,mul(b.velocity,dt));}
        b.force={};
        if(!validBody(b))return StepStatus::Invalid;
    }
    Stats result{};
    // Keep the caller's output untouched until the whole step succeeds.
    struct EventScratch {ContactEvent recorded[MaxContactEvents];unsigned char seen[(128*256+7)/8]{};std::size_t count=0,total=0;};
    // No allocation or buffer initialization on the legacy no-events path.
    std::optional<EventScratch> scratch;if(events)scratch.emplace();
    auto record=[&](std::size_t i,std::size_t other,bool isStatic,const Contact& c) {
        if(!events)return;
        const std::size_t key=i*256+(isStatic?128+other:other);
        const unsigned char mask=(unsigned char)(1u<<(key&7));
        if(scratch->seen[key>>3]&mask)return;
        scratch->seen[key>>3]|=mask;scratch->total++;
        if(scratch->count<events->capacity)scratch->recorded[scratch->count++]={(int)i,isStatic?-1:(int)other,isStatic?(int)other:-1,c};
    };
    for(int it=0;it<cfg.iterations;it++){
        for(std::size_t i=0;i<count;i++){
            Body& a=next[i];
            for(std::size_t j=i+1;j<count;j++){
                Body& b=next[j];if(a.inverseMass==0 && b.inverseMass==0)continue;
                // Bounding cubes are conservative; exact sphere contact follows.
                astra_physics::Aabb box{sub(b.position,{b.radius,b.radius,b.radius}),add(b.position,{b.radius,b.radius,b.radius})};
                if(!astra_physics::sphereMayOverlapAabb(a.position,a.radius,box))continue;
                Contact c;Status status=astra_physics::sphereContact(asSphere(a),asSphere(b),c);
                if(status==Status::Invalid)return StepStatus::Invalid;
                if(status==Status::Hit){record(i,j,false,c);solve(a,&b,c,cfg);result.contacts++;}
            }
            if(a.inverseMass==0)continue;
            for(std::size_t j=0;j<staticCount;j++){
                if(!validBody(a))return StepStatus::Invalid;
                if(!astra_physics::sphereMayOverlapAabb(a.position,a.radius,bounds[j]))continue;
                Contact c;Status status=astra_physics::contact_detail::validatedSphereContact(asSphere(a),statics[j],rotations[j],c);
                if(status==Status::Invalid)return StepStatus::Invalid;
                if(status==Status::Hit){record(i,j,true,c);solve(a,nullptr,c,cfg,materials?&materials[j]:nullptr);result.contacts++;}
            }
        }
    }
    for(std::size_t i=0;i<count;i++)if(!validBody(next[i]))return StepStatus::Invalid;
    for(std::size_t i=0;i<count;i++)bodies[i]=next[i];
    if(stats)*stats=result;
    if(events) {
        for(std::size_t i=0;i<scratch->count;i++)events->data[i]=scratch->recorded[i];
        events->count=scratch->count;events->total=scratch->total;
    }
    return StepStatus::Ok;
}
} // namespace astra_sphere_world
