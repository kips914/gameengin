#pragma once
#include "gl_loader.hpp"
#include "async_gpu_timer.hpp"

// GL 3.3 timer queries. Optional: unavailable functions or a zero-bit counter
// disable profiling rather than preventing application startup.
class OpenGLGpuQueryBackend {
    static constexpr GLenum TIME_ELAPSED = 0x88BF, QUERY_COUNTER_BITS = 0x8864;
    static constexpr GLenum QUERY_RESULT = 0x8866, QUERY_RESULT_AVAILABLE = 0x8867, CURRENT_QUERY = 0x8865;
    using Gen = void (APIENTRY*)(GLsizei, GLuint*);
    using Delete = void (APIENTRY*)(GLsizei, const GLuint*);
    using Begin = void (APIENTRY*)(GLenum, GLuint);
    using End = void (APIENTRY*)(GLenum);
    using GetQuery = void (APIENTRY*)(GLenum, GLenum, GLint*);
    using GetUInt = void (APIENTRY*)(GLuint, GLenum, GLuint*);
    using GetUInt64 = void (APIENTRY*)(GLuint, GLenum, std::uint64_t*);
    Gen gen_ = nullptr; Delete del_ = nullptr; Begin begin_ = nullptr; End end_ = nullptr;
    GetQuery query_ = nullptr; GetUInt get_ = nullptr; GetUInt64 get64_ = nullptr;
    bool available_ = false;
    GLuint active_ = 0;
public:
    bool load(const char* version) {
        available_=false;active_=0;
        int major=0,minor=0;
        if (!version || std::sscanf(version,"%d.%d",&major,&minor)!=2 || major<3 || (major==3 && minor<3)) return false;
        HMODULE module=GetModuleHandleA("opengl32.dll");
        gen_=(Gen)glfn::getProc(module,"glGenQueries"); del_=(Delete)glfn::getProc(module,"glDeleteQueries");
        begin_=(Begin)glfn::getProc(module,"glBeginQuery"); end_=(End)glfn::getProc(module,"glEndQuery");
        query_=(GetQuery)glfn::getProc(module,"glGetQueryiv"); get_=(GetUInt)glfn::getProc(module,"glGetQueryObjectuiv");
        get64_=(GetUInt64)glfn::getProc(module,"glGetQueryObjectui64v");
        if (!gen_||!del_||!begin_||!end_||!query_||!get_||!get64_) return false;
        GLint bits=0; query_(TIME_ELAPSED,QUERY_COUNTER_BITS,&bits);
        // A short hardware counter may wrap to an arbitrary value on slow
        // frames; decline the measurement instead of publishing bad timings.
        available_=bits>=64; return available_;
    }
    bool available() const { return available_; }
    unsigned create() { GLuint id=0;gen_(1,&id);return id; }
    void destroy(unsigned id) { GLuint q=id;del_(1,&q); }
    bool begin(unsigned id) {
        GLint current=-1;query_(TIME_ELAPSED,CURRENT_QUERY,&current);
        if(current!=0)return false;
        begin_(TIME_ELAPSED,id);current=0;query_(TIME_ELAPSED,CURRENT_QUERY,&current);
        if(static_cast<GLuint>(current)!=id)return false;
        active_=id;return true;
    }
    bool end() {
        GLint current=-1;query_(TIME_ELAPSED,CURRENT_QUERY,&current);
        if(!active_ || static_cast<GLuint>(current)!=active_)return false;
        end_(TIME_ELAPSED);current=-1;query_(TIME_ELAPSED,CURRENT_QUERY,&current);
        if(current!=0)return false;
        active_=0;return true;
    }
    bool ready(unsigned id) { GLuint result=0;get_(id,QUERY_RESULT_AVAILABLE,&result);return result!=0; }
    std::uint64_t resultNs(unsigned id) { std::uint64_t value=0;get64_(id,QUERY_RESULT,&value);return value; }
};
