#include "engine/native/sphere_world.hpp"
#include <cstdio>
#include <fstream>
#include <vector>
int main(int argc,char** argv) {
 if(argc!=2)return 1;
 std::ifstream in(argv[1]);int scenarios;if(!(in>>scenarios))return 2;
 for(int sample=0;sample<scenarios;sample++) {
  int n,m,capacity,iterations;float dt,config[4];in>>n>>m>>capacity>>iterations>>dt;for(float& x:config)in>>x;
  std::vector<astra_sphere_world::Body> bodies(n);
  for(auto& b:bodies) {float v[13];for(float& x:v)in>>x;b.position={v[0],v[1],v[2]};b.velocity={v[3],v[4],v[5]};b.force={v[6],v[7],v[8]};b.radius=v[9];b.inverseMass=v[10];b.restitution=v[11];b.friction=v[12];}
  std::vector<int> types(m);for(int& t:types)in>>t;
  std::vector<astra_physics::Collider> shapes(m);
  for(int i=0;i<m;i++){float v[10];for(float& x:v)in>>x;auto& c=shapes[i];c.shape=(astra_physics::Shape)types[i];c.pose={{v[0],v[1],v[2]},{v[3],v[4],v[5],v[6]}};if(types[i]==0)c.halfExtents={v[7],v[8],v[9]};else{c.radius=v[7];if(types[i]==2)c.halfSegment=v[8];}}
  std::vector<astra_sphere_world::SurfaceMaterial> surfaces(m);for(auto& s:surfaces){float a,b;in>>a>>b;s={a,b};}
  std::vector<astra_sphere_world::ContactEvent> storage(capacity);astra_sphere_world::ContactEvents events{storage.data(),storage.size(),0,0};
  astra_sphere_world::Config cfg{{config[0],config[1],config[2]},iterations,config[3]};astra_sphere_world::Stats stats;
  if(!in||astra_sphere_world::step(bodies.data(),bodies.size(),shapes.data(),shapes.size(),cfg,dt,&stats,surfaces.data(),&events)!=astra_sphere_world::StepStatus::Ok)return 3;
  std::printf("%zu %zu %zu ",stats.contacts,events.count,events.total);
  for(const auto& b:bodies)for(float x:{(float)b.position.x,(float)b.position.y,(float)b.position.z,(float)b.velocity.x,(float)b.velocity.y,(float)b.velocity.z,(float)b.force.x,(float)b.force.y,(float)b.force.z,(float)b.radius,(float)b.inverseMass,(float)b.restitution,(float)b.friction})std::printf("%.9g ",x);
  for(std::size_t i=0;i<events.count;i++) {const auto& e=events.data[i];const auto& c=e.contact;std::printf("%d %d %d %d ",e.collider>=0?1:0,e.body,e.collider>=0?e.collider:e.otherBody,c.triangle);for(float x:{(float)c.point.x,(float)c.point.y,(float)c.point.z,(float)c.normal.x,(float)c.normal.y,(float)c.normal.z,(float)c.penetration})std::printf("%.9g ",x);}
  std::puts("");
 }
}
