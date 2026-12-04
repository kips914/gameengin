#pragma once
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <GL/gl.h>
#include <cstdint>
#include <cstddef>
#include <cstdio>

// OpenGL 1.2 - 3.3 Core Constants
#define GL_ARRAY_BUFFER                   0x8892
#define GL_ELEMENT_ARRAY_BUFFER           0x8893
#define GL_STATIC_DRAW                    0x88E4
#define GL_DYNAMIC_DRAW                   0x88E8
#define GL_FRAGMENT_SHADER                0x8B30
#define GL_VERTEX_SHADER                  0x8B31
#define GL_COMPILE_STATUS                 0x8B81
#define GL_LINK_STATUS                    0x8B82
#define GL_INFO_LOG_LENGTH                0x8B84
#define GL_TEXTURE0                       0x84C0
#define GL_TEXTURE1                       0x84C1
#define GL_TEXTURE2                       0x84C2
#define GL_CLAMP_TO_EDGE                  0x812F
#define GL_BGR_EXT                        0x80E0
#define GL_BGRA                           0x80E1
#define GL_RGBA16F                        0x881A
#define GL_R11F_G11F_B10F                 0x8C3A
#define GL_HALF_FLOAT                     0x140B
#define GL_UNSIGNED_INT_10F_11F_11F_REV   0x8C3B
#define GL_FRAMEBUFFER                    0x8D40
#define GL_RENDERBUFFER                   0x8D41
#define GL_COLOR_ATTACHMENT0              0x8CE0
#define GL_DEPTH_ATTACHMENT               0x8D00
#define GL_DEPTH_COMPONENT24              0x81A6
#define GL_FRAMEBUFFER_COMPLETE           0x8CD5
#define GL_MULTISAMPLE                    0x809D
#define GL_SHADING_LANGUAGE_VERSION       0x8B8C
#define GL_GPU_MEMORY_INFO_TOTAL_AVAILABLE_MEMORY_NVX 0x9048
#define GL_VBO_FREE_MEMORY_ATI            0x87FB

// WGL ARB Constants
#define WGL_DRAW_TO_WINDOW_ARB            0x2001
#define WGL_SUPPORT_OPENGL_ARB            0x2010
#define WGL_DOUBLE_BUFFER_ARB             0x2011
#define WGL_PIXEL_TYPE_ARB                0x2013
#define WGL_TYPE_RGBA_ARB                 0x202B
#define WGL_COLOR_BITS_ARB                0x2014
#define WGL_DEPTH_BITS_ARB                0x2022
#define WGL_STENCIL_BITS_ARB              0x2023
#define WGL_CONTEXT_MAJOR_VERSION_ARB     0x2091
#define WGL_CONTEXT_MINOR_VERSION_ARB     0x2092
#define WGL_CONTEXT_PROFILE_MASK_ARB      0x9126
#define WGL_CONTEXT_CORE_PROFILE_BIT_ARB  0x00000001

typedef char GLchar;
typedef ptrdiff_t GLsizeiptr;
typedef ptrdiff_t GLintptr;

// Function pointer typedefs
typedef BOOL   (WINAPI *PFNWGLCHOOSEPIXELFORMATARBPROC)(HDC, const int*, const FLOAT*, UINT, int*, UINT*);
typedef HGLRC  (WINAPI *PFNWGLCREATECONTEXTATTRIBSARBPROC)(HDC, HGLRC, const int*);
typedef BOOL   (WINAPI *PFNWGLSWAPINTERVALEXTPROC)(int);

typedef GLuint (APIENTRY *PFNGLCREATESHADERPROC)(GLenum);
typedef void   (APIENTRY *PFNGLSHADERSOURCEPROC)(GLuint, GLsizei, const GLchar* const*, const GLint*);
typedef void   (APIENTRY *PFNGLCOMPILESHADERPROC)(GLuint);
typedef void   (APIENTRY *PFNGLGETSHADERIVPROC)(GLuint, GLenum, GLint*);
typedef void   (APIENTRY *PFNGLGETSHADERINFOLOGPROC)(GLuint, GLsizei, GLsizei*, GLchar*);
typedef void   (APIENTRY *PFNGLDELETESHADERPROC)(GLuint);
typedef GLuint (APIENTRY *PFNGLCREATEPROGRAMPROC)(void);
typedef void   (APIENTRY *PFNGLATTACHSHADERPROC)(GLuint, GLuint);
typedef void   (APIENTRY *PFNGLLINKPROGRAMPROC)(GLuint);
typedef void   (APIENTRY *PFNGLGETPROGRAMIVPROC)(GLuint, GLenum, GLint*);
typedef void   (APIENTRY *PFNGLGETPROGRAMINFOLOGPROC)(GLuint, GLsizei, GLsizei*, GLchar*);
typedef void   (APIENTRY *PFNGLUSEPROGRAMPROC)(GLuint);
typedef void   (APIENTRY *PFNGLDELETEPROGRAMPROC)(GLuint);
typedef GLint  (APIENTRY *PFNGLGETUNIFORMLOCATIONPROC)(GLuint, const GLchar*);
typedef void   (APIENTRY *PFNGLUNIFORM1IPROC)(GLint, GLint);
typedef void   (APIENTRY *PFNGLUNIFORM1FPROC)(GLint, GLfloat);
typedef void   (APIENTRY *PFNGLUNIFORM2FPROC)(GLint, GLfloat, GLfloat);
typedef void   (APIENTRY *PFNGLUNIFORM3FPROC)(GLint, GLfloat, GLfloat, GLfloat);
typedef void   (APIENTRY *PFNGLUNIFORM4FPROC)(GLint, GLfloat, GLfloat, GLfloat, GLfloat);
typedef void   (APIENTRY *PFNGLUNIFORM4FVPROC)(GLint, GLsizei, const GLfloat*);
typedef void   (APIENTRY *PFNGLUNIFORMMATRIX4FVPROC)(GLint, GLsizei, GLboolean, const GLfloat*);

typedef void   (APIENTRY *PFNGLGENVERTEXARRAYSPROC)(GLsizei, GLuint*);
typedef void   (APIENTRY *PFNGLBINDVERTEXARRAYPROC)(GLuint);
typedef void   (APIENTRY *PFNGLDELETEVERTEXARRAYSPROC)(GLsizei, const GLuint*);
typedef void   (APIENTRY *PFNGLGENBUFFERSPROC)(GLsizei, GLuint*);
typedef void   (APIENTRY *PFNGLBINDBUFFERPROC)(GLenum, GLuint);
typedef void   (APIENTRY *PFNGLBUFFERDATAPROC)(GLenum, GLsizeiptr, const void*, GLenum);
typedef void   (APIENTRY *PFNGLBUFFERSUBDATAPROC)(GLenum, GLintptr, GLsizeiptr, const void*);
typedef void   (APIENTRY *PFNGLDELETEBUFFERSPROC)(GLsizei, const GLuint*);
typedef void   (APIENTRY *PFNGLENABLEVERTEXATTRIBARRAYPROC)(GLuint);
typedef void   (APIENTRY *PFNGLVERTEXATTRIBPOINTERPROC)(GLuint, GLint, GLenum, GLboolean, GLsizei, const void*);

typedef void   (APIENTRY *PFNGLACTIVETEXTUREPROC)(GLenum);
typedef void   (APIENTRY *PFNGLGENERATEMIPMAPPROC)(GLenum);
typedef void   (APIENTRY *PFNGLGENFRAMEBUFFERSPROC)(GLsizei, GLuint*);
typedef void   (APIENTRY *PFNGLBINDFRAMEBUFFERPROC)(GLenum, GLuint);
typedef void   (APIENTRY *PFNGLFRAMEBUFFERTEXTURE2DPROC)(GLenum, GLenum, GLenum, GLuint, GLint);
typedef void   (APIENTRY *PFNGLGENRENDERBUFFERSPROC)(GLsizei, GLuint*);
typedef void   (APIENTRY *PFNGLBINDRENDERBUFFERPROC)(GLenum, GLuint);
typedef void   (APIENTRY *PFNGLRENDERBUFFERSTORAGEPROC)(GLenum, GLenum, GLsizei, GLsizei);
typedef void   (APIENTRY *PFNGLFRAMEBUFFERRENDERBUFFERPROC)(GLenum, GLenum, GLenum, GLuint);
typedef GLenum (APIENTRY *PFNGLCHECKFRAMEBUFFERSTATUSPROC)(GLenum);
typedef void   (APIENTRY *PFNGLDELETEFRAMEBUFFERSPROC)(GLsizei, const GLuint*);
typedef void   (APIENTRY *PFNGLDELETERENDERBUFFERSPROC)(GLsizei, const GLuint*);

namespace glfn {
    inline PFNWGLSWAPINTERVALEXTPROC         wglSwapIntervalEXT = nullptr;
    inline PFNGLCREATESHADERPROC             CreateShader = nullptr;
    inline PFNGLSHADERSOURCEPROC             ShaderSource = nullptr;
    inline PFNGLCOMPILESHADERPROC            CompileShader = nullptr;
    inline PFNGLGETSHADERIVPROC              GetShaderiv = nullptr;
    inline PFNGLGETSHADERINFOLOGPROC         GetShaderInfoLog = nullptr;
    inline PFNGLDELETESHADERPROC             DeleteShader = nullptr;
    inline PFNGLCREATEPROGRAMPROC            CreateProgram = nullptr;
    inline PFNGLATTACHSHADERPROC             AttachShader = nullptr;
    inline PFNGLLINKPROGRAMPROC              LinkProgram = nullptr;
    inline PFNGLGETPROGRAMIVPROC             GetProgramiv = nullptr;
    inline PFNGLGETPROGRAMINFOLOGPROC        GetProgramInfoLog = nullptr;
    inline PFNGLUSEPROGRAMPROC               UseProgram = nullptr;
    inline PFNGLDELETEPROGRAMPROC            DeleteProgram = nullptr;
    inline PFNGLGETUNIFORMLOCATIONPROC       GetUniformLocation = nullptr;
    inline PFNGLUNIFORM1IPROC                Uniform1i = nullptr;
    inline PFNGLUNIFORM1FPROC                Uniform1f = nullptr;
    inline PFNGLUNIFORM2FPROC                Uniform2f = nullptr;
    inline PFNGLUNIFORM3FPROC                Uniform3f = nullptr;
    inline PFNGLUNIFORM4FPROC                Uniform4f = nullptr;
    inline PFNGLUNIFORM4FVPROC               Uniform4fv = nullptr;
    inline PFNGLUNIFORMMATRIX4FVPROC         UniformMatrix4fv = nullptr;

    inline PFNGLGENVERTEXARRAYSPROC          GenVertexArrays = nullptr;
    inline PFNGLBINDVERTEXARRAYPROC          BindVertexArray = nullptr;
    inline PFNGLDELETEVERTEXARRAYSPROC       DeleteVertexArrays = nullptr;
    inline PFNGLGENBUFFERSPROC               GenBuffers = nullptr;
    inline PFNGLBINDBUFFERPROC               BindBuffer = nullptr;
    inline PFNGLBUFFERDATAPROC               BufferData = nullptr;
    inline PFNGLBUFFERSUBDATAPROC            BufferSubData = nullptr;
    inline PFNGLDELETEBUFFERSPROC            DeleteBuffers = nullptr;
    inline PFNGLENABLEVERTEXATTRIBARRAYPROC  EnableVertexAttribArray = nullptr;
    inline PFNGLVERTEXATTRIBPOINTERPROC      VertexAttribPointer = nullptr;

    inline PFNGLACTIVETEXTUREPROC            ActiveTexture = nullptr;
    inline PFNGLGENERATEMIPMAPPROC           GenerateMipmap = nullptr;
    inline PFNGLGENFRAMEBUFFERSPROC          GenFramebuffers = nullptr;
    inline PFNGLBINDFRAMEBUFFERPROC          BindFramebuffer = nullptr;
    inline PFNGLFRAMEBUFFERTEXTURE2DPROC     FramebufferTexture2D = nullptr;
    inline PFNGLGENRENDERBUFFERSPROC         GenRenderbuffers = nullptr;
    inline PFNGLBINDRENDERBUFFERPROC         BindRenderbuffer = nullptr;
    inline PFNGLRENDERBUFFERSTORAGEPROC      RenderbufferStorage = nullptr;
    inline PFNGLFRAMEBUFFERRENDERBUFFERPROC  FramebufferRenderbuffer = nullptr;
    inline PFNGLCHECKFRAMEBUFFERSTATUSPROC   CheckFramebufferStatus = nullptr;
    inline PFNGLDELETEFRAMEBUFFERSPROC       DeleteFramebuffers = nullptr;
    inline PFNGLDELETERENDERBUFFERSPROC      DeleteRenderbuffers = nullptr;

    inline void* getProc(HMODULE oglMod, const char* name) {
        void* p = (void*)wglGetProcAddress(name);
        if (!p || p == (void*)0x1 || p == (void*)0x2 || p == (void*)0x3 || p == (void*)-1) {
            if (oglMod) p = (void*)GetProcAddress(oglMod, name);
        }
        return p;
    }

    inline bool loadAll() {
        HMODULE ogl = GetModuleHandleA("opengl32.dll");
        if (!ogl) ogl = LoadLibraryA("opengl32.dll");
        #define LOAD_GL(sym) sym = (decltype(sym))getProc(ogl, "gl" #sym); if (!sym) return false;
        LOAD_GL(CreateShader);
        LOAD_GL(ShaderSource);
        LOAD_GL(CompileShader);
        LOAD_GL(GetShaderiv);
        LOAD_GL(GetShaderInfoLog);
        LOAD_GL(DeleteShader);
        LOAD_GL(CreateProgram);
        LOAD_GL(AttachShader);
        LOAD_GL(LinkProgram);
        LOAD_GL(GetProgramiv);
        LOAD_GL(GetProgramInfoLog);
        LOAD_GL(UseProgram);
        LOAD_GL(DeleteProgram);
        LOAD_GL(GetUniformLocation);
        LOAD_GL(Uniform1i);
        LOAD_GL(Uniform1f);
        LOAD_GL(Uniform2f);
        LOAD_GL(Uniform3f);
        LOAD_GL(Uniform4f);
        LOAD_GL(Uniform4fv);
        LOAD_GL(UniformMatrix4fv);

        LOAD_GL(GenVertexArrays);
        LOAD_GL(BindVertexArray);
        LOAD_GL(DeleteVertexArrays);
        LOAD_GL(GenBuffers);
        LOAD_GL(BindBuffer);
        LOAD_GL(BufferData);
        LOAD_GL(BufferSubData);
        LOAD_GL(DeleteBuffers);
        LOAD_GL(EnableVertexAttribArray);
        LOAD_GL(VertexAttribPointer);

        LOAD_GL(ActiveTexture);
        LOAD_GL(GenerateMipmap);
        LOAD_GL(GenFramebuffers);
        LOAD_GL(BindFramebuffer);
        LOAD_GL(FramebufferTexture2D);
        LOAD_GL(GenRenderbuffers);
        LOAD_GL(BindRenderbuffer);
        LOAD_GL(RenderbufferStorage);
        LOAD_GL(FramebufferRenderbuffer);
        LOAD_GL(CheckFramebufferStatus);
        LOAD_GL(DeleteFramebuffers);
        LOAD_GL(DeleteRenderbuffers);
        #undef LOAD_GL

        wglSwapIntervalEXT = (PFNWGLSWAPINTERVALEXTPROC)getProc(ogl, "wglSwapIntervalEXT");
        return true;
    }
}
