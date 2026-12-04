#include "engine/native/physics_contacts.hpp"
#include <cassert>
#include <cmath>
#include <random>
using namespace astra_physics;
static bool near(double a,double b,double e=1e-8){return std::abs(a-b)<e;}
static Collider capsule(Vec3 p,double radius,double h){Collider c;c.shape=Shape::Capsule;c.pose.position=p;c.radius=radius;c.halfSegment=h;return c;}
int main(){
 Collider a=capsule({0,0,0},.5,2),b=capsule({.8,0,0},.5,2);Contact c,d;
 assert(capsuleContact(a,b,c)==Status::Hit&&near(c.penetration,.2)&&near(c.normal.x,-1)&&near(c.point.x,.3));
 b.pose.position={0,5,0};assert(capsuleContact(a,b,c)==Status::Hit&&near(c.penetration,0)&&near(c.normal.y,-1));
 b.pose.position={0,5.1,0};c.penetration=77;assert(capsuleContact(a,b,c)==Status::Miss&&c.penetration==77);
 b.pose.position={0,0,0};assert(capsuleContact(a,b,c)==Status::Hit&&near(c.penetration,1)&&near(dot(c.normal,c.normal),1)&&near(c.normal.y,0));
 b.pose.rotation={0,0,std::sin(3.141592653589793/4),std::cos(3.141592653589793/4)};
 assert(capsuleContact(a,b,c)==Status::Hit&&near(std::abs(c.normal.z),1));
 b.shape=Shape::Sphere;b.pose.position={0,2.8,0};assert(capsuleContact(a,b,c)==Status::Hit&&near(c.penetration,.2)&&near(c.normal.y,-1));
 // Long nearly parallel segments can cross far from their endpoints.
 a=capsule({0,0,0},.0001,1000000);b=capsule({.005,0,0},.0001,1000000);b.pose.rotation={0,0,5e-9,1};
 assert(capsuleContact(a,b,c)==Status::Hit&&c.penetration>.00019);
 b.radius=-1;c.penetration=77;assert(capsuleContact(a,b,c)==Status::Invalid&&c.penetration==77);
 std::mt19937 rng(91);std::uniform_real_distribution<double> x(-3,3),r(.1,2);
 for(int i=0;i<20000;i++){
  a=capsule({x(rng),x(rng),x(rng)},r(rng),r(rng));b=capsule({x(rng),x(rng),x(rng)},r(rng),r(rng));
  a.pose.rotation={x(rng),x(rng),x(rng),x(rng)};b.pose.rotation={x(rng),x(rng),x(rng),x(rng)};
  Status ab=capsuleContact(a,b,c),ba=capsuleContact(b,a,d);assert(ab==ba&&ab!=Status::Invalid);
  if(ab==Status::Hit){assert(near(c.penetration,d.penetration,1e-7));assert(near(dot(c.normal,d.normal),-1,1e-7));}
 }
 for(int i=0;i<5000;i++){
  a=capsule({x(rng),x(rng),x(rng)},r(rng),0);b=capsule({x(rng),x(rng),x(rng)},r(rng),r(rng));
  b.pose.rotation={x(rng),x(rng),x(rng),x(rng)};Collider ball=a;ball.shape=Shape::Sphere;
  Status ab=capsuleContact(a,b,c),reference=sphereContact(ball,b,d);assert(ab==reference);
  if(ab==Status::Hit){assert(near(c.penetration,d.penetration,1e-7));assert(near(dot(c.normal,d.normal),1,1e-7));}
 }
}
