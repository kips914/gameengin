#pragma once
#include <cmath>
#include <iomanip>
#include <locale>
#include <sstream>
#include <string>

// Platform-neutral snapshot, v1. Negative/nonfinite values are unavailable.
// Time fields are milliseconds, memory fields are bytes. Counter values must
// be exact nonnegative integers safe for JSON consumers using IEEE doubles.
struct ProfilerReport {
    double fps=-1,frameMs=-1,renderThreadCpuMs=-1,frameWorkWallMs=-1,gpuRenderMs=-1;
    double physicsWallMs=-1,projectPhysicsWallMs=-1,processWorkingSetBytes=-1;
    double drawCalls=-1,triangles=-1,renderWidth=-1,renderHeight=-1;
};
inline std::string profilerReportJson(const ProfilerReport& p) {
    std::ostringstream out;out.imbue(std::locale::classic());out<<std::setprecision(17);
    auto number=[&out](double value) {if(!std::isfinite(value)||value<0)out<<"null";else out<<value;};
    auto integer=[&out](double value) {
        if(!std::isfinite(value)||value<0||value>9007199254740991.0||std::floor(value)!=value)out<<"null";
        else out<<static_cast<unsigned long long>(value);
    };
    out<<"{\"format\":\"AstraForgeProfiler\",\"version\":1,\"platform\":\"windows\",\"metrics\":{";
    out<<"\"fps\":";number(p.fps);out<<",\"frameMs\":";number(p.frameMs);
    out<<",\"renderThreadCpuMs\":";number(p.renderThreadCpuMs);out<<",\"frameWorkWallMs\":";number(p.frameWorkWallMs);
    out<<",\"gpuRenderMs\":";number(p.gpuRenderMs);out<<",\"physicsWallMs\":";number(p.physicsWallMs);
    out<<",\"projectPhysicsWallMs\":";number(p.projectPhysicsWallMs);
    out<<",\"jsHeapBytes\":null,\"javaHeapBytes\":null,\"nativeHeapBytes\":null,\"processPssBytes\":null,\"processWorkingSetBytes\":";integer(p.processWorkingSetBytes);
    out<<",\"drawCalls\":";integer(p.drawCalls);out<<",\"triangles\":";integer(p.triangles);
    out<<",\"renderWidth\":";integer(p.renderWidth);out<<",\"renderHeight\":";integer(p.renderHeight);
    out<<"}}";return out.str();
}
