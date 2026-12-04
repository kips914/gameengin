#pragma once
#include <cmath>
#include <cstdint>
#include <cstddef>
#include <limits>

// Portable, allocation-free ray queries. No simulation or collision response.
// Geometry is in collider-local coordinates; poses have rotation/translation
// only (no implicit scale). Triangle meshes are borrowed, indexed, two-sided.
namespace astra_physics {
struct Vec3 { double x=0, y=0, z=0; };
struct Quat { double x=0, y=0, z=0, w=1; };
struct Pose { Vec3 position{}; Quat rotation{}; };
struct Ray { Vec3 origin{}, direction{}; double maxDistance=0; };
enum class Shape { Box=0, Sphere=1, Capsule=2, Mesh=3 };
enum class Status { Invalid=-1, Miss=0, Hit=1 };
struct MeshView {
    const Vec3* vertices=nullptr; std::size_t vertexCount=0;
    const std::uint32_t* indices=nullptr; std::size_t indexCount=0;
};
struct Collider {
    Shape shape=Shape::Sphere;
    Pose pose{};
    Vec3 halfExtents{}; // Box; positive half-sizes on local XYZ.
    double radius=0;   // Sphere or capsule.
    double halfSegment=0; // Capsule: half the length of its center line along Y.
    MeshView mesh{};
};
struct Hit { double distance=0; Vec3 point{}, normal{}; int triangle=-1; };

inline Vec3 add(Vec3 a,Vec3 b){return {a.x+b.x,a.y+b.y,a.z+b.z};}
inline Vec3 sub(Vec3 a,Vec3 b){return {a.x-b.x,a.y-b.y,a.z-b.z};}
inline Vec3 mul(Vec3 a,double n){return {a.x*n,a.y*n,a.z*n};}
inline double dot(Vec3 a,Vec3 b){return a.x*b.x+a.y*b.y+a.z*b.z;}
inline Vec3 cross(Vec3 a,Vec3 b){return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}
inline bool finite(double x){return std::isfinite(x) && std::abs(x)<=1e9;}
inline bool finite(Vec3 v){return finite(v.x)&&finite(v.y)&&finite(v.z);}
inline Vec3 rotate(Quat q,Vec3 v) {
    Vec3 u{q.x,q.y,q.z}, t=mul(cross(u,v),2);
    return add(v,add(mul(t,q.w),cross(u,t)));
}
inline bool poseValid(const Pose& pose, Quat& q) {
    if(!finite(pose.position)||!finite(pose.rotation.x)||!finite(pose.rotation.y)||!finite(pose.rotation.z)||!finite(pose.rotation.w))return false;
    double n=std::sqrt(pose.rotation.x*pose.rotation.x+pose.rotation.y*pose.rotation.y+pose.rotation.z*pose.rotation.z+pose.rotation.w*pose.rotation.w);
    if(n<1e-12||!std::isfinite(n))return false;
    q={pose.rotation.x/n,pose.rotation.y/n,pose.rotation.z/n,pose.rotation.w/n};return true;
}
inline bool rayValid(const Ray& ray, Vec3& direction) {
    if(!finite(ray.origin)||!finite(ray.direction)||!finite(ray.maxDistance)||ray.maxDistance<0)return false;
    const double n=std::sqrt(dot(ray.direction,ray.direction));if(n<1e-12||!std::isfinite(n))return false;
    direction=mul(ray.direction,1/n);return true;
}
inline bool meshValid(const MeshView& m) {
    if(!m.vertices || !m.indices || m.vertexCount==0 || m.vertexCount>100000 || m.indexCount==0 || m.indexCount>150000 || m.indexCount%3)return false;
    for(std::size_t i=0;i<m.vertexCount;i++)if(!finite(m.vertices[i]))return false;
    for(std::size_t i=0;i<m.indexCount;i++)if(m.indices[i]>=m.vertexCount)return false;
    return true;
}
inline bool colliderValid(const Collider& c, Quat& q) {
    if(!poseValid(c.pose,q))return false;
    switch(c.shape) {
    case Shape::Box:return finite(c.halfExtents)&&c.halfExtents.x>=1e-6&&c.halfExtents.y>=1e-6&&c.halfExtents.z>=1e-6;
    case Shape::Sphere:return finite(c.radius)&&c.radius>=1e-6;
    case Shape::Capsule:return finite(c.radius)&&c.radius>=1e-6&&finite(c.halfSegment)&&c.halfSegment>=0;
    case Shape::Mesh:return meshValid(c.mesh);
    default:return false;
    }
}

struct LocalHit { double t=std::numeric_limits<double>::infinity(); Vec3 normal{}; int triangle=-1; };
inline void sphereRoots(Vec3 o,Vec3 d,Vec3 center,double radius,double& a,double& b) {
    Vec3 v=sub(o,center);double projection=dot(v,d);
    Vec3 closest=sub(v,mul(d,projection));double disc=radius*radius-dot(closest,closest);
    if(disc<0) {a=b=std::numeric_limits<double>::infinity();return;}
    const double root=std::sqrt(disc);a=-projection-root;b=-projection+root;
}
inline void candidate(LocalHit& out,double t,double maxDistance,Vec3 normal,int triangle=-1) {
    if(t>=0 && t<=maxDistance && t<out.t && finite(t) && finite(normal)) {out.t=t;out.normal=normal;out.triangle=triangle;}
}
inline void sphereRay(Vec3 o,Vec3 d,Vec3 center,double radius,double maxDistance,LocalHit& out) {
    double a,b;sphereRoots(o,d,center,radius,a,b);
    double roots[2]={a,b};
    for(double t:roots) if(t>=0 && t<=maxDistance && t<out.t) candidate(out,t,maxDistance,mul(sub(add(o,mul(d,t)),center),1/radius));
}
inline void boxRay(Vec3 o,Vec3 d,Vec3 h,double maxDistance,LocalHit& out) {
    const double orig[3]={o.x,o.y,o.z},dir[3]={d.x,d.y,d.z},size[3]={h.x,h.y,h.z};
    double nearT=-std::numeric_limits<double>::infinity(),farT=std::numeric_limits<double>::infinity();Vec3 nearNormal{},farNormal{};
    for(int axis=0;axis<3;axis++) {
        if(std::abs(dir[axis])<1e-15) { if(orig[axis]<-size[axis]||orig[axis]>size[axis])return; continue; }
        double t1=(-size[axis]-orig[axis])/dir[axis],t2=(size[axis]-orig[axis])/dir[axis];
        Vec3 low{},high{};if(axis==0){low.x=-1;high.x=1;}else if(axis==1){low.y=-1;high.y=1;}else{low.z=-1;high.z=1;}
        if(t1>t2){double t=t1;t1=t2;t2=t;Vec3 n=low;low=high;high=n;}
        if(t1>nearT){nearT=t1;nearNormal=low;}if(t2<farT){farT=t2;farNormal=high;}
        if(nearT>farT)return;
    }
    if(nearT>=0)candidate(out,nearT,maxDistance,nearNormal);else candidate(out,farT,maxDistance,farNormal);
}
inline void capsuleRay(Vec3 o,Vec3 d,double r,double h,double maxDistance,LocalHit& out) {
    if(h==0){sphereRay(o,d,{},r,maxDistance,out);return;}
    const double a=d.x*d.x+d.z*d.z, b=o.x*d.x+o.z*d.z;
    if(a>1e-30) {
        const double center=-b/a, px=o.x+center*d.x, pz=o.z+center*d.z, disc=r*r-px*px-pz*pz;
        if(disc>=0){double root=std::sqrt(disc/a);double ts[2]={center-root,center+root};
            for(double t:ts){double y=o.y+t*d.y;if(t>=0&&t<=maxDistance&&y>=-h&&y<=h)candidate(out,t,maxDistance,{(o.x+t*d.x)/r,0,(o.z+t*d.z)/r});}}
    }
    for(int sign=-1;sign<=1;sign+=2){
        const Vec3 center{0,sign*h,0};double x,y;sphereRoots(o,d,center,r,x,y);double ts[2]={x,y};
        for(double t:ts) {if(t<0||t>maxDistance)continue;Vec3 point=add(o,mul(d,t));
            if(sign*point.y>=h)candidate(out,t,maxDistance,mul(sub(point,center),1/r));}
    }
}
inline void meshRay(Vec3 o,Vec3 d,const MeshView& mesh,double maxDistance,LocalHit& out) {
    for(std::size_t i=0;i<mesh.indexCount;i+=3) {
        Vec3 a=mesh.vertices[mesh.indices[i]], b=mesh.vertices[mesh.indices[i+1]], c=mesh.vertices[mesh.indices[i+2]];
        Vec3 e1=sub(b,a),e2=sub(c,a),normal=cross(e1,e2);double area=std::sqrt(dot(normal,normal));if(area<1e-18)continue;
        Vec3 p=cross(d,e2);double det=dot(e1,p);if(std::abs(det)<=area*1e-12)continue;
        double inv=1/det;Vec3 from=sub(o,a);double u=dot(from,p)*inv;if(u<0||u>1)continue;
        Vec3 q=cross(from,e1);double v=dot(d,q)*inv;if(v<0||u+v>1)continue;
        double t=dot(e2,q)*inv;candidate(out,t,maxDistance,mul(normal,1/area),(int)(i/3));
    }
}
namespace ray_detail {
// Internal fast path: collider and ray have already been validated, rotation
// and direction normalized. Borrowed geometry must remain immutable.
inline Status validatedRaycast(const Collider& collider,const Ray& ray,Quat rotation,Vec3 worldDirection,Hit& out) {
    const Quat inverse{-rotation.x,-rotation.y,-rotation.z,rotation.w};
    Vec3 origin=rotate(inverse,sub(ray.origin,collider.pose.position)), direction=rotate(inverse,worldDirection);
    LocalHit local{};
    switch(collider.shape) {
    case Shape::Box:boxRay(origin,direction,collider.halfExtents,ray.maxDistance,local);break;
    case Shape::Sphere:sphereRay(origin,direction,{},collider.radius,ray.maxDistance,local);break;
    case Shape::Capsule:capsuleRay(origin,direction,collider.radius,collider.halfSegment,ray.maxDistance,local);break;
    case Shape::Mesh:meshRay(origin,direction,collider.mesh,ray.maxDistance,local);break;
    default:return Status::Invalid;
    }
    if(!std::isfinite(local.t))return Status::Miss;
    Hit result;result.distance=local.t;result.point=add(ray.origin,mul(worldDirection,local.t));result.normal=rotate(rotation,local.normal);result.triangle=local.triangle;
    if(!finite(result.point)||!finite(result.normal))return Status::Invalid;
    const double length=std::sqrt(dot(result.normal,result.normal));
    if(!std::isfinite(length)||length<1e-12)return Status::Invalid;
    result.normal=mul(result.normal,1/length);
    out=result;return Status::Hit;
}
} // namespace ray_detail
inline Status raycast(const Collider& collider,const Ray& ray,Hit& out) {
    Quat rotation{};Vec3 worldDirection{};
    if(!colliderValid(collider,rotation)||!rayValid(ray,worldDirection))return Status::Invalid;
    return ray_detail::validatedRaycast(collider,ray,rotation,worldDirection,out);
}

// Nearest hit in a borrowed collider array. On invalid input outputs are not
// modified, even when an earlier collider was hit. Ties keep the first entry.
inline Status raycastClosest(const Collider* colliders,std::size_t count,const Ray& ray,Hit& out,std::size_t& colliderIndex) {
    Vec3 direction{};
    if(!rayValid(ray,direction)||count>4096||(count && !colliders))return Status::Invalid;
    Hit best{};std::size_t bestIndex=0;bool found=false;
    for(std::size_t i=0;i<count;i++) {
        Hit candidateHit{};Status result=raycast(colliders[i],ray,candidateHit);
        if(result==Status::Invalid)return Status::Invalid;
        if(result==Status::Hit && (!found || candidateHit.distance<best.distance)) {
            best=candidateHit;bestIndex=i;found=true;
        }
    }
    if(!found)return Status::Miss;
    out=best;colliderIndex=bestIndex;return Status::Hit;
}
} // namespace astra_physics
