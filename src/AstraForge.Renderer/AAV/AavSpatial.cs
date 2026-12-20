using AstraForge.Engine.Math;
using OpenTK.Graphics.OpenGL;

namespace AstraForge.Renderer
{
    /// <summary>
    /// AAV Spatial Reconstruction v0.1 (ТЗ §3). Edge-aware upscaling + adaptive sharpening +
    /// contrast correction with oversharpen protection. Runs a single fullscreen pass that reads
    /// the low-res scene color and writes the (upscaled) reconstructed frame.
    /// </summary>
    public class AavSpatial
    {
        public GLProgram prog;

        public AavSpatial()
        {
            prog = new GLProgram(AavShaders.FULLSCREEN_VERT, AavShaders.SPATIAL_FRAG);
        }

        public void Run(int srcTex, int dstFbo, int tw, int th, int w, int h,
            float sharpness, float edgeAware, float contrast, float deblur, int vao)
        {
            prog.Use();
            prog.SetTexture("u_SceneTex", 0, srcTex);
            prog.SetVec2("u_InputTexel", 1.0f / tw, 1.0f / th);
            prog.SetFloat("u_Sharpness", sharpness);
            prog.SetFloat("u_EdgeAware", edgeAware);
            prog.SetFloat("u_Contrast", contrast);
            prog.SetFloat("u_Deblur", deblur);
            GL.BindFramebuffer(FramebufferTarget.Framebuffer, dstFbo);
            GL.Viewport(0, 0, w, h);
            GL.BindVertexArray(vao);
            GL.DrawArrays(PrimitiveType.Triangles, 0, 3);
        }

        public void Dispose() { if (prog != null) { GL.DeleteProgram(prog.Handle); prog = null; } }
    }
}
