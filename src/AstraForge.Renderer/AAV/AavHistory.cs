using System;
using OpenTK.Graphics.OpenGL;

namespace AstraForge.Renderer
{
    /// <summary>
    /// AAV History (ТЗ §4). Ping-pong RGBA8 textures that hold the accumulated reconstruction from
    /// previous frames. The temporal stage reads <see cref="Previous"/> and writes <see cref="Current"/>,
    /// then <see cref="Swap"/> promotes the written texture to the previous one for the next frame.
    /// </summary>
    public class AavHistory
    {
        private int _texA, _texB, _fboA, _fboB;
        private int _w, _h;
        private bool _flip;

        public int Width => _w;
        public int Height => _h;

        public void EnsureSize(int w, int h)
        {
            w = System.Math.Max(1, w); h = System.Math.Max(1, h);
            if (_texA != 0 && _w == w && _h == h) return;
            Dispose();
            _w = w; _h = h;
            _texA = _MakeTex(w, h, out _fboA);
            _texB = _MakeTex(w, h, out _fboB);
            _flip = false;
            Clear();
        }

        private static int _MakeTex(int w, int h, out int fbo)
        {
            int t = GL.GenTexture();
            GL.BindTexture(TextureTarget.Texture2D, t);
            GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba8, w, h, 0,
                PixelFormat.Rgba, PixelType.UnsignedByte, IntPtr.Zero);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
            fbo = GL.GenFramebuffer();
            GL.BindFramebuffer(FramebufferTarget.Framebuffer, fbo);
            GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0,
                TextureTarget.Texture2D, t, 0);
            return t;
        }

        /// <summary>Texture to read (last accumulated frame).</summary>
        public int Previous() => _flip ? _texA : _texB;
        /// <summary>Texture to write this frame (and read for subsequent stages).</summary>
        public int CurrentTex() => _flip ? _texB : _texA;
        /// <summary>FBO matching <see cref="CurrentTex"/>.</summary>
        public int CurrentFbo() => _flip ? _fboB : _fboA;

        /// <summary>Promote the just-written current texture to "previous" for the next frame.</summary>
        public void Swap() => _flip = !_flip;

        /// <summary>Clear both history buffers to black (used on resize / camera cut / context loss).</summary>
        public void Clear()
        {
            if (_fboA == 0 && _fboB == 0) return;
            foreach (var fbo in new[] { _fboA, _fboB })
            {
                if (fbo == 0) continue;
                GL.BindFramebuffer(FramebufferTarget.Framebuffer, fbo);
                GL.Viewport(0, 0, _w, _h);
                GL.ClearColor(0f, 0f, 0f, 1f);
                GL.Clear(ClearBufferMask.ColorBufferBit);
            }
        }

        public void Dispose()
        {
            if (_texA != 0) { GL.DeleteTexture(_texA); GL.DeleteFramebuffer(_fboA); _texA = _fboA = 0; }
            if (_texB != 0) { GL.DeleteTexture(_texB); GL.DeleteFramebuffer(_fboB); _texB = _fboB = 0; }
        }
    }
}
