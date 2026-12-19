using System;

namespace AstraForge.Engine.Tools
{
    /// <summary>Lightweight frame profiler. Port of engine/web/tools/engineTools.js EngineProfiler.</summary>
    public class EngineProfiler
    {
        public float fps = 60f;
        public float physicsMs = 0;
        public float techMs = 0;
        public int drawCalls = 0;
        public int triangles = 0;
        public int fboW = 0, fboH = 0;
        public float smoothedFps = 60f;

        private float _ema = 60f;
        private float _accum = 0;
        private int _frames = 0;

        public void Record(float dt, float physicsMs, float techMs, int drawCalls, int triangles, int fboW, int fboH)
        {
            this.physicsMs = physicsMs;
            this.techMs = techMs;
            this.drawCalls = drawCalls;
            this.triangles = triangles;
            this.fboW = fboW;
            this.fboH = fboH;

            if (dt > 0) _ema = _ema * 0.9f + (1.0f / dt) * 0.1f;
            _accum += dt;
            _frames++;
            if (_accum > 0.5f)
            {
                fps = _frames / _accum;
                smoothedFps = fps;
                _accum = 0;
                _frames = 0;
            }
        }
    }
}
