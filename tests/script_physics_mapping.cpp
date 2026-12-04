#include "engine/native/script_physics_query.hpp"
#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <limits>
#include <numeric>
#include <random>

// Exercise independently shuffled parent-first indices, including unmapped
// statics and the maximum 128+128 world. Primitive queries remain read-only.
int main() {
    std::mt19937 rng(0x91436);
    int scenes=300;
    if(const char* value=std::getenv("ASTRA_SCRIPT_MAPPING_CASES")) {
        char* end=nullptr;long requested=std::strtol(value,&end,10);
        if(!*value || *end || requested<2 || requested>100000)return 2;
        scenes=static_cast<int>(requested);
    }
    for(int scene=0;scene<scenes;scene++) {
        int n=scene==0?0:scene==1?128:int(rng()%129);
        int m=scene==0?0:scene==1?128:int(rng()%129);
        float bodies[128*13]{},shapes[128*10]{},materials[128*2]{};
        int types[128]{},bodyNodes[128]{},staticNodes[128]{},permutation[256];
        std::iota(permutation,permutation+256,0);std::shuffle(permutation,permutation+256,rng);
        for(int i=0;i<n;i++) {
            float* b=bodies+i*13;b[0]=i*10.f;b[9]=.5f;b[10]=1;b[11]=.2f;b[12]=.5f;
            bodyNodes[i]=permutation[i];
        }
        for(int i=0;i<m;i++) {
            float* p=shapes+i*10;p[0]=i*10.f;p[1]=-5;p[2]=50;p[6]=1;
            types[i]=i%3;
            if(types[i]==0){p[7]=1;p[8]=1;p[9]=1;}
            else if(types[i]==1)p[7]=1;
            else {p[7]=.5f;p[8]=.5f;} // all three tops are at y=-4
            materials[i*2]=.2f;materials[i*2+1]=.5f;
            staticNodes[i]=(i%7==0)?-1:permutation[n+i];
        }
        AstraProjectSpherePhysics project;
        assert(project.initialize(bodies,bodyNodes,n,types,shapes,m,materials,staticNodes));
        astra_script_physics::Snapshot snapshot;
        assert(snapshot.initialize(bodies,n,types,shapes,m,bodyNodes,staticNodes,256));
        auto a=astra_script_physics::project(project),b=snapshot.raycaster();
        for(int i=0;i<n;i++) {
            astra_script::BodyView x{},y{};
            assert(a.body(a.data,i,x)&&b.body(b.data,i,y));
            assert(x.nodeIndex==bodyNodes[i] && y.nodeIndex==x.nodeIndex && x.position[0]==i*10. && y.position[0]==x.position[0] && y.radius==.5);
        }
        auto compare=[&](const double ray[7],int ignore,int kind,int index,double distance) {
            astra_script::RayHit x{},y{};int sx=a.query(a.data,ray,ignore,x),sy=b.query(b.data,ray,ignore,y);
            assert(sx==sy);
            if(kind<0)assert(sx==0);
            else {
                assert(sx==1 && x.kind==kind && y.kind==kind && x.index==index && y.index==index);
                int expected=kind==0?bodyNodes[index]:staticNodes[index];
                assert(x.nodeIndex==expected && y.nodeIndex==expected);
                assert(std::abs(x.distance-distance)<1e-9 && std::abs(y.distance-distance)<1e-9);
                for(int axis=0;axis<3;axis++)assert(std::abs(x.point[axis]-y.point[axis])<1e-9 && std::abs(x.normal[axis]-y.normal[axis])<1e-9);
            }
            for(int mask=1;mask<=3;mask++) {
                astra_script::RayHit fx{},fy{};fx.index=fy.index=77;
                int fs=a.filtered(a.data,ray,ignore,mask,fx),gs=b.filtered(b.data,ray,ignore,mask,fy);
                const bool included=kind>=0 && (mask & (1<<kind));
                assert(fs==gs && fs==(included?1:0));
                if(included)assert(fx.kind==kind && fy.kind==kind && fx.index==index && fy.index==index && fx.nodeIndex==x.nodeIndex && fy.nodeIndex==y.nodeIndex && std::abs(fx.distance-distance)<1e-9 && std::abs(fy.distance-distance)<1e-9);
                else assert(fx.index==77 && fy.index==77);
            }
            astra_script::RayHit fx{},fy{};fx.index=fy.index=77;
            assert(a.filtered(a.data,ray,ignore,0,fx)==-1 && b.filtered(b.data,ray,ignore,4,fy)==-1 && fx.index==77 && fy.index==77);
        };
        if(n) {
            int i=int(rng()%n);double ray[]={i*10.,10,0,0,-1,0,30};
            compare(ray,-1,0,i,9.5);compare(ray,i,-1,-1,0);
        }
        if(m) {
            int i=int(rng()%m);double ray[]={i*10.,10,50,0,-1,0,30};
            compare(ray,-1,1,i,14);
            // Explicitly test an unmapped static as well as shuffled mappings.
            double unmapped[]={0,10,50,0,-1,0,30};compare(unmapped,-1,1,0,14);
        }
        double miss[]={-10,10,-10,0,-1,0,30};compare(miss,-1,-1,-1,0);
        if(n && m) {
            int saved=staticNodes[0];staticNodes[0]=bodyNodes[0];
            astra_script_physics::Snapshot bad;
            assert(!bad.initialize(bodies,n,types,shapes,m,bodyNodes,staticNodes,256));staticNodes[0]=saved;
        }
    }
    // Invalid reinitialization is atomic, including accumulated fractional time;
    // apply checks all indices before touching even the first matrix.
    float bodies[26]={1,3,0,0,0,0,0,0,0,.5f,1,0,.5f, 2,4,0,0,0,0,0,0,0,.5f,1,0,.5f};
    float shapes[20]={0,-5,0,0,0,0,1,1,1,1, 5,-5,0,0,0,0,1,1,1,1};
    float materials[4]={.2f,.5f,.3f,.4f};int nodes[2]={1,3},types[2]={0,0},staticNodes[2]={0,2};
    AstraProjectSpherePhysics world,control;
    assert(world.initialize(bodies,nodes,2,types,shapes,2,materials,staticNodes));
    assert(control.initialize(bodies,nodes,2,types,shapes,2,materials,staticNodes));
    const double half=static_cast<float>(1.0f/120.0f)*.5;
    assert(world.advance(half) && control.advance(half));
    float matrices[4][16],before[4][16];for(auto& matrix:matrices)for(float& value:matrix)value=123;
    std::memcpy(before,matrices,sizeof(matrices));
    assert(!world.apply(matrices,3) && std::memcmp(matrices,before,sizeof(matrices))==0);
    assert(!world.apply(nullptr,4) && world.apply(matrices));
    assert(matrices[1][12]==1 && matrices[1][13]==3 && matrices[3][12]==2 && matrices[3][13]==4);
    auto rejected=[&](const float* b,const int* ns,int n,const int* ts,const float* ss,int m,const float* mat,const int* sn) {
        assert(!world.initialize(b,ns,n,ts,ss,m,mat,sn));
        astra_sphere_world::Body out{};assert(world.bodyCount()==2 && world.bodyAt(0,out) && out.position.x==1 && out.position.y==3);
    };
    rejected(nullptr,nodes,2,types,shapes,2,materials,staticNodes);
    rejected(bodies,nullptr,2,types,shapes,2,materials,staticNodes);
    rejected(bodies,nodes,-1,types,shapes,2,materials,staticNodes);
    rejected(bodies,nodes,129,types,shapes,2,materials,staticNodes);
    rejected(bodies,nodes,2,types,shapes,-1,materials,staticNodes);
    rejected(bodies,nodes,2,types,shapes,129,materials,staticNodes);
    rejected(bodies,nodes,2,nullptr,shapes,2,materials,staticNodes);
    rejected(bodies,nodes,2,types,nullptr,2,materials,staticNodes);
    int duplicate[2]={1,1},outside[2]={1,256},negative[2]={1,-1};
    rejected(bodies,duplicate,2,types,shapes,2,materials,staticNodes);
    rejected(bodies,outside,2,types,shapes,2,materials,staticNodes);
    rejected(bodies,negative,2,types,shapes,2,materials,staticNodes);
    int badType[2]={0,3},overlap[2]={0,1},duplicateStatic[2]={0,0},badStatic[2]={0,256};
    rejected(bodies,nodes,2,badType,shapes,2,materials,staticNodes);
    rejected(bodies,nodes,2,types,shapes,2,materials,overlap);
    rejected(bodies,nodes,2,types,shapes,2,materials,duplicateStatic);
    rejected(bodies,nodes,2,types,shapes,2,materials,badStatic);
    float invalidBodies[26];std::memcpy(invalidBodies,bodies,sizeof(bodies));invalidBodies[9]=std::numeric_limits<float>::quiet_NaN();
    rejected(invalidBodies,nodes,2,types,shapes,2,materials,staticNodes);
    float invalidShapes[20];std::memcpy(invalidShapes,shapes,sizeof(shapes));invalidShapes[6]=0;
    rejected(bodies,nodes,2,types,invalidShapes,2,materials,staticNodes);
    float invalidMaterials[4]={.2f,.5f,1.5f,.4f};rejected(bodies,nodes,2,types,shapes,2,invalidMaterials,staticNodes);
    assert(world.advance(half) && control.advance(half));
    astra_sphere_world::Body x{},y{};assert(world.bodyAt(0,x) && control.bodyAt(0,y));
    assert(x.position.y==y.position.y && x.velocity.y==y.velocity.y && x.position.y<3);
    assert(world.initialize(nullptr,nullptr,0,nullptr,nullptr,0) && world.bodyCount()==0 && world.apply(nullptr,0));
    std::printf("%d deterministic shuffled physics mappings, analytic rays, maximum world and atomic input validation OK\n",scenes);
}
