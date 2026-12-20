using System;
using AstraForge.Engine;
using AstraForge.Engine.AAV;
using AstraForge.Engine.Math;
using OpenTK.Graphics.OpenGL;

namespace AstraForge.Renderer
{
    /// <summary>
    /// AAV Core (ТЗ §2). Orchestrates the AAV post chain:
    ///   scene (low-res) -> [Spatial reconstruction] -> [Temporal accumulation] -> [CAS sharpen] -> Output.
    /// Owns the reconstruction/temporal/CAS/output programs, the ping-pong history, the output-res
    /// scratch targets and the neural backend interface. The headless engine only supplies settings
    /// via <see cref="AavController"/>; all GL work happens here.
    /// </summary>
    public class AavCore
    {
        private readonly AavSpatial _spatial;
        private readonly AavTemporal _temporal;
        private readonly AavSharpen _cas;
        private readonly GLProgram _output;
        private readonly int _vao;
        private readonly AavHistory _history = new AavHistory();
        private readonly INeuralBackend _neural;
        private readonly AavDiagnostics _diag = new AavDiagnostics();

        // output-resolution scratch targets
        private int _reconTex, _reconFbo, _tmpTex, _tmpFbo, _ow, _oh;

        // per-frame camera state for reprojection
        private Mat4 _prevVP = new Mat4().Identity();
        private Mat4 _curVP = new Mat4().Identity();
        private int _frame;
        private float _fps;

        public AavCore()
        {
            _spatial = new AavSpatial();
            _temporal = new AavTemporal();
            _cas = new AavSharpen();
            _output = new GLProgram(AavShaders.FULLSCREEN_VERT, AavShaders.OUTPUT_FRAG);
            _vao = GL.GenVertexArray();
            _neural = new FallbackNeuralBackend();
        }

        // ------------------------------------------------------------------
        // Sizing / context loss
        // ------------------------------------------------------------------
        public void OnResize(int w, int h)
        {
            bool changed = (_history.Width != w || _history.Height != h);
            EnsureOutputTargets(w, h);
            _history.EnsureSize(w, h);   // clears the history only when the size actually changed
            if (changed)
            {
                _prevVP = new Mat4().Identity();
                _curVP = new Mat4().Identity();
            }
        }

        private void EnsureOutputTargets(int w, int h)
        {
            w = System.Math.Max(1, w); h = System.Math.Max(1, h);
            if (_reconTex != 0 && _ow == w && _oh == h) return;
            _DisposeTargets();
            _ow = w; _oh = h;
            _reconTex = _MakeTarget(w, h, out _reconFbo);
            _tmpTex = _MakeTarget(w, h, out _tmpFbo);
        }

        private static int _MakeTarget(int w, int h, out int fbo)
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

        private void _DisposeTargets()
        {
            if (_reconTex != 0) { GL.DeleteTexture(_reconTex); GL.DeleteFramebuffer(_reconFbo); _reconTex = _reconFbo = 0; }
            if (_tmpTex != 0) { GL.DeleteTexture(_tmpTex); GL.DeleteFramebuffer(_tmpFbo); _tmpTex = _tmpFbo = 0; }
        }

        public void Dispose()
        {
            _spatial.Dispose();
            _temporal.Dispose();
            _cas.Dispose();
            if (_output != null) GL.DeleteProgram(_output.Handle);
            if (_vao != 0) GL.DeleteVertexArray(_vao);
            _history.Dispose();
            _DisposeTargets();
        }

        // ------------------------------------------------------------------
        // Per-frame setup (called by the renderer BEFORE the scene pass)
        // ------------------------------------------------------------------
        /// <summary>
        /// Tracks previous/current view-projection for reprojection, applies subpixel jitter for
        /// temporal AA, and detects camera cuts (so history is discarded). Mutates <c>camera.proj</c>
        /// / <c>camera.vp</c> / <c>camera.invVP</c> in place when jittering.
        /// </summary>
        public void BeginFrame(AstraForgeEngine engine, int w, int h, float fps)
        {
            _fps = fps;
            _prevVP = _curVP;

            var aav = engine.aav;
            bool temporal = aav.ActiveMode() == AavReconstructionMode.Temporal;
            bool jitter = temporal && aav.antiAliasing != AavAntiAliasingMode.Off;
            if (jitter)
            {
                AavAntiAliasing.JitterOffset(_frame, w, h, out float jx, out float jy);
                engine.camera.proj = AavAntiAliasing.ApplyJitter(engine.camera.proj, jx, jy);
                Mat4.Multiply(engine.camera.proj, engine.camera.view, engine.camera.vp);
                engine.camera.vp.Invert(engine.camera.invVP);
            }

            _curVP = new Mat4();
            _curVP.m = (float[])engine.camera.vp.m.Clone();
            _frame++;
        }

        // ------------------------------------------------------------------
        // Post chain (called by the renderer AFTER the scene pass)
        // ------------------------------------------------------------------
        public void Composite(AstraForgeEngine engine, int sceneColor, int depthTex, int tw, int th, int w, int h)
        {
            var aav = engine.aav;
            EnsureOutputTargets(w, h);

            // camera-cut detection -> discard history (avoids ghosting on teleports / map changes)
            if (AavMotion.CameraCutDetected(engine.camera.invVP.m, _prevVP.m, 0.30f))
            {
                _history.Clear();
                aav.stats.historyResets++;
            }

            GL.Disable(EnableCap.DepthTest);
            GL.Disable(EnableCap.Blend);
            GL.BindVertexArray(_vao);

            // Native comparison: straight tonemap, no reconstruction
            if (aav.compareMode == AavCompareMode.Native)
            {
                _DrawOutput(sceneColor, w, h);
                _FinalizeStats(aav, tw, th, w, h, "Native", 1);
                return;
            }

            var mode = aav.ActiveMode();
            AavReconstructionMode effMode = mode;
            if (mode == AavReconstructionMode.Neural && !_neural.IsAvailable)
                effMode = (aav.temporalStability > 0f) ? AavReconstructionMode.Temporal : AavReconstructionMode.Spatial;

            // 1) Spatial reconstruction (low-res -> output-res)
            float reconMs = _diag.TimePass(() =>
                _spatial.Run(sceneColor, _reconFbo, tw, th, w, h, aav.sharpness, 0.7f, 1.0f, 0.6f, _vao));
            int drawCalls = 1;
            int curTex = _reconTex;

            // 2) Temporal accumulation
            float tempMs = 0f;
            if (effMode == AavReconstructionMode.Temporal)
            {
                tempMs = _diag.TimePass(() =>
                    _temporal.Run(_reconTex, _history.Previous(), depthTex, _history.CurrentFbo(), w, h,
                        engine.camera.invVP, _prevVP, aav.temporalStability, _vao));
                curTex = _history.CurrentTex();
                _history.Swap();
                drawCalls++;
            }

            // 3) CAS sharpen (separate optional stage)
            if (aav.casAfterReconstruction && aav.sharpness > 0.001f)
            {
                _cas.Run(curTex, _tmpFbo, w, h, aav.sharpness, _vao);
                curTex = _tmpTex;
                drawCalls++;
            }

            // 4) Output to screen
            float outMs = _diag.TimePass(() => _DrawOutput(curTex, w, h));

            string modeStr = effMode == AavReconstructionMode.Temporal ? "Temporal"
                : (effMode == AavReconstructionMode.Neural ? "Neural (fallback)" : "Spatial");
            aav.stats.reconstructMs = reconMs;
            aav.stats.temporalMs = tempMs;
            aav.stats.totalMs = reconMs + tempMs + outMs;
            _FinalizeStats(aav, tw, th, w, h, modeStr, drawCalls + 1);
        }

        private void _DrawOutput(int srcTex, int w, int h)
        {
            _output.Use();
            _output.SetTexture("u_SceneTex", 0, srcTex);
            GL.BindFramebuffer(FramebufferTarget.Framebuffer, 0);
            GL.Viewport(0, 0, w, h);
            GL.BindVertexArray(_vao);
            GL.DrawArrays(PrimitiveType.Triangles, 0, 3);
        }

        private void _FinalizeStats(AavController aav, int tw, int th, int w, int h, string modeStr, int drawCalls)
        {
            var s = aav.stats;
            s.inputWidth = tw; s.inputHeight = th;
            s.outputWidth = w; s.outputHeight = h;
            s.scaleFactor = (w > 0 && tw > 0) ? (float)tw / w : 1f;
            s.activeMode = modeStr;
            s.fps = _fps;
            s.drawCalls = drawCalls;
            s.memoryBytes = AavDiagnostics.EstimateMemoryBytes(w, h);
        }
    }
}
