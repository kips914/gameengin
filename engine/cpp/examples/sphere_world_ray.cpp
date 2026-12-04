#include "../../native/sphere_world_query.hpp"
#include <cstdio>
// Read-only query of programmatic arrays; exported scene scripts do not use this.
int main() {
    using namespace astra_sphere_world;
    Body sphere;sphere.position={0,1,0};
    Collider floor;floor.shape=astra_physics::Shape::Box;floor.pose.position={0,-.5,0};floor.halfExtents={5,.5,5};
    astra_physics::Ray ray{{0,4,0},{0,-1,0},10};WorldRayHit hit{};
    const auto status=raycastWorld(&sphere,1,&floor,1,ray,-1,hit);
    if(status!=astra_physics::Status::Hit)return 1;
    WorldRayQuery queries[2]={{ray,-1},{ray,0}};WorldRayHit hits[2]{};astra_physics::Status results[2]{};
    if(raycastWorldBatch(&sphere,1,&floor,1,queries,2,hits,results)!=RayBatchStatus::Ok ||
       results[0]!=astra_physics::Status::Hit || hits[0].kind!=RayHitKind::Body ||
       results[1]!=astra_physics::Status::Hit || hits[1].kind!=RayHitKind::Static)return 1;
    std::printf("kind=%s index=%d distance=%.2f normal=(%.1f,%.1f,%.1f)\n",
        hit.kind==RayHitKind::Body?"body":"static",hit.index,hit.hit.distance,hit.hit.normal.x,hit.hit.normal.y,hit.hit.normal.z);
}
