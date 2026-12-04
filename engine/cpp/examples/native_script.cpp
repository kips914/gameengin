#include "../../native/script_runtime.hpp"
#include <cstdio>
#include <cstring>

int main() {
    const char source[]="function update(dt, self) { self.x += 2 * dt; }";
    astra_script::Script script;
    if(script.load(source,std::strlen(source))!=astra_script::Status::Ok) return 1;
    astra_script::Transform transform;
    for(int i=0;i<60;i++) if(script.tick(1.0/60.0,transform)!=astra_script::Status::Ok) return 1;
    std::printf("x = %.3f\n",transform.x);
}
