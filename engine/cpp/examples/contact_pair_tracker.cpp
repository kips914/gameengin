#include "../../native/contact_pair_tracker.hpp"
#include <cstdio>

// Standalone example: observation transitions, NOT script or engine events.
int main() {
    using namespace astra_sphere_world;
    using namespace astra_contact_pairs;
    Body body;body.position={0,3,0};
    Collider floor;floor.shape=astra_physics::Shape::Box;floor.pose.position={0,-.5,0};floor.halfExtents={5,.5,5};
    Config config;config.gravity={0,0,0};
    ContactEvent records[MaxContactEvents];ContactEvents observations{records,MaxContactEvents,0,0};
    Tracker tracker;
    ContactEvents empty{nullptr,0,0,0};
    if(tracker.seed(empty,1,1,0)!=astra_contact_pairs::Status::Ok)return 1; // known empty initial snapshot
    Transition changes[MaxTransitions];std::size_t count=0;
    for(int frame=0;frame<3;frame++) {
        // Deterministically demonstrate Begin, Stay and End.
        body.position.y=frame<2?.49:3;body.velocity={};
        if(step(&body,1,&floor,1,config,1.0/120.0,nullptr,nullptr,&observations)!=StepStatus::Ok)return 2;
        if(!tracker.isSeeded()) {
            auto seeded=tracker.seed(observations,1,1,frame+1);
            if(seeded!=astra_contact_pairs::Status::Ok && seeded!=astra_contact_pairs::Status::Incomplete)return 3;
            continue; // initial state after a gap is unknown, so emit nothing
        }
        astra_contact_pairs::Status status=tracker.update(observations,1,1,frame+1,changes,MaxTransitions,count);
        if(status==astra_contact_pairs::Status::Incomplete) {std::puts("truncated: discard history and seed from a complete step");continue;}
        if(status!=astra_contact_pairs::Status::Ok)return 3;
        for(std::size_t i=0;i<count;i++) {
            const char* name=changes[i].phase==Phase::Begin?"Begin":changes[i].phase==Phase::Stay?"Stay":"End";
            std::printf("%s body=%d static=%d\n",name,changes[i].body,changes[i].collider);
        }
    }
}
