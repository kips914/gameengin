#include "engine/native/physics_queries.hpp"
#include <cassert>
#include <cmath>
#include <limits>
using namespace astra_physics;
static bool close(double a,double b,double eps=1e-8){return std::abs(a-b)<eps;}
static void vec(Vec3 a,Vec3 b){assert(close(a.x,b.x)&&close(a.y,b.y)&&close(a.z,b.z));}
int main(){
    Collider c; c.shape=Shape::Sphere;c.radius=1;
    Ray ray{{-5,0,0},{3,0,0},100};Hit h;
    assert(raycast(c,ray,h)==Status::Hit);assert(close(h.distance,4));vec(h.point,{-1,0,0});vec(h.normal,{-1,0,0});assert(h.triangle==-1);
    ray={{0,0,0},{1,0,0},1};assert(raycast(c,ray,h)==Status::Hit);assert(close(h.distance,1));vec(h.normal,{1,0,0});
    ray={{-5,1,0},{1,0,0},10};assert(raycast(c,ray,h)==Status::Hit);assert(close(h.distance,5));vec(h.normal,{0,1,0});
    ray={{-5,0,0},{1,0,0},3};h.distance=123;assert(raycast(c,ray,h)==Status::Miss);assert(h.distance==123);
    ray={{-1000000000,0,0},{1,0,0},1e9};assert(raycast(c,ray,h)==Status::Hit);assert(close(h.distance,999999999));
    c.radius=-1;assert(raycast(c,ray,h)==Status::Invalid);c.radius=1e-9;assert(raycast(c,ray,h)==Status::Invalid);c.radius=1;ray.direction={0,0,0};assert(raycast(c,ray,h)==Status::Invalid);
    ray.direction={std::numeric_limits<double>::quiet_NaN(),0,0};assert(raycast(c,ray,h)==Status::Invalid);
    c.shape=Shape::Box;c.halfExtents={1,2,3};const double s=std::sqrt(.5);c.pose.rotation={0,s,0,s};
    ray={{-10,0,0},{1,0,0},20};assert(raycast(c,ray,h)==Status::Hit);assert(close(h.distance,7));vec(h.normal,{-1,0,0});
    ray={{0,0,0},{0,1,0},20};assert(raycast(c,ray,h)==Status::Hit);assert(close(h.distance,2));vec(h.normal,{0,1,0});
    ray={{0,3,0},{1,0,0},20};assert(raycast(c,ray,h)==Status::Miss);
    c.pose.rotation={0,0,0,1};c.shape=Shape::Capsule;c.radius=1;c.halfSegment=2;
    ray={{0,5,0},{0,-4,0},5};assert(raycast(c,ray,h)==Status::Hit);assert(close(h.distance,2));vec(h.normal,{0,1,0});
    ray={{0,0,0},{1,0,0},10};assert(raycast(c,ray,h)==Status::Hit);assert(close(h.distance,1));vec(h.normal,{1,0,0});
    ray={{-5,2,0},{1,0,0},10};assert(raycast(c,ray,h)==Status::Hit);assert(close(h.distance,4));vec(h.normal,{-1,0,0});
    c.halfSegment=0;ray={{0,0,-3},{0,0,1},5};assert(raycast(c,ray,h)==Status::Hit);assert(close(h.distance,2));vec(h.normal,{0,0,-1});
    c.halfSegment=-1;assert(raycast(c,ray,h)==Status::Invalid);
    Vec3 vertices[]={{-1,-1,0},{1,-1,0},{0,1,0},{-1,-1,-2},{1,-1,-2},{0,1,-2}};
    std::uint32_t idx[]={3,4,5,0,1,2};c.shape=Shape::Mesh;c.mesh={vertices,6,idx,6};
    ray={{0,0,5},{0,0,-1},10};assert(raycast(c,ray,h)==Status::Hit);assert(close(h.distance,5));assert(h.triangle==1);vec(h.normal,{0,0,1});
    ray={{0,0,-1},{0,0,1},10};assert(raycast(c,ray,h)==Status::Hit);assert(close(h.distance,1));assert(h.triangle==1);vec(h.normal,{0,0,1});
    ray={{2,0,5},{0,0,-1},10};assert(raycast(c,ray,h)==Status::Miss);
    idx[0]=99;assert(raycast(c,ray,h)==Status::Invalid);idx[0]=3;
    c.pose.position={0,0,2};ray={{0,0,5},{0,0,-1},10};assert(raycast(c,ray,h)==Status::Hit);assert(close(h.distance,3));
    vertices[1].x=std::numeric_limits<double>::infinity();assert(raycast(c,ray,h)==Status::Invalid);
    Collider bodies[2];bodies[0].shape=Shape::Sphere;bodies[0].radius=1;bodies[0].pose.position={4,0,0};
    bodies[1].shape=Shape::Box;bodies[1].halfExtents={1,1,1};
    Ray all{{-5,0,0},{1,0,0},20};std::size_t which=99;h.distance=77;
    assert(raycastClosest(bodies,2,all,h,which)==Status::Hit);assert(which==1&&close(h.distance,4));
    bodies[0].pose.position={0,0,0};assert(raycastClosest(bodies,2,all,h,which)==Status::Hit);assert(which==0); // ties
    bodies[1].halfExtents={0,1,1};h.distance=77;which=99;
    assert(raycastClosest(bodies,2,all,h,which)==Status::Invalid);assert(h.distance==77&&which==99);
    assert(raycastClosest(nullptr,0,all,h,which)==Status::Miss);assert(raycastClosest(nullptr,1,all,h,which)==Status::Invalid);
    // Random rays aimed through the centre exercise quaternion conversion and
    // non-unit input directions without relying on the quadratic implementation.
    std::uint32_t seed=7;auto random=[&](){seed=seed*1664525u+1013904223u;return (double)(seed & 0xffffff)/8388608.0-1.0;};
    Collider sphere;sphere.shape=Shape::Sphere;sphere.radius=0.75;sphere.pose.position={3,-2,4};sphere.pose.rotation={0.2,0.3,0.4,0.5};
    for(int i=0;i<1000;i++) {
        Vec3 d{random(),random(),random()};double length=std::sqrt(dot(d,d));if(length<1e-5)continue;d=mul(d,1/length);
        Ray r{add(sphere.pose.position,mul(d,-10)),mul(d,3),20};
        assert(raycast(sphere,r,h)==Status::Hit);assert(std::abs(h.distance-9.25)<1e-8);
        assert(std::abs(dot(h.normal,h.normal)-1)<1e-8);
    }
}
