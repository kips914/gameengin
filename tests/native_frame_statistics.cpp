#include "pc-benchmark/frame_statistics.hpp"
#include <cassert>
#include <limits>
int main() {
    FrameIntervalClock clock;double interval=-1;
    assert(!clock.sample(true,100,1000,interval) && interval==0);
    assert(clock.sample(true,116,1000,interval) && std::abs(interval-.016)<1e-12);
    assert(!clock.sample(false,117,1000,interval));
    assert(!clock.sample(true,120,1000,interval));
    assert(!clock.sample(true,120,1000,interval));
    assert(!clock.sample(true,119,1000,interval));
    assert(clock.sample(true,129,1000,interval) && std::abs(interval-.01)<1e-12);
    assert(!clock.sample(true,130,0,interval));
    assert(!clock.sample(true,130,2000,interval));
    assert(clock.sample(true,150,2000,interval) && std::abs(interval-.01)<1e-12);
    assert(!clock.sample(true,151,1000,interval));
    assert(!clock.sample(true,-1,1000,interval));
    assert(!measureFrameStatistics({}).available);
    assert(!measureFrameStatistics({0.01,0}).available);
    assert(!measureFrameStatistics({std::numeric_limits<double>::denorm_min()}).available);
    assert(!measureFrameStatistics({std::numeric_limits<double>::max()/2}).available);
    assert(!measureFrameStatistics({std::numeric_limits<double>::quiet_NaN()}).available);
    std::vector<double> frames(1000,0.01);frames[0]=0.5;frames[1]=0.3;
    FrameStatistics s=measureFrameStatistics(frames);
    assert(s.available && std::abs(s.frameMs-10.78)<1e-9);
    assert(std::abs(s.fps-1000.0/10.78)<1e-9);
    assert(std::abs(s.low1Fps-10.0/0.88)<1e-9);
    assert(std::abs(s.low01Fps-2.0)<1e-9);
}
