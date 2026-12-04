#pragma once
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <vector>

// Frame intervals in seconds, never simulation-clamped. Empty/invalid input is
// unavailable. Low FPS is inverse average of the slowest 1% / 0.1% of frames.
struct FrameStatistics {
    bool available=false;
    double fps=0, frameMs=0, low1Fps=0, low01Fps=0;
};
inline FrameStatistics measureFrameStatistics(std::vector<double> intervals) {
    FrameStatistics r;
    if(intervals.empty())return r;
    double sum=0;
    for(double dt:intervals) {
        if(!std::isfinite(dt) || dt<=0)return r;
        sum+=dt;
    }
    if(!std::isfinite(sum) || sum<=0)return r;
    const std::size_t count=intervals.size();
    r.fps=count/sum;r.frameMs=sum*1000.0/count;
    std::sort(intervals.begin(),intervals.end(),std::greater<double>());
    const std::size_t n1=std::max<std::size_t>(1,count/100), n01=std::max<std::size_t>(1,count/1000);
    double sum1=0,sum01=0;
    for(std::size_t i=0;i<n1;i++)sum1+=intervals[i];
    for(std::size_t i=0;i<n01;i++)sum01+=intervals[i];
    r.low1Fps=n1/sum1;r.low01Fps=n01/sum01;
    if(!std::isfinite(r.fps)||!std::isfinite(r.frameMs)||!std::isfinite(r.low1Fps)||!std::isfinite(r.low01Fps)
       || r.fps<=0 || r.frameMs<=0 || r.low1Fps<=0 || r.low01Fps<=0)return FrameStatistics{};
    r.available=true;return r;
}

// QPC-like monotonic counter sampling. Missing, non-monotonic or changed
// counters reset the baseline; no fabricated interval is emitted.
class FrameIntervalClock {
    bool baseline_=false;
    std::int64_t previous_=0,frequency_=0;
public:
    bool sample(bool ok,std::int64_t ticks,std::int64_t frequency,double& interval) {
        interval=0;
        if(!ok||ticks<0||frequency<=0){baseline_=false;return false;}
        if(!baseline_||frequency_!=frequency){baseline_=true;previous_=ticks;frequency_=frequency;return false;}
        if(ticks<=previous_){previous_=ticks;return false;}
        const double value=(double)(ticks-previous_)/(double)frequency;
        previous_=ticks;
        if(!std::isfinite(value)||value<=0)return false;
        interval=value;return true;
    }
};
