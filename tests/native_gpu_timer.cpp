#include "pc-benchmark/async_gpu_timer.hpp"
#include <cassert>
#include <cstdint>
#include <set>
#include <map>

struct FakeGpu {
    bool supported=true, failCreate=false, failBegin=false, failEnd=false;
    unsigned next=0, active=0; int beginCalls=0, endCalls=0, resultCalls=0;
    std::set<unsigned> destroyed;
    std::map<unsigned,bool> done;
    std::map<unsigned,std::uint64_t> results;
    bool available() const { return supported; }
    unsigned create() { if (failCreate && next==1) return 0; return ++next; }
    void destroy(unsigned id) { destroyed.insert(id); }
    bool begin(unsigned id) { if(failBegin)return false;assert(!active);active=id;++beginCalls;done[id]=false;return true; }
    bool end() { if(failEnd){active=0;return false;}assert(active);active=0;++endCalls;return true; }
    bool ready(unsigned id) { return done[id]; }
    std::uint64_t resultNs(unsigned id) { assert(done[id]);++resultCalls;return results[id]; }
};
int main() {
    FakeGpu gpu; AsyncGpuTimer<FakeGpu, 2> timer;
    gpu.supported=false; assert(!timer.init(gpu)); assert(timer.poll()<0); assert(!timer.begin());
    gpu.supported=true;gpu.failCreate=true;gpu.next=0;assert(!timer.init(gpu));assert(gpu.destroyed.count(1));gpu.destroyed.clear();gpu.failCreate=false;gpu.next=0;
    assert(timer.init(gpu));assert(timer.poll()<0);
    gpu.failBegin=true;assert(!timer.begin());gpu.failBegin=false;
    assert(timer.begin());unsigned first=gpu.active;assert(!timer.begin());timer.end();
    assert(timer.begin());unsigned second=gpu.active;timer.end();assert(!timer.begin());
    gpu.done[second]=true;gpu.results[second]=5000000;assert(timer.poll()<0);assert(gpu.resultCalls==0); // ordered, no blocking
    gpu.done[first]=true;gpu.results[first]=2500000;assert(timer.poll()==5.0);assert(gpu.resultCalls==2);
    assert(timer.begin());assert(gpu.active==first);timer.end();gpu.done[first]=true;gpu.results[first]=1234567;
    assert(timer.poll()>1.234 && timer.poll()<1.235);
    assert(timer.begin());timer.shutdown();assert(!gpu.active);assert(gpu.destroyed.count(first));assert(gpu.destroyed.count(second));assert(timer.poll()<0);assert(!timer.begin());
    gpu.destroyed.clear();assert(timer.init(gpu));assert(timer.begin());gpu.failEnd=true;timer.end();assert(timer.poll()<0&&!timer.begin());assert(gpu.destroyed.size()==2);
}
