#include "engine/native/physics_contacts.hpp"
#include <cassert>
#include <cmath>
#include <limits>
#include <random>
using namespace astra_physics;
static bool near(double a,double b,double e=1e-8){return std::abs(a-b)<e;}
static Collider sphere(Vec3 p,double r){Collider c;c.shape=Shape::Sphere;c.pose.position=p;c.radius=r;return c;}
int main(){
 Collider a=sphere({0,0,0},1),b=sphere({1.5,0,0},1);Contact h;
 assert(sphereContact(a,b,h)==Status::Hit && near(h.penetration,.5) && near(h.normal.x,-1) && near(h.point.x,.5));
 Contact reverse;assert(sphereContact(b,a,reverse)==Status::Hit && near(reverse.penetration,h.penetration) && near(reverse.normal.x,-h.normal.x));
 b.pose.position={2,0,0};assert(sphereContact(a,b,h)==Status::Hit&&near(h.penetration,0));
 b.pose.position={2.01,0,0};h.penetration=123;assert(sphereContact(a,b,h)==Status::Miss&&h.penetration==123);
 b.pose.position={0,0,0};assert(sphereContact(a,b,h)==Status::Hit&&near(h.penetration,2)&&near(dot(h.normal,h.normal),1));
 Collider box;box.shape=Shape::Box;box.halfExtents={1,2,3};box.pose.rotation={0,0,std::sin(3.141592653589793/4),std::cos(3.141592653589793/4)};
 a=sphere({0,1.5,0},1);assert(sphereContact(a,box,h)==Status::Hit&&near(h.penetration,.5)&&near(h.normal.y,1));
 a=sphere({0,0,0},.5);assert(sphereContact(a,box,h)==Status::Hit&&near(h.penetration,1.5)&&near(h.normal.y,1));
 a=sphere({2.9,1.9,0},.5);assert(sphereContact(a,box,h)==Status::Miss);
 Collider cap;cap.shape=Shape::Capsule;cap.radius=.5;cap.halfSegment=2;
 a=sphere({0,3,0},.5);assert(sphereContact(a,cap,h)==Status::Hit&&near(h.penetration,0)&&near(h.normal.y,1));
 a=sphere({.8,0,0},.5);assert(sphereContact(a,cap,h)==Status::Hit&&near(h.penetration,.2)&&near(h.point.x,.5));
 Vec3 vertices[]={{-2,-2,0},{2,-2,0},{0,2,0},{0,0,0}};std::uint32_t idx[]={0,0,3,0,1,2};Collider mesh;mesh.shape=Shape::Mesh;mesh.mesh={vertices,4,idx,6};
 a=sphere({0,0,.25},.5);assert(sphereContact(a,mesh,h)==Status::Hit&&h.triangle==1&&near(h.penetration,.25)&&near(h.normal.z,1));
 a.pose.position.z=-.25;assert(sphereContact(a,mesh,h)==Status::Hit&&near(h.normal.z,-1));
 a.pose.position={0,0,0};assert(sphereContact(a,mesh,h)==Status::Hit&&near(h.normal.z,1));
 a.pose.position={3,3,0};assert(sphereContact(a,mesh,h)==Status::Miss);
 a.pose.position={0,0,0};idx[5]=7;h.penetration=77;assert(sphereContact(a,mesh,h)==Status::Invalid&&h.penetration==77);idx[5]=2;
 a.radius=std::numeric_limits<double>::quiet_NaN();assert(sphereContact(a,mesh,h)==Status::Invalid&&h.penetration==77);
 // Rigid transforms preserve sphere/box contacts, normals and points.
 std::mt19937 trng(125);std::uniform_real_distribution<double> td(-2,2);
 for(int i=0;i<2000;i++){
  Collider box1;box1.shape=Shape::Box;box1.halfExtents={1,1,1};
  Collider ball=sphere({td(trng),td(trng),td(trng)},.4);Contact original,transformed;
  Status initial=sphereContact(ball,box1,original);
  Quat q{td(trng),td(trng),td(trng),td(trng)},unit;Pose p{{},q};assert(poseValid(p,unit));
  Vec3 shift{td(trng),td(trng),td(trng)};ball.pose.position=add(shift,rotate(unit,ball.pose.position));box1.pose.position=shift;box1.pose.rotation=unit;
  Status actual=sphereContact(ball,box1,transformed);assert(actual==initial);
  if(actual==Status::Hit){Vec3 pt=add(shift,rotate(unit,original.point)),n=rotate(unit,original.normal);
   assert(near(transformed.penetration,original.penetration));assert(near(dot(n,transformed.normal),1));assert(near(dot(sub(pt,transformed.point),sub(pt,transformed.point)),0));}
 }
 // Symmetry and translation invariance for random, non-coincident spheres.
 std::mt19937 rng(46);std::uniform_real_distribution<double> d(-10,10),r(.1,3);
 for(int i=0;i<10000;i++){
  a=sphere({d(rng),d(rng),d(rng)},r(rng));b=sphere({d(rng),d(rng),d(rng)},r(rng));
  Status x=sphereContact(a,b,h),y=sphereContact(b,a,reverse);assert(x==y);
  if(x==Status::Hit){assert(near(h.penetration,reverse.penetration));assert(near(dot(h.normal,reverse.normal),-1));}
  Vec3 shift{d(rng),d(rng),d(rng)};a.pose.position=add(a.pose.position,shift);b.pose.position=add(b.pose.position,shift);
  Contact shifted;assert(sphereContact(a,b,shifted)==x);if(x==Status::Hit)assert(near(shifted.penetration,h.penetration));
 }
}
