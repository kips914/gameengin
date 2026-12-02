package com.astraforge.engine.physics;

import com.astraforge.engine.math.Vec3;

/**
 * Position-Based / Verlet Soft-Body Cloth Simulation for flags, capes, and deformable surfaces.
 * Uses iterative distance constraints, wind turbulence, and analytical sphere collision deflection.
 */
public final class ClothPatch {
    public final int cols;
    public final int rows;
    public final float spacing;
    public final float[] pos;
    public final float[] prevPos;
    public final boolean[] pinned;
    public final Vec3 wind = new Vec3(1.8f, 0.2f, 0.9f);
    public boolean enabled = false;

    public ClothPatch(int cols, int rows, float spacing, Vec3 topOrigin) {
        this.cols = cols;
        this.rows = rows;
        this.spacing = spacing;
        int count = cols * rows;
        this.pos = new float[count * 3];
        this.prevPos = new float[count * 3];
        this.pinned = new boolean[count];
        reset(topOrigin);
    }

    public void reset(Vec3 topOrigin) {
        for (int r = 0; r < rows; r++) {
            for (int c = 0; c < cols; c++) {
                int idx = r * cols + c;
                float px = topOrigin.x + (c - (cols - 1) * 0.5f) * spacing;
                float py = topOrigin.y - r * spacing;
                float pz = topOrigin.z;
                pos[idx * 3] = px;
                pos[idx * 3 + 1] = py;
                pos[idx * 3 + 2] = pz;
                prevPos[idx * 3] = px;
                prevPos[idx * 3 + 1] = py;
                prevPos[idx * 3 + 2] = pz;
                pinned[idx] = (r == 0 && (c == 0 || c == cols - 1 || c == cols / 2));
            }
        }
    }

    public void step(float dt, float timeSec, Vec3 colliderCenter, float colliderRadius) {
        if (!enabled) return;
        float dtSq = dt * dt;
        int count = cols * rows;
        float gust = (float) Math.sin(timeSec * 3.1f) * 0.6f + 1.0f;

        for (int i = 0; i < count; i++) {
            if (pinned[i]) continue;
            int b = i * 3;
            float vx = (pos[b] - prevPos[b]) * 0.985f;
            float vy = (pos[b + 1] - prevPos[b + 1]) * 0.985f;
            float vz = (pos[b + 2] - prevPos[b + 2]) * 0.985f;

            prevPos[b] = pos[b];
            prevPos[b + 1] = pos[b + 1];
            prevPos[b + 2] = pos[b + 2];

            pos[b] += vx + wind.x * gust * dtSq;
            pos[b + 1] += vy - 9.81f * dtSq + wind.y * dtSq;
            pos[b + 2] += vz + wind.z * gust * dtSq;
        }

        // Solve structural constraints (4 iterations — fast on mobile CPU)
        for (int iter = 0; iter < 4; iter++) {
            for (int r = 0; r < rows; r++) {
                for (int c = 0; c < cols; c++) {
                    int idx = r * cols + c;
                    if (c + 1 < cols) satisfyConstraint(idx, idx + 1, spacing);
                    if (r + 1 < rows) satisfyConstraint(idx, idx + cols, spacing);
                }
            }

            // Deflect against hero sphere collider
            if (colliderCenter != null && colliderRadius > 0f) {
                float minR = colliderRadius + 0.06f;
                for (int i = 0; i < count; i++) {
                    if (pinned[i]) continue;
                    int b = i * 3;
                    float dx = pos[b] - colliderCenter.x;
                    float dy = pos[b + 1] - colliderCenter.y;
                    float dz = pos[b + 2] - colliderCenter.z;
                    float distSq = dx * dx + dy * dy + dz * dz;
                    if (distSq < minR * minR && distSq > 1e-6f) {
                        float inv = minR / (float) Math.sqrt(distSq);
                        pos[b] = colliderCenter.x + dx * inv;
                        pos[b + 1] = colliderCenter.y + dy * inv;
                        pos[b + 2] = colliderCenter.z + dz * inv;
                    }
                }
            }
        }
    }

    private void satisfyConstraint(int iA, int iB, float rest) {
        int a = iA * 3;
        int b = iB * 3;
        float dx = pos[b] - pos[a];
        float dy = pos[b + 1] - pos[a + 1];
        float dz = pos[b + 2] - pos[a + 2];
        float dist = (float) Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist < 1e-6f) return;
        float diff = (dist - rest) / dist;
        boolean pA = pinned[iA];
        boolean pB = pinned[iB];
        if (pA && pB) return;
        if (pA) {
            pos[b] -= dx * diff;
            pos[b + 1] -= dy * diff;
            pos[b + 2] -= dz * diff;
        } else if (pB) {
            pos[a] += dx * diff;
            pos[a + 1] += dy * diff;
            pos[a + 2] += dz * diff;
        } else {
            float half = 0.5f * diff;
            pos[a] += dx * half;
            pos[a + 1] += dy * half;
            pos[a + 2] += dz * half;
            pos[b] -= dx * half;
            pos[b + 1] -= dy * half;
            pos[b + 2] -= dz * half;
        }
    }
}
