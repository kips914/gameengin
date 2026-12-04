#include "pc-benchmark/profiler_report.hpp"
#include <iostream>
#include <limits>
#include <locale>
struct Comma : std::numpunct<char> {char do_decimal_point() const override {return ',';}};
int main() {
    std::locale::global(std::locale(std::locale::classic(),new Comma));
    ProfilerReport p;std::cout<<profilerReportJson(p)<<'\n';
    p.fps=60;p.frameMs=16.5;p.renderThreadCpuMs=1.25;p.frameWorkWallMs=2.5;p.gpuRenderMs=3.5;
    p.physicsWallMs=4.5;p.projectPhysicsWallMs=5.5;p.processWorkingSetBytes=1048576;
    p.drawCalls=7;p.triangles=14;p.renderWidth=800;p.renderHeight=600;
    std::cout<<profilerReportJson(p)<<'\n';
    p.fps=std::numeric_limits<double>::quiet_NaN();p.drawCalls=1.5;p.processWorkingSetBytes=1e99;
    std::cout<<profilerReportJson(p)<<'\n';
}
