package com.astraforge.engine.math;

import android.opengl.Matrix;

/**
 * 3D Ray for touch picking, physics raycasting, and CPU/GPU query tools.
 */
public final class Ray {
    public final Vec3 origin = new Vec3();
    public final Vec3 dir = new Vec3(0f, 0f, -1f);

    public Ray() {}

    public Ray(Vec3 origin, Vec3 dir) {
        this.origin.set(origin);
        this.dir.set(dir).normalizeLocal();
    }

    public static Ray fromScreenTouch(float touchX, float touchY, float screenW, float screenH, Mat4 invVP, Ray out) {
        float ndcX = (2.0f * touchX / Math.max(1.0f, screenW)) - 1.0f;
        float ndcY = 1.0f - (2.0f * touchY / Math.max(1.0f, screenH));

        float[] nearVec = new float[] { ndcX, ndcY, -1.0f, 1.0f };
        float[] farVec = new float[] { ndcX, ndcY, 1.0f, 1.0f };
        float[] nearWorld = new float[4];
        float[] farWorld = new float[4];

        Matrix.multiplyMV(nearWorld, 0, invVP.m, 0, nearVec, 0);
        Matrix.multiplyMV(farWorld, 0, invVP.m, 0, farVec, 0);

        if (Math.abs(nearWorld[3]) > 1e-6f) {
            nearWorld[0] /= nearWorld[3];
            nearWorld[1] /= nearWorld[3];
            nearWorld[2] /= nearWorld[3];
        }
        if (Math.abs(farWorld[3]) > 1e-6f) {
            farWorld[0] /= farWorld[3];
            farWorld[1] /= farWorld[3];
            farWorld[2] /= farWorld[3];
        }

        out.origin.set(nearWorld[0], nearWorld[1], nearWorld[2]);
        out.dir.set(
            farWorld[0] - nearWorld[0],
            farWorld[1] - nearWorld[1],
            farWorld[2] - nearWorld[2]
        ).normalizeLocal();
        return out;
    }

    /**
     * Analytical ray-sphere intersection; returns hit distance t >= 0 or -1f on miss.
     */
    public float intersectSphere(Vec3 center, float radius) {
        float ocx = origin.x - center.x;
        float ocy = origin.y - center.y;
        float ocz = origin.z - center.z;
        float b = ocx * dir.x + ocy * dir.y + ocz * dir.z;
        float c = ocx * ocx + ocy * ocy + ocz * ocz - radius * radius;
        float disc = b * b - c;
        if (disc < 0f) return -1f;
        float sqrtD = (float) Math.sqrt(disc);
        float t = -b - sqrtD;
        if (t > 0.001f) return t;
        t = -b + sqrtD;
        return t > 0.001f ? t : -1f;
    }

    /**
     * Analytical ray-AABB intersection; returns hit distance t >= 0 or -1f on miss.
     */
    public float intersectAABB(AABB box) {
        float tmin = -1e20f;
        float tmax = 1e20f;

        if (Math.abs(dir.x) > 1e-6f) {
            float tx1 = (box.min.x - origin.x) / dir.x;
            float tx2 = (box.max.x - origin.x) / dir.x;
            tmin = Math.max(tmin, Math.min(tx1, tx2));
            tmax = Math.min(tmax, Math.max(tx1, tx2));
        } else if (origin.x < box.min.x || origin.x > box.max.x) {
            return -1f;
        }

        if (Math.abs(dir.y) > 1e-6f) {
            float ty1 = (box.min.y - origin.y) / dir.y;
            float ty2 = (box.max.y - origin.y) / dir.y;
            tmin = Math.max(tmin, Math.min(ty1, ty2));
            tmax = Math.min(tmax, Math.max(ty1, ty2));
        } else if (origin.y < box.min.y || origin.y > box.max.y) {
            return -1f;
        }

        if (Math.abs(dir.z) > 1e-6f) {
            float tz1 = (box.min.z - origin.z) / dir.z;
            float tz2 = (box.max.z - origin.z) / dir.z;
            tmin = Math.max(tmin, Math.min(tz1, tz2));
            tmax = Math.min(tmax, Math.max(tz1, tz2));
        } else if (origin.z < box.min.z || origin.z > box.max.z) {
            return -1f;
        }

        if (tmax >= Math.max(0.0f, tmin)) {
            return tmin > 0f ? tmin : tmax;
        }
        return -1f;
    }
}
