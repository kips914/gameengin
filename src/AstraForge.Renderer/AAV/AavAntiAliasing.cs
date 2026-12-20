using AstraForge.Engine.Math;

namespace AstraForge.Renderer
{
    /// <summary>
    /// AAV Anti-Aliasing (ТЗ §5). Provides subpixel jitter (Halton sequence) for temporal AA
    /// and a helper to bake the jitter into the projection matrix. The actual edge-aware spatial
    /// AA lives in the spatial reconstruction shader; temporal AA is the history accumulation.
    /// </summary>
    public static class AavAntiAliasing
    {
        /// <summary>Halton low-discrepancy sequence value for base b.</summary>
        public static float Halton(int index, int b)
        {
            float f = 1f, r = 0f;
            while (index > 0) { f /= b; r += f * (index % b); index /= b; }
            return r;
        }

        /// <summary>
        /// Compute the subpixel jitter offset (in NDC) for frame <paramref name="frame"/>.
        /// Returns values in roughly [-0.5, 0.5] * pixel, expressed in NDC (so *2/width).
        /// </summary>
        public static void JitterOffset(int frame, int width, int height, out float jx, out float jy)
        {
            float hx = Halton(frame + 1, 2) - 0.5f;
            float hy = Halton(frame + 1, 3) - 0.5f;
            jx = (width > 0) ? hx * 2.0f / width : 0f;
            jy = (height > 0) ? hy * 2.0f / height : 0f;
        }

        /// <summary>Return a copy of <paramref name="proj"/> with the subpixel jitter baked into clip space.</summary>
        public static Mat4 ApplyJitter(Mat4 proj, float jx, float jy)
        {
            var outp = new Mat4();
            outp.m = (float[])proj.m.Clone();
            outp.m[12] += jx;
            outp.m[13] += jy;
            return outp;
        }
    }
}
