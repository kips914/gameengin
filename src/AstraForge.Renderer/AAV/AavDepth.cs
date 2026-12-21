using System;
using OpenTK.Graphics.OpenGL;

namespace AstraForge.Renderer
{
    /// <summary>
    /// AAV Depth (ТЗ §4). Creates a shader-readable depth texture (replacing the Android-style
    /// depth renderbuffer) so the temporal stage can sample depth for reprojection.
    /// On desktop GL 3.3 core a DEPTH_COMPONENT24 texture is sampled with NEAREST filtering.
    /// </summary>
    public static class AavDepth
    {
        public static int Create(int w, int h)
        {
            int t = GL.GenTexture();
            GL.BindTexture(TextureTarget.Texture2D, t);
            GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.DepthComponent24,
                w, h, 0, PixelFormat.DepthComponent, PixelType.UnsignedInt, IntPtr.Zero);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Nearest);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Nearest);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
            return t;
        }

        public static void Attach(int fbo, int depthTex)
        {
            GL.BindFramebuffer(FramebufferTarget.Framebuffer, fbo);
            GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.DepthAttachment,
                TextureTarget.Texture2D, depthTex, 0);
        }

        public static void Delete(int tex)
        {
            if (tex != 0) GL.DeleteTexture(tex);
        }
    }
}
