#pragma once
#include "physics_queries.hpp"
#include <algorithm>

// Experimental sphere and capsule contact queries, not a complete rigid-body
// collision system. Meshes are two-sided surfaces, not closed solid volumes.
// The normal points from collider B towards sphere A (towards the nearest exit
// when A's centre is inside a solid). Penetration >= 0, including tangency.
// point is on B. On Miss/Invalid, the caller's output is unchanged.
namespace astra_physics {
struct Contact { Vec3 point{}, normal{}; double penetration=0; int triangle=-1; };

namespace contact_detail {
inline double clamp(double x,double lo,double hi) {return std::max(lo,std::min(hi,x));}
inline Vec3 normalizedOr(Vec3 v,Vec3 fallback) {
    double n2=dot(v,v);
    return n2>0 ? mul(v,1.0/std::sqrt(n2)) : fallback;
}
// Closest point on a non-degenerate triangle (Ericson's Voronoi regions).
inline Vec3 triangleClosest(Vec3 p,Vec3 a,Vec3 b,Vec3 c) {
    Vec3 ab=sub(b,a),ac=sub(c,a),ap=sub(p,a);
    double d1=dot(ab,ap),d2=dot(ac,ap);
    if(d1<=0 && d2<=0)return a;
    Vec3 bp=sub(p,b);double d3=dot(ab,bp),d4=dot(ac,bp);
    if(d3>=0 && d4<=d3)return b;
    double vc=d1*d4-d3*d2;
    if(vc<=0 && d1>=0 && d3<=0)return add(a,mul(ab,d1/(d1-d3)));
    Vec3 cp=sub(p,c);double d5=dot(ab,cp),d6=dot(ac,cp);
    if(d6>=0 && d5<=d6)return c;
    double vb=d5*d2-d1*d6;
    if(vb<=0 && d2>=0 && d6<=0)return add(a,mul(ac,d2/(d2-d6)));
    double va=d3*d6-d5*d4;
    if(va<=0 && d4-d3>=0 && d5-d6>=0)return add(b,mul(sub(c,b),(d4-d3)/((d4-d3)+(d5-d6))));
    double denom=1.0/(va+vb+vc);return add(a,add(mul(ab,vb*denom),mul(ac,vc*denom)));
}
inline bool sphereAgainstLocal(Vec3 center,double radius,const Collider& b,Contact& out) {
    Vec3 point{},normal{};double depth=0;int triangle=-1;
    if(b.shape==Shape::Box) {
        Vec3 h=b.halfExtents;
        point={clamp(center.x,-h.x,h.x),clamp(center.y,-h.y,h.y),clamp(center.z,-h.z,h.z)};
        Vec3 delta=sub(center,point);double d2=dot(delta,delta);
        if(d2>radius*radius)return false;
        if(d2>0) {double d=std::sqrt(d2);normal=mul(delta,1/d);depth=std::max(0.0,radius-d);}
        else {
            // Inside/on the solid: the closest face is the shortest exit.
            double x=h.x-std::abs(center.x),y=h.y-std::abs(center.y),z=h.z-std::abs(center.z);
            if(x<=y && x<=z){normal={center.x>=0?1.0:-1.0,0,0};point.x=normal.x*h.x;depth=radius+x;}
            else if(y<=z){normal={0,center.y>=0?1.0:-1.0,0};point.y=normal.y*h.y;depth=radius+y;}
            else {normal={0,0,center.z>=0?1.0:-1.0};point.z=normal.z*h.z;depth=radius+z;}
        }
    } else if(b.shape==Shape::Sphere || b.shape==Shape::Capsule) {
        Vec3 axisPoint{};
        if(b.shape==Shape::Capsule)axisPoint.y=clamp(center.y,-b.halfSegment,b.halfSegment);
        Vec3 delta=sub(center,axisPoint);double d2=dot(delta,delta),sum=radius+b.radius;
        if(d2>sum*sum)return false;
        double d=std::sqrt(d2);normal=normalizedOr(delta,{1,0,0});point=add(axisPoint,mul(normal,b.radius));depth=std::max(0.0,sum-d);
    } else { // closest point on all non-degenerate mesh triangles
        double best=radius*radius;bool found=false;
        for(std::size_t i=0;i<b.mesh.indexCount;i+=3) {
            Vec3 a=b.mesh.vertices[b.mesh.indices[i]],v=b.mesh.vertices[b.mesh.indices[i+1]],c=b.mesh.vertices[b.mesh.indices[i+2]];
            Vec3 ab=sub(v,a),ac=sub(c,a),n=cross(ab,ac);
            double n2=dot(n,n),scale=dot(ab,ab)*dot(ac,ac);
            // Skip degenerate / numerically ill-conditioned triangles.
            if(n2<=1e-30 || n2<=scale*1e-24)continue;
            Vec3 candidate=triangleClosest(center,a,v,c),delta=sub(center,candidate);double d2=dot(delta,delta);
            if(d2<=best && (!found || d2<best)) {
                found=true;best=d2;point=candidate;normal=normalizedOr(delta,mul(n,1/std::sqrt(n2)));triangle=(int)(i/3);
            }
        }
        if(!found)return false;
        depth=std::max(0.0,radius-std::sqrt(best));
    }
    out.point=point;out.normal=normal;out.penetration=depth;out.triangle=triangle;return true;
}
// Internal fast path; both colliders were validated and bq normalized by caller.
inline Status validatedSphereContact(const Collider& a,const Collider& b,Quat bq,Contact& out) {
    Quat inv{-bq.x,-bq.y,-bq.z,bq.w};
    Vec3 local=rotate(inv,sub(a.pose.position,b.pose.position));Contact candidate{};
    if(!contact_detail::sphereAgainstLocal(local,a.radius,b,candidate))return Status::Miss;
    candidate.point=add(b.pose.position,rotate(bq,candidate.point));candidate.normal=rotate(bq,candidate.normal);
    double n2=dot(candidate.normal,candidate.normal);
    if(!finite(candidate.point)||!finite(candidate.normal)||!finite(candidate.penetration)||candidate.penetration<0 || n2<1e-20 || !std::isfinite(n2))return Status::Invalid;
    candidate.normal=mul(candidate.normal,1/std::sqrt(n2));out=candidate;return Status::Hit;
}
} // namespace contact_detail

// Sphere A against any valid B collider, both in world space. Rotation on A is
// validated but has no geometric effect; non-uniform scale is not supported.
inline Status sphereContact(const Collider& a,const Collider& b,Contact& out) {
    Quat aq{},bq{};
    if(a.shape!=Shape::Sphere || !colliderValid(a,aq) || !colliderValid(b,bq))return Status::Invalid;
    return contact_detail::validatedSphereContact(a,b,bq,out);
}
// Capsule A against sphere/capsule B. Both center lines use local Y; radius
// and halfSegment describe a spherocylinder. Contact is a single closest-point
// contact, not a manifold. Coincident center lines have an arbitrary normal.
inline Status capsuleContact(const Collider& a,const Collider& b,Contact& out) {
    Quat aq{},bq{};
    if(a.shape!=Shape::Capsule || (b.shape!=Shape::Sphere && b.shape!=Shape::Capsule)
       || !colliderValid(a,aq) || !colliderValid(b,bq))return Status::Invalid;
    Vec3 axisA=rotate(aq,{0,1,0}),axisB=rotate(bq,{0,1,0});
    Vec3 a0=sub(a.pose.position,mul(axisA,a.halfSegment)),a1=add(a.pose.position,mul(axisA,a.halfSegment));
    const double hb=b.shape==Shape::Capsule?b.halfSegment:0;
    Vec3 b0=sub(b.pose.position,mul(axisB,hb)),b1=add(b.pose.position,mul(axisB,hb));
    if(!finite(a0)||!finite(a1)||!finite(b0)||!finite(b1))return Status::Invalid;
    Vec3 u=sub(a1,a0),v=sub(b1,b0),w=sub(a0,b0);
    double aa=dot(u,u),ee=dot(v,v),f=dot(v,w),s=0,t=0;
    if(aa<=1e-30 && ee<=1e-30) {} // both segments are points
    else if(aa<=1e-30)t=contact_detail::clamp(f/ee,0,1);
    else {
        double c=dot(u,w);
        if(ee<=1e-30)s=contact_detail::clamp(-c/aa,0,1);
        else {
            double bv=dot(u,v);Vec3 uv=cross(u,v);double denom=dot(uv,uv);
            // Cross products avoid subtracting almost equal aa*ee and bv*bv
            // for long, nearly parallel segments that still intersect.
            if(denom>1e-30)s=contact_detail::clamp(dot(cross(v,w),uv)/denom,0,1);
            t=(bv*s+f)/ee;
            if(t<0){t=0;s=contact_detail::clamp(-c/aa,0,1);}
            else if(t>1){t=1;s=contact_detail::clamp((bv-c)/aa,0,1);}
        }
    }
    Vec3 pa=add(a0,mul(u,s)),pb=add(b0,mul(v,t)),delta=sub(pa,pb);
    double d2=dot(delta,delta),sum=a.radius+b.radius;if(d2>sum*sum)return Status::Miss;
    Vec3 fallback=cross(axisA,axisB);
    if(dot(fallback,fallback)<1e-20){
        Vec3 axis=hb>0?axisB:axisA;
        Vec3 reference=std::abs(axis.x)<.8?Vec3{1,0,0}:Vec3{0,1,0};fallback=cross(axis,reference);
    }
    fallback=contact_detail::normalizedOr(fallback,{1,0,0});
    Vec3 normal=contact_detail::normalizedOr(delta,fallback);
    Contact result;result.normal=normal;result.point=add(pb,mul(normal,b.radius));
    result.penetration=std::max(0.0,sum-std::sqrt(d2));
    if(!finite(result.point)||!finite(result.normal)||!finite(result.penetration))return Status::Invalid;
    out=result;return Status::Hit;
}
} // namespace astra_physics
