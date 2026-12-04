#pragma once
#include <cstdint>

// A fixed-size, non-blocking elapsed-time query ring. The backend's ready()
// must never wait; resultNs() is called only after ready() returns true.
template<class Backend, int Capacity = 4>
class AsyncGpuTimer {
    static_assert(Capacity > 0, "Capacity must be positive");
    Backend* backend_ = nullptr;
    unsigned ids_[Capacity]{};
    int head_ = 0, pending_ = 0, active_ = -1;
    double lastMs_ = -1;
public:
    AsyncGpuTimer() = default;
    AsyncGpuTimer(const AsyncGpuTimer&) = delete;
    AsyncGpuTimer& operator=(const AsyncGpuTimer&) = delete;
    bool init(Backend& backend) {
        shutdown();
        if (!backend.available()) return false;
        backend_ = &backend;
        for (int i=0;i<Capacity;i++) {
            ids_[i]=backend.create();
            if (!ids_[i]) { shutdown(); return false; }
        }
        return true;
    }
    double poll() {
        if (!backend_) return -1;
        while (pending_ > 0 && backend_->ready(ids_[head_])) {
            lastMs_=(double)backend_->resultNs(ids_[head_])/1000000.0;
            head_=(head_+1)%Capacity; --pending_;
        }
        return lastMs_;
    }
    bool begin() {
        if (!backend_ || active_ >= 0 || pending_ == Capacity) return false;
        const int slot=(head_+pending_)%Capacity;
        if (!backend_->begin(ids_[slot])) return false;
        active_=slot;return true;
    }
    void end() {
        if (!backend_ || active_ < 0) return;
        if (!backend_->end()) { shutdown(); return; }
        active_=-1; ++pending_;
    }
    void shutdown() {
        if (backend_) {
            if (active_ >= 0) backend_->end();
            for (int i=0;i<Capacity;i++) if (ids_[i]) backend_->destroy(ids_[i]);
        }
        for (int i=0;i<Capacity;i++) ids_[i]=0;
        backend_=nullptr; head_=pending_=0; active_=-1; lastMs_=-1;
    }
};
