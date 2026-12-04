#include "../../native/physics_queries.hpp"
#include <cstdio>

int main() {
    using namespace astra_physics;
    Collider collider;
    collider.shape=Shape::Capsule;
    collider.radius=0.5;
    collider.halfSegment=1.0; // local Y; total height = 2 * (1.0 + 0.5)
    Ray ray{{0,3,0},{0,-1,0},10};
    Hit hit;
    if (raycast(collider,ray,hit)==Status::Hit)
        std::printf("distance=%.2f hit=(%.2f, %.2f, %.2f)\n",hit.distance,hit.point.x,hit.point.y,hit.point.z);
}
