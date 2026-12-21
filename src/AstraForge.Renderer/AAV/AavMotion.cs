using AstraForge.Engine.Math;

namespace AstraForge.Renderer
{
    /// <summary>
    /// AAV Motion (ТЗ §4). Holds the reprojection math used for temporal reconstruction.
    /// Without a dedicated velocity buffer, motion vectors are derived from camera reprojection
    /// (world position reconstructed from depth, projected through the previous view-projection).
    /// Per-object velocity buffers are a documented future extension; this class is the single
    /// home for that math so the temporal stage and camera-cut detection share it.
    /// </summary>
    public static class AavMotion
    {
        // column-major 4x4 * vec4 (m[0..3]=col0, m[4..7]=col1, ...)
        private static void Transform(float[] m, float x, float y, float z, float w, out float ox, out float oy, out float oz, out float ow)
        {
            ox = m[0] * x + m[4] * y + m[8] * z + m[12] * w;
            oy = m[1] * x + m[5] * y + m[9] * z + m[13] * w;
            oz = m[2] * x + m[6] * y + m[10] * z + m[14] * w;
            ow = m[3] * x + m[7] * y + m[11] * z + m[15] * w;
        }

        /// <summary>
        /// Reproject a point given in NDC (x,y in [-1,1]) and non-linear depth (in [0,1]) from the
        /// current frame to the previous frame, returning its UV in [0,1]. Used by the temporal
        /// shader and by camera-cut detection.
        /// </summary>
        public static void ReprojectUv(float ndcX, float ndcY, float depthNdc,
            float[] invVP, float[] prevVP, out float u, out float v)
        {
            Transform(invVP, ndcX, ndcY, depthNdc * 2.0f - 1.0f, 1.0f, out float wx, out float wy, out float wz, out float ww);
            float iw = 1.0f / System.Math.Max(ww, 1e-5f);
            float depth = wz * iw;
            Transform(prevVP, wx * iw, wy * iw, depth, 1.0f, out float cx, out float cy, out float cz, out float cw);
            float ic = 1.0f / System.Math.Max(cw, 1e-5f);
            u = cx * ic * 0.5f + 0.5f;
            v = cy * ic * 0.5f + 0.5f;
        }

        /// <summary>
        /// Returns true when the reprojected screen-center UV leaves [0,1] by more than <paramref name="thresh"/>,
        /// i.e. a large camera jump / scene cut where history must be discarded.
        /// </summary>
        public static bool CameraCutDetected(float[] invVP, float[] prevVP, float thresh)
        {
            ReprojectUv(0f, 0f, 0.5f, invVP, prevVP, out float u, out float v);
            return (u < -thresh || u > 1f + thresh || v < -thresh || v > 1f + thresh);
        }
    }
}
