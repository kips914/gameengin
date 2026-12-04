#include "engine/native/physics_bounds.hpp"
#include "engine/native/physics_contacts.hpp"
#include <cassert>
#include <random>
using namespace astra_physics;
static bool inside(Vec3 p,const Aabb& b){return p.x>=b.min.x-1e-9&&p.x<=b.max.x+1e-9&&p.y>=b.min.y-1e-9&&p.y<=b.max.y+1e-9&&p.z>=b.min.z-1e-9&&p.z<=b.max.z+1e-9;}
int main(){
 std::mt19937 rng(401);std::uniform_real_distribution<double> d(-4,4),r(.01,2);
 Vec3 verts[]={{-1,-2,0},{2,-1,.5},{.3,3,-1},{3,4,2}};std::uint32_t indices[]={0,1,2};
 for(int shape=0;shape<4;shape++)for(int i=0;i<5000;i++){
  Collider c;c.shape=static_cast<Shape>(shape);c.pose.position={d(rng),d(rng),d(rng)};c.pose.rotation={d(rng),d(rng),d(rng),d(rng)};
  c.radius=r(rng);c.halfSegment=r(rng);c.halfExtents={r(rng),r(rng),r(rng)};c.mesh={verts,4,indices,3};
  Quat q;assert(poseValid(c.pose,q));Aabb bounds;assert(colliderBounds(c,bounds)==Status::Hit);
  if(c.shape==Shape::Box)for(int x=-1;x<=1;x+=2)for(int y=-1;y<=1;y+=2)for(int z=-1;z<=1;z+=2){Vec3 point{x*c.halfExtents.x,y*c.halfExtents.y,z*c.halfExtents.z};assert(inside(add(c.pose.position,rotate(q,point)),bounds));}
  if(c.shape==Shape::Mesh)for(Vec3 p:verts)assert(inside(add(c.pose.position,rotate(q,p)),bounds));
  if(c.shape==Shape::Capsule)for(int sign=-1;sign<=1;sign+=2){Vec3 center=add(c.pose.position,rotate(q,{0,sign*c.halfSegment,0}));assert(inside(add(center,{c.radius,0,0}),bounds));assert(inside(sub(center,{0,c.radius,0}),bounds));}
  Collider ball;ball.shape=Shape::Sphere;ball.radius=r(rng);ball.pose.position=add(c.pose.position,{d(rng),d(rng),d(rng)});Contact contact;
  Status status=sphereContact(ball,c,contact);assert(status!=Status::Invalid);
  if(status==Status::Hit)assert(sphereMayOverlapAabb(ball.pose.position,ball.radius,bounds));
 }
 Collider bad;bad.shape=Shape::Box;bad.halfExtents={-1,1,1};Aabb result;result.min.x=123;assert(colliderBounds(bad,result)==Status::Invalid&&result.min.x==123);
}
