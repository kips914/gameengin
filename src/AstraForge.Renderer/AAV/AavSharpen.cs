using OpenTK.Graphics.OpenGL;

namespace AstraForge.Renderer
{
    /// <summary>
    /// AAV Sharpen (CAS) (ТЗ §3). A *separate, optional* Contrast Adaptive Sharpening stage that runs
    /// after the reconstruction pass. Kept independent from the spatial reconstruction so it can be
    /// toggled without changing the upscaler (and so it coexists with HyperOpt, which previously
    /// folded CAS into its single post pass).
    /// </summary>
    public class AavSharpen
    {
        public GLProgram prog;

        public AavSharpen()
        {
            prog = new GLProgram(AavShaders.FULLSCREEN_VERT, AavShaders.CAS_FRAG);
        }

        public void Run(int srcTex, int dstFbo, int w, int h, float sharpness, int vao)
        {
            prog.Use();
            prog.SetTexture("u_SceneTex", 0, srcTex);
            prog.SetVec2("u_Texel", 1.0f / w, 1.0f / h);
            prog.SetFloat("u_Sharpness", sharpness);
            GL.BindFramebuffer(FramebufferTarget.Framebuffer, dstFbo);
            GL.Viewport(0, 0, w, h);
            GL.BindVertexArray(vao);
            GL.DrawArrays(PrimitiveType.Triangles, 0, 3);
        }

        public void Dispose() { if (prog != null) { GL.DeleteProgram(prog.Handle); prog = null; } }
    }
}
