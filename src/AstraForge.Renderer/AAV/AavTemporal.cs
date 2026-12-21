using AstraForge.Engine.Math;
using OpenTK.Graphics.OpenGL;

namespace AstraForge.Renderer
{
    /// <summary>
    /// AAV Temporal Reconstruction v0.2 (ТЗ §4). Reprojects the previous accumulated frame using depth
    /// + previous/current view-projection, neighbourhood-clamps it (ghosting reduction) and blends it
    /// with the current frame using an adaptive, disocclusion-aware weight.
    /// </summary>
    public class AavTemporal
    {
        public GLProgram prog;

        public AavTemporal()
        {
            prog = new GLProgram(AavShaders.FULLSCREEN_VERT, AavShaders.TEMPORAL_FRAG);
        }

        public void Run(int currentTex, int historyTex, int depthTex, int dstFbo, int w, int h,
            Mat4 invVP, Mat4 prevVP, float stability, int vao)
        {
            prog.Use();
            prog.SetTexture("u_Current", 0, currentTex);
            prog.SetTexture("u_History", 1, historyTex);
            prog.SetTexture("u_Depth", 2, depthTex);
            prog.SetMatrix4("u_InvVP", invVP.m);
            prog.SetMatrix4("u_PrevVP", prevVP.m);
            prog.SetFloat("u_Stability", stability);
            prog.SetVec2("u_Texel", 1.0f / w, 1.0f / h);
            GL.BindFramebuffer(FramebufferTarget.Framebuffer, dstFbo);
            GL.Viewport(0, 0, w, h);
            GL.BindVertexArray(vao);
            GL.DrawArrays(PrimitiveType.Triangles, 0, 3);
        }

        public void Dispose() { if (prog != null) { GL.DeleteProgram(prog.Handle); prog = null; } }
    }
}
