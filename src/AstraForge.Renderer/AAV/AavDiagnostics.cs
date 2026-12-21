using System.Diagnostics;

namespace AstraForge.Renderer
{
    /// <summary>
    /// AAV Diagnostics (ТЗ §10). Measures per-pass CPU time and estimates GPU memory used by the
    /// AAV targets. (GPU timer queries would give true GPU time; CPU pass timing is used here so the
    /// diagnostics work on any GL 3.3 context without stalling the pipeline.)
    /// </summary>
    public class AavDiagnostics
    {
        private readonly Stopwatch _sw = new Stopwatch();

        /// <summary>Run <paramref name="action"/> and return elapsed milliseconds.</summary>
        public float TimePass(System.Action action)
        {
            _sw.Restart();
            action();
            _sw.Stop();
            return (float)_sw.Elapsed.TotalMilliseconds;
        }

        /// <summary>Estimate GPU memory (bytes) for the AAV-owned targets at w x h (RGBA8).</summary>
        public static long EstimateMemoryBytes(int w, int h)
        {
            if (w <= 0 || h <= 0) return 0;
            // recon + tmp + 2 history textures, 4 bytes/pixel
            return (long)w * h * 4L * 5L;
        }
    }
}
