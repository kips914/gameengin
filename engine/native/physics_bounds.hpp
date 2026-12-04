#pragma once
#include "physics_queries.hpp"
#include <algorithm>
#include <cmath>

// World-space conservative AABBs for broadphase pruning. Mesh bounds include
// all vertices (even unused ones). Rotations/translations only, no scale.
namespace astra_physics {
struct Aabb {Vec3 min{},max{};};
namespace bounds_detail {
inline Aabb validatedBounds(const Collider& c,Quat q) {
    Vec3 center=c.pose.position,ext{};
    if(c.shape==Shape::Sphere)ext={c.radius,c.radius,c.radius};
    else if(c.shape==Shape::Capsule) {
        Vec3 axis=rotate(q,{0,1,0});ext={c.radius+std::abs(axis.x)*c.halfSegment,c.radius+std::abs(axis.y)*c.halfSegment,c.radius+std::abs(axis.z)*c.halfSegment};
    } else {
        Vec3 h=c.halfExtents,localCenter{};
        if(c.shape==Shape::Mesh){
            Vec3 lo=c.mesh.vertices[0],hi=lo;
            for(std::size_t i=1;i<c.mesh.vertexCount;i++){
                Vec3 v=c.mesh.vertices[i];lo={std::min(lo.x,v.x),std::min(lo.y,v.y),std::min(lo.z,v.z)};
                hi={std::max(hi.x,v.x),std::max(hi.y,v.y),std::max(hi.z,v.z)};
            }
            localCenter=mul(add(lo,hi),.5);h=mul(sub(hi,lo),.5);center=add(center,rotate(q,localCenter));
        }
        Vec3 x=rotate(q,{1,0,0}),y=rotate(q,{0,1,0}),z=rotate(q,{0,0,1});
        ext={std::abs(x.x)*h.x+std::abs(y.x)*h.y+std::abs(z.x)*h.z,
             std::abs(x.y)*h.x+std::abs(y.y)*h.y+std::abs(z.y)*h.z,
             std::abs(x.z)*h.x+std::abs(y.z)*h.y+std::abs(z.z)*h.z};
    }
    return {sub(center,ext),add(center,ext)};
}
} // namespace bounds_detail
// Output is unchanged for invalid input.
inline Status colliderBounds(const Collider& collider,Aabb& output) {
    Quat q;if(!colliderValid(collider,q))return Status::Invalid;
    Aabb bounds=bounds_detail::validatedBounds(collider,q);
    output=bounds;return Status::Hit;
}
inline bool sphereMayOverlapAabb(Vec3 center,double radius,const Aabb& b) {
    // Roundoff margin keeps pruning conservative for large, rotated geometry.
    double m=std::max({1.0,std::abs(center.x),std::abs(center.y),std::abs(center.z),
        std::abs(b.min.x),std::abs(b.min.y),std::abs(b.min.z),std::abs(b.max.x),std::abs(b.max.y),std::abs(b.max.z)});
    double r=radius+1e-12*m;
    return center.x+r>=b.min.x && center.x-r<=b.max.x && center.y+r>=b.min.y && center.y-r<=b.max.y && center.z+r>=b.min.z && center.z-r<=b.max.z;
}
} // namespace astra_physics
