#pragma once
#include <cmath>

// Portable project-only transform evaluator. Nodes must be parent-first.
struct AstraAnimationKey { double time; float position[3], rotation[3], scale[3]; };
struct AstraAnimationNode {
    int parent; float position[3], rotation[3], scale[3];
    double duration; bool loop; int keyCount; const AstraAnimationKey* keys;
};

inline void astraAnimateNode(const AstraAnimationNode& n, double time, const float* parent, float* world) {
    constexpr double rad = 3.14159265358979323846 / 180.0;
        float p[3], r[3], s[3];
        const AstraAnimationKey *a=nullptr, *b=nullptr; double alpha=0;
        if (n.keyCount) {
            double t=n.loop ? std::fmod(time,n.duration) : std::fmin(time,n.duration);
            int k=0; while(k<n.keyCount-2 && t>n.keys[k+1].time) ++k;
            a=&n.keys[k]; b=&n.keys[k+1];
            alpha=std::fmax(0.0,std::fmin(1.0,(t-a->time)/(b->time-a->time)));
        }
        for (int j=0;j<3;++j) {
            p[j]=n.position[j]+(a ? (float)(a->position[j]+(b->position[j]-a->position[j])*alpha) : 0);
            r[j]=n.rotation[j]+(a ? (float)(a->rotation[j]+(b->rotation[j]-a->rotation[j])*alpha) : 0);
            s[j]=n.scale[j]*(a ? (float)(a->scale[j]+(b->scale[j]-a->scale[j])*alpha) : 1);
        }
        double cx=std::cos(r[0]*rad),sx=std::sin(r[0]*rad),cy=std::cos(r[1]*rad),sy=std::sin(r[1]*rad),cz=std::cos(r[2]*rad),sz=std::sin(r[2]*rad);
        float local[16]={(float)(cy*cz*s[0]),(float)(cy*sz*s[0]),(float)(-sy*s[0]),0,
            (float)((sx*sy*cz-cx*sz)*s[1]),(float)((sx*sy*sz+cx*cz)*s[1]),(float)(sx*cy*s[1]),0,
            (float)((cx*sy*cz+sx*sz)*s[2]),(float)((cx*sy*sz-sx*cz)*s[2]),(float)(cx*cy*s[2]),0,p[0],p[1],p[2],1};
        if (!parent) { for(int j=0;j<16;++j) world[j]=local[j]; }
        else for(int c=0;c<4;++c) for(int row=0;row<4;++row) {
            float sum=0; for(int k=0;k<4;++k) sum+=parent[k*4+row]*local[c*4+k];
            world[c*4+row]=sum;
        }
}

inline void astraAnimate(const AstraAnimationNode* nodes, int count, double time, float (*world)[16]) {
    for (int i=0;i<count;++i)
        astraAnimateNode(nodes[i], time, nodes[i].parent < 0 ? nullptr : world[nodes[i].parent], world[i]);
}
