#include "engine/native/sphere_world_query.hpp"
#include <cstdio>
#include <fstream>
#include <vector>
int main(int argc,char** argv) {
    if(argc!=2)return 1;
    std::ifstream in(argv[1]);int samples;in>>samples;
    for(int s=0;s<samples;s++) {
        int n,m,ignore;in>>n>>m>>ignore;float r[7];for(float& x:r)in>>x;
        std::vector<astra_sphere_world::Body> bodies(n);
        for(auto& b:bodies) {float v[13];for(float& x:v)in>>x;b.position={v[0],v[1],v[2]};b.velocity={v[3],v[4],v[5]};b.force={v[6],v[7],v[8]};b.radius=v[9];b.inverseMass=v[10];b.restitution=v[11];b.friction=v[12];}
        std::vector<astra_physics::Collider> shapes(m);
        for(auto& c:shapes) {int type;float v[10];in>>type;for(float& x:v)in>>x;c.shape=(astra_physics::Shape)type;c.pose={{v[0],v[1],v[2]},{v[3],v[4],v[5],v[6]}};if(type==0)c.halfExtents={v[7],v[8],v[9]};else {c.radius=v[7];if(type==2)c.halfSegment=v[8];}}
        astra_physics::Ray ray{{r[0],r[1],r[2]},{r[3],r[4],r[5]},r[6]};astra_sphere_world::WorldRayHit hit{};
        auto status=astra_sphere_world::raycastWorld(bodies.data(),bodies.size(),shapes.data(),shapes.size(),ray,ignore,hit);
        if(status==astra_physics::Status::Invalid||!in)return 2;
        if(status==astra_physics::Status::Miss)std::puts("0");
        else {std::printf("1 %d %d %d ",(int)hit.kind,hit.index,hit.hit.triangle);for(float v:{(float)hit.hit.distance,(float)hit.hit.point.x,(float)hit.hit.point.y,(float)hit.hit.point.z,(float)hit.hit.normal.x,(float)hit.hit.normal.y,(float)hit.hit.normal.z})std::printf("%.9g ",v);std::puts("");}
    }
}
