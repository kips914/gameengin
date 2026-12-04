#include "engine/native/sphere_world.hpp"
#include <cassert>
#include <cmath>
#include <limits>
using namespace astra_sphere_world;
static bool near(double a,double b,double eps=1e-6){return std::abs(a-b)<eps;}
int main(){
 Config cfg;cfg.gravity={0,0,0};Body b;b.force={2,0,0};b.inverseMass=.5;Stats s;
 assert(step(&b,1,nullptr,0,cfg,.01,&s)==StepStatus::Ok);assert(near(b.velocity.x,.01)&&near(b.position.x,.0001)&&b.force.x==0&&s.contacts==0);
 Body pair[2];pair[0].position={-.49,0,0};pair[1].position={.49,0,0};pair[0].velocity={1,0,0};pair[1].velocity={-1,0,0};pair[0].restitution=pair[1].restitution=1;
 assert(step(pair,2,nullptr,0,cfg,.001,&s)==StepStatus::Ok);assert(near(pair[0].velocity.x,-1)&&near(pair[1].velocity.x,1));assert(pair[0].position.x<-.49&&pair[1].position.x>.49&&s.contacts>0);
 pair[0].position={-.49,0,0};pair[1].position={.49,0,0};pair[0].velocity={1,1,0};pair[1].velocity={};pair[0].restitution=pair[1].restitution=0;pair[0].friction=pair[1].friction=1;pair[1].inverseMass=0;
 assert(step(pair,2,nullptr,0,cfg,.001)==StepStatus::Ok);assert(near(pair[0].velocity.x,0,.005)&&pair[0].velocity.y<1&&near(pair[1].position.x,.49));
 // Tiny spheres also separate: slop is relative to size.
 Body tiny[2];tiny[0].radius=tiny[1].radius=1e-5;tiny[1].position.x=1e-5;cfg.iterations=8;
 assert(step(tiny,2,nullptr,0,cfg,.001)==StepStatus::Ok);assert(tiny[1].position.x-tiny[0].position.x>1.99e-5);cfg.iterations=4;
 Collider floor;floor.shape=astra_physics::Shape::Box;floor.halfExtents={5,.5,5};floor.pose.position={0,-.5,0};
 // Static material affects bounce and Coulomb friction; invalid arrays are atomic.
 cfg.gravity={0,0,0};SurfaceMaterial surface{1,0};b=Body{};b.position.y=.49;b.velocity={1,-2,0};b.restitution=1;b.friction=1;
 assert(step(&b,1,&floor,1,cfg,.001,nullptr,&surface)==StepStatus::Ok);assert(near(b.velocity.x,1)&&near(b.velocity.y,2));
 surface={0,1};b=Body{};b.position.y=.49;b.velocity={1,-2,0};b.restitution=1;b.friction=1;
 assert(step(&b,1,&floor,1,cfg,.001,nullptr,&surface)==StepStatus::Ok);assert(near(b.velocity.x,0)&&near(b.velocity.y,0));
 surface.friction=-1;Body unchanged=b;s.contacts=77;assert(step(&b,1,&floor,1,cfg,.001,&s,&surface)==StepStatus::Invalid);assert(b.position.y==unchanged.position.y && s.contacts==77);
 b=Body{};b.position={0,3,0};cfg.gravity={0,-9.81,0};for(int i=0;i<1200;i++)assert(step(&b,1,&floor,1,cfg,1.0/120)==StepStatus::Ok);
 assert(std::abs(b.position.y-.5)<.002&&std::abs(b.velocity.y)<1e-8);
 // Two-sided mesh floor also holds the sphere (discrete contacts only).
 astra_physics::Vec3 verts[]={{-5,0,-5},{5,0,-5},{0,0,5}};std::uint32_t indices[]={0,1,2};Collider mesh;mesh.shape=astra_physics::Shape::Mesh;mesh.mesh={verts,3,indices,3};
 b=Body{};b.position={0,3,0};for(int i=0;i<1200;i++)assert(step(&b,1,&mesh,1,cfg,1.0/120)==StepStatus::Ok);assert(std::abs(b.position.y-.5)<.002);
 b.force={1,2,3};Body previous=b;s.contacts=77;assert(step(&b,1,&floor,1,cfg,-1,&s)==StepStatus::Invalid);assert(b.force.x==previous.force.x&&b.position.y==previous.position.y&&s.contacts==77);
 Collider malformed=floor;malformed.halfExtents.x=-1;assert(step(&b,1,&malformed,1,cfg,.01,&s)==StepStatus::Invalid);assert(b.force.x==previous.force.x&&s.contacts==77);
 b.velocity.x=std::numeric_limits<double>::quiet_NaN();assert(step(&b,1,nullptr,0,cfg,.01,&s)==StepStatus::Invalid&&s.contacts==77);
 // Finite inputs that overflow the supported world bound fail atomically.
 b=Body{};b.position.x=1e9;b.velocity.x=1e9;b.force.x=1;previous=b;assert(step(&b,1,nullptr,0,cfg,.01)==StepStatus::Invalid);assert(b.position.x==previous.position.x&&b.force.x==previous.force.x);
 b=Body{};b.inverseMass=0;b.velocity.x=1;previous=b;assert(step(&b,1,nullptr,0,cfg,.01)==StepStatus::Invalid);assert(b.velocity.x==previous.velocity.x);
 // Triangle-work limit rejects the whole step before consuming forces.
 std::uint32_t many[6003];for(int i=0;i<6003;i++)many[i]=i%3;mesh.mesh={verts,3,many,6003};
 Body large[128];large[0].force.x=1;cfg.iterations=16;s.contacts=77;
 assert(step(large,128,&mesh,1,cfg,.01,&s)==StepStatus::Invalid);assert(large[0].force.x==1&&s.contacts==77);
 assert(step(nullptr,0,nullptr,0,cfg,.01)==StepStatus::Ok);
}
