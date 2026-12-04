#include "engine/native/sphere_world.hpp"
#include <cassert>
#include <cmath>
using namespace astra_sphere_world;
int main() {
 Config cfg;cfg.gravity={0,0,0};cfg.iterations=8;
 Body bodies[3];bodies[0].position={0,.49,0};bodies[1].position={.9,.49,0};bodies[2].position={10,0,0};
 Collider floor;floor.shape=astra_physics::Shape::Box;floor.halfExtents={5,.5,5};floor.pose.position={0,-.5,0};
 ContactEvent storage[MaxContactEvents]{};ContactEvents out{storage,MaxContactEvents,99,99};Stats stats;
 assert(step(bodies,3,&floor,1,cfg,.001,&stats,nullptr,&out)==StepStatus::Ok);
 assert(out.total==3 && out.count==3 && stats.contacts>=out.total);
 assert(storage[0].body==0 && storage[0].otherBody==1 && storage[0].collider==-1);
 assert(storage[0].contact.normal.x<-.99 && storage[0].contact.penetration>0);
 assert(storage[1].body==0 && storage[1].otherBody==-1 && storage[1].collider==0 && storage[1].contact.normal.y>.99);
 assert(storage[2].body==1 && storage[2].otherBody==-1 && storage[2].collider==0);
 // Independent analytic two-sphere oracle, before any solver correction.
 // Vary radii, separation and orientation; first contact must be on sphere B.
 for(int i=0;i<1000;i++) {
  const double ra=.2+(i%13)*.07,rb=.3+(i%11)*.09;
  const double fraction=.205+(i%17)*.1,dist=(ra+rb)*fraction,angle=i*.173;
  const double nx=std::cos(angle),ny=std::sin(angle);
  Body pair[2];pair[0].radius=ra;pair[1].radius=rb;
  pair[1].position={2,3,-1};pair[0].position={2+nx*dist,3+ny*dist,-1};
  const double dx=pair[0].position.x-pair[1].position.x,dy=pair[0].position.y-pair[1].position.y;
  const double actual=std::hypot(dx,dy);Config once=cfg;once.iterations=1;
  ContactEvent record;ContactEvents output{&record,1,0,0};
  assert(step(pair,2,nullptr,0,once,.001,nullptr,nullptr,&output)==StepStatus::Ok);
  if(actual>ra+rb)assert(output.total==0 && output.count==0);
  else {
   assert(output.total==1 && output.count==1 && record.body==0 && record.otherBody==1);
   assert(std::abs(record.contact.normal.x-dx/actual)<1e-10 && std::abs(record.contact.normal.y-dy/actual)<1e-10);
   assert(std::abs(record.contact.point.x-(2+rb*dx/actual))<1e-10 && std::abs(record.contact.point.y-(3+rb*dy/actual))<1e-10);
   assert(std::abs(record.contact.penetration-(ra+rb-actual))<1e-10);
  }
 }
 // Exactly representable axis-aligned tangency is a zero-depth contact.
 Body tangent[2];tangent[0].position={0,0,0};tangent[1].position={1,0,0};
 ContactEvent touch;ContactEvents touchOut{&touch,1,0,0};Config once=cfg;once.iterations=1;
 assert(step(tangent,2,nullptr,0,once,.001,nullptr,nullptr,&touchOut)==StepStatus::Ok);
 assert(touchOut.count==1 && touch.contact.penetration==0);
 // Truncation is explicit, deterministic, and doesn't alter the simulation.
 Body a[3],b[3];for(int i=0;i<3;i++){a[i]=Body{};b[i]=Body{};}a[0].position=b[0].position={0,.49,0};a[1].position=b[1].position={.9,.49,0};a[2].position=b[2].position={10,0,0};
 ContactEvent small[1]{};ContactEvents limited{small,1,7,8};
 assert(step(a,3,&floor,1,cfg,.001,nullptr,nullptr,&limited)==StepStatus::Ok);
 assert(limited.total==3 && limited.count==1 && small[0].body==0 && small[0].otherBody==1);
 assert(step(b,3,&floor,1,cfg,.001)==StepStatus::Ok);
 for(int i=0;i<3;i++)assert(a[i].position.x==b[i].position.x && a[i].position.y==b[i].position.y && a[i].velocity.x==b[i].velocity.x);
 ContactEvents counts{nullptr,0,7,8};a[0].position={0,.49,0};a[1].position={.9,.49,0};a[2].position={10,0,0};
 assert(step(a,3,&floor,1,cfg,.001,nullptr,nullptr,&counts)==StepStatus::Ok && counts.count==0 && counts.total==3);
 // Failure leaves bodies, event data and metadata untouched.
 Body saved=a[0];small[0].body=73;limited.count=7;limited.total=8;cfg.iterations=0;
 assert(step(a,3,&floor,1,cfg,.001,nullptr,nullptr,&limited)==StepStatus::Invalid);
 assert(a[0].position.x==saved.position.x && small[0].body==73 && limited.count==7 && limited.total==8);
 // Failure after a contact was observed also leaves its output untouched.
 cfg.iterations=4;Body edge[2];edge[0].position.x=1e9;edge[1].position.x=1e9-.5;
 Body edgeBefore[2]={edge[0],edge[1]};small[0].body=73;limited.count=7;limited.total=8;
 assert(step(edge,2,&floor,1,cfg,.001,nullptr,nullptr,&limited)==StepStatus::Invalid);
 assert(edge[0].position.x==edgeBefore[0].position.x && edge[1].position.x==edgeBefore[1].position.x);
 assert(small[0].body==73 && limited.count==7 && limited.total==8);
 cfg.iterations=4;limited.capacity=MaxContactEvents+1;
 assert(step(a,3,&floor,1,cfg,.001,nullptr,nullptr,&limited)==StepStatus::Invalid);
 limited.capacity=1;limited.data=nullptr;assert(step(a,3,&floor,1,cfg,.001,nullptr,nullptr,&limited)==StepStatus::Invalid);
 // At capacity 256, crowded scenes report the omitted unique contacts.
 Body crowded[128];for(int i=0;i<128;i++){crowded[i].radius=100;crowded[i].position={(double)i*.01,0,0};}
 ContactEvents full{storage,MaxContactEvents,0,0};
 assert(step(crowded,128,nullptr,0,cfg,.001,&stats,nullptr,&full)==StepStatus::Ok);
 assert(full.count==MaxContactEvents && full.total>MaxContactEvents && stats.contacts>=full.total);
 // Exercise the final bit in the pair table (body 127, static collider 127).
 Body boundaryBodies[128];Collider boundaryStatics[128];
 for(int i=0;i<128;i++) {
  boundaryBodies[i].inverseMass=0;boundaryBodies[i].position={-1000.-4*i,0,0};
  boundaryStatics[i].shape=astra_physics::Shape::Sphere;boundaryStatics[i].pose.position={1000.+4*i,0,0};boundaryStatics[i].radius=.5;
 }
 boundaryBodies[127].inverseMass=1;boundaryBodies[127].position={0,.49,0};
 boundaryStatics[127]=floor;full.count=full.total=0;
 assert(step(boundaryBodies,128,boundaryStatics,128,cfg,.001,&stats,nullptr,&full)==StepStatus::Ok);
 assert(full.count==1 && full.total==1 && storage[0].body==127 && storage[0].collider==127);
 // All-zero masses are ignored, and empty steps reset the output counts.
 Body inert[2];inert[0].inverseMass=inert[1].inverseMass=0;inert[1].position.x=.2;
 limited.data=small;limited.count=5;limited.total=5;
 assert(step(inert,2,&floor,1,cfg,.001,nullptr,nullptr,&limited)==StepStatus::Ok && limited.count==0 && limited.total==0);
}
