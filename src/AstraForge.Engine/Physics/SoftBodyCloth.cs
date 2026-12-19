using System;
using AstraForge.Engine.Math;

namespace AstraForge.Engine.Physics
{
    /// <summary>Lightweight Verlet cloth patch. Port of physicsWorld.js SoftBodyCloth.</summary>
    public class SoftBodyCloth
    {
        public int cols, rows;
        public float spacing;
        public bool enabled = false;
        public float[] pos;
        public float[] prev;
        public byte[] pinned;

        public SoftBodyCloth(int cols = 11, int rows = 8, float spacing = 0.19f)
        {
            this.cols = cols;
            this.rows = rows;
            this.spacing = spacing;
            int n = cols * rows;
            pos = new float[n * 3];
            prev = new float[n * 3];
            pinned = new byte[n];
            Reset(new Vec3(-1.8f, 1.45f, -0.9f));
        }

        public void Reset(Vec3 origin)
        {
            for (int r = 0; r < rows; r++)
            {
                for (int c = 0; c < cols; c++)
                {
                    int i = r * cols + c;
                    float x = origin.x + (c - (cols - 1) * 0.5f) * spacing;
                    float y = origin.y - r * spacing;
                    float z = origin.z;
                    pos[i * 3] = prev[i * 3] = x;
                    pos[i * 3 + 1] = prev[i * 3 + 1] = y;
                    pos[i * 3 + 2] = prev[i * 3 + 2] = z;
                    pinned[i] = (r == 0 && (c == 0 || c == cols - 1 || c == (cols >> 1))) ? (byte)1 : (byte)0;
                }
            }
        }

        public void Step(float dt, float timeSec)
        {
            if (!enabled) return;
            float dt2 = dt * dt;
            int n = cols * rows;
            float gust = MathF.Sin(timeSec * 3.1f) * 0.7f + 1.1f;

            for (int i = 0; i < n; i++)
            {
                if (pinned[i] == 1) continue;
                int b = i * 3;
                float vx = (pos[b] - prev[b]) * 0.985f;
                float vy = (pos[b + 1] - prev[b + 1]) * 0.985f;
                float vz = (pos[b + 2] - prev[b + 2]) * 0.985f;
                prev[b] = pos[b];
                prev[b + 1] = pos[b + 1];
                prev[b + 2] = pos[b + 2];
                pos[b] += vx + 1.8f * gust * dt2;
                pos[b + 1] += vy - 9.81f * dt2;
                pos[b + 2] += vz + 1.1f * gust * dt2;
            }

            for (int iter = 0; iter < 4; iter++)
            {
                for (int r = 0; r < rows; r++)
                {
                    for (int c = 0; c < cols; c++)
                    {
                        int i = r * cols + c;
                        if (c + 1 < cols) _constrain(i, i + 1, spacing);
                        if (r + 1 < rows) _constrain(i, i + cols, spacing);
                    }
                }
            }
        }

        private void _constrain(int iA, int iB, float rest)
        {
            int a = iA * 3, b = iB * 3;
            float dx = pos[b] - pos[a];
            float dy = pos[b + 1] - pos[a + 1];
            float dz = pos[b + 2] - pos[a + 2];
            float d = MathF.Sqrt(dx * dx + dy * dy + dz * dz);
            if (d < 1e-6f) return;
            float diff = (d - rest) / d;
            byte pA = pinned[iA], pB = pinned[iB];
            if (pA == 1 && pB == 1) return;
            if (pA == 1)
            {
                pos[b] -= dx * diff; pos[b + 1] -= dy * diff; pos[b + 2] -= dz * diff;
            }
            else if (pB == 1)
            {
                pos[a] += dx * diff; pos[a + 1] += dy * diff; pos[a + 2] += dz * diff;
            }
            else
            {
                float h = 0.5f * diff;
                pos[a] += dx * h; pos[a + 1] += dy * h; pos[a + 2] += dz * h;
                pos[b] -= dx * h; pos[b + 1] -= dy * h; pos[b + 2] -= dz * h;
            }
        }
    }
}
