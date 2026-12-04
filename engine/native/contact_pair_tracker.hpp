#pragma once
#include "sphere_world.hpp"
#include <array>
#include <cstddef>
#include <cstdint>
#include <limits>

// Tracks observed pairs, not persistent manifolds or exact end-of-step contact.
// One complete observation set with a consecutive step number must be delivered
// for every fixed physics step. Stable array indices are the caller's responsibility.
// Not thread-safe.
namespace astra_contact_pairs {
constexpr std::size_t MaxPairs=astra_sphere_world::MaxContactEvents;
constexpr std::size_t MaxTransitions=2*MaxPairs;
enum class Phase {Begin=0, Stay=1, End=2};
enum class Status {Ok, Invalid, NotReady, Incomplete, OutputTooSmall, Gap};
struct Transition {Phase phase; int body,otherBody,collider;};

class Tracker {
    // Key space: body * 256 + otherBody or 128 + collider.
    using Bits=std::array<unsigned char,4096>;
    struct Pair {int body,otherBody,collider;};
    Bits previousBits{};
    std::array<Pair,MaxPairs> previous{};
    std::size_t previousCount=0;
    int bodies=0,statics=0;
    std::int64_t lastStep=0;
    bool seeded=false;
    static std::size_t key(const Pair& p) {
        return (std::size_t)p.body*256+(p.collider>=0?128+(std::size_t)p.collider:(std::size_t)p.otherBody);
    }
    static bool has(const Bits& bits,std::size_t k) {return (bits[k>>3]&(1u<<(k&7)))!=0;}
    static void set(Bits& bits,std::size_t k) {bits[k>>3]|=(unsigned char)(1u<<(k&7));}
    static bool parse(const astra_sphere_world::ContactEvents& obs,int bodyCount,int staticCount,
                      Bits& bits,std::array<Pair,MaxPairs>& pairs) {
        if(bodyCount<0||bodyCount>128||staticCount<0||staticCount>128 || obs.count>MaxPairs ||
           obs.count>obs.capacity || obs.total<obs.count || (obs.count&&!obs.data))return false;
        const std::size_t possible=(std::size_t)bodyCount*(bodyCount>0?bodyCount-1:0)/2+(std::size_t)bodyCount*staticCount;
        if(obs.total>possible)return false;
        for(std::size_t i=0;i<obs.count;i++) {
            const auto& e=obs.data[i];Pair p{e.body,e.otherBody,e.collider};
            if(p.body<0||p.body>=bodyCount ||
               (p.collider==-1 ? p.otherBody<=p.body||p.otherBody>=bodyCount :
                  p.collider<0||p.collider>=staticCount||p.otherBody!=-1))return false;
            std::size_t k=key(p);if(has(bits,k))return false;set(bits,k);pairs[i]=p;
        }
        return true;
    }
public:
    void reset() {previousBits={};previousCount=0;bodies=statics=0;lastStep=0;seeded=false;}
    bool isSeeded() const {return seeded;}
    // Seed without transitions: pre-existing contacts are not falsely called Begin.
    Status seed(const astra_sphere_world::ContactEvents& obs,int bodyCount,int staticCount,std::int64_t step) {
        if(seeded||step<0)return Status::Invalid;
        Bits bits{};std::array<Pair,MaxPairs> pairs{};
        if(!parse(obs,bodyCount,staticCount,bits,pairs))return Status::Invalid;
        if(obs.total!=obs.count)return Status::Incomplete;
        previousBits=bits;previous=pairs;previousCount=obs.count;bodies=bodyCount;statics=staticCount;lastStep=step;seeded=true;
        return Status::Ok;
    }
    // output/written must not overlap input data, metadata, or the tracker.
    // On incomplete observations or a step-number gap, history is cleared.
    // On other failures state and outputs are unchanged, so a small output may
    // be retried with the same observation and step before stepping again.
    Status update(const astra_sphere_world::ContactEvents& obs,int bodyCount,int staticCount,std::int64_t step,
                  Transition* output,std::size_t capacity,std::size_t& written) {
        if(!seeded)return Status::NotReady;
        if(bodyCount!=bodies||staticCount!=statics||step<0)return Status::Invalid;
        if(lastStep==std::numeric_limits<std::int64_t>::max() || step!=lastStep+1) {reset();return Status::Gap;}
        Bits bits{};std::array<Pair,MaxPairs> pairs{};
        if(!parse(obs,bodyCount,staticCount,bits,pairs))return Status::Invalid;
        if(obs.total!=obs.count) {reset();return Status::Incomplete;}
        std::array<Transition,MaxTransitions> staged{};std::size_t n=0;
        for(std::size_t i=0;i<obs.count;i++) {
            const Pair& p=pairs[i];staged[n++]={has(previousBits,key(p))?Phase::Stay:Phase::Begin,p.body,p.otherBody,p.collider};
        }
        for(std::size_t i=0;i<previousCount;i++) {
            const Pair& p=previous[i];if(!has(bits,key(p)))staged[n++]={Phase::End,p.body,p.otherBody,p.collider};
        }
        if(n>capacity)return Status::OutputTooSmall;
        if(n&&!output)return Status::Invalid;
        for(std::size_t i=0;i<n;i++)output[i]=staged[i];
        written=n;previousBits=bits;previous=pairs;previousCount=obs.count;lastStep=step;return Status::Ok;
    }
};
} // namespace astra_contact_pairs
