#pragma once
// Windows system WIC decoder for bounded project PNG/JPEG textures.
#include <wincodec.h>

template<class T> struct AstraComPtr {
    T* p=nullptr;
    ~AstraComPtr(){if(p)p->Release();}
    T** out(){return &p;}
    T* operator->()const{return p;}
};

static GLuint astraLoadProjectTexture(const AstraProjectMesh& mesh) {
    if(!mesh.image || mesh.imageSize<=0 || mesh.width<=0 || mesh.height<=0 ||
       mesh.width>8192 || mesh.height>8192 || (uint64_t)mesh.width*mesh.height>16777216)return 0;
    GLint maxSize=0;glGetIntegerv(GL_MAX_TEXTURE_SIZE,&maxSize);
    if(mesh.width>maxSize||mesh.height>maxSize)return 0;
    HRESULT init=CoInitializeEx(nullptr,COINIT_MULTITHREADED);
    if(FAILED(init) && init!=RPC_E_CHANGED_MODE)return 0;
    GLuint result=0;
    {
        AstraComPtr<IWICImagingFactory> factory;AstraComPtr<IWICStream> stream;
        AstraComPtr<IWICBitmapDecoder> decoder;AstraComPtr<IWICBitmapFrameDecode> frame;
        AstraComPtr<IWICFormatConverter> converter;
        HRESULT hr=CoCreateInstance(CLSID_WICImagingFactory,nullptr,CLSCTX_INPROC_SERVER,IID_IWICImagingFactory,(void**)factory.out());
        if(SUCCEEDED(hr))hr=factory->CreateStream(stream.out());
        if(SUCCEEDED(hr))hr=stream->InitializeFromMemory(const_cast<BYTE*>(mesh.image),(DWORD)mesh.imageSize);
        if(SUCCEEDED(hr))hr=factory->CreateDecoderFromStream(stream.p,nullptr,WICDecodeMetadataCacheOnLoad,decoder.out());
        if(SUCCEEDED(hr))hr=decoder->GetFrame(0,frame.out());
        UINT width=0,height=0;if(SUCCEEDED(hr))hr=frame->GetSize(&width,&height);
        if(SUCCEEDED(hr) && (width!=(UINT)mesh.width || height!=(UINT)mesh.height))hr=E_FAIL;
        if(SUCCEEDED(hr))hr=factory->CreateFormatConverter(converter.out());
        if(SUCCEEDED(hr))hr=converter->Initialize(frame.p,GUID_WICPixelFormat32bppRGBA,WICBitmapDitherTypeNone,nullptr,0,WICBitmapPaletteTypeCustom);
        if(SUCCEEDED(hr)) {
            std::vector<BYTE> pixels((size_t)width*height*4);
            hr=converter->CopyPixels(nullptr,width*4,(UINT)pixels.size(),pixels.data());
            if(SUCCEEDED(hr)) {
                for(int i=0;i<16 && glGetError()!=GL_NO_ERROR;i++){}
                glfn::ActiveTexture(GL_TEXTURE0);glGenTextures(1,&result);glBindTexture(GL_TEXTURE_2D,result);
                glPixelStorei(GL_UNPACK_ALIGNMENT,4);
                glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,(GLsizei)width,(GLsizei)height,0,GL_RGBA,GL_UNSIGNED_BYTE,pixels.data());
                glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_S,mesh.wrapS);glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_T,mesh.wrapT);
                glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,mesh.minFilter);glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MAG_FILTER,mesh.magFilter);
                if(mesh.minFilter>=9984)glfn::GenerateMipmap(GL_TEXTURE_2D);
                if(glGetError()!=GL_NO_ERROR){glDeleteTextures(1,&result);result=0;}
            }
        }
    }
    if(SUCCEEDED(init))CoUninitialize();
    return result;
}
