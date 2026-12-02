package com.astraforge.engine.math;

/**
 * Unit quaternion for gimbal-lock-free 3D rotations, touch arcball spin,
 * and rigid-body angular velocity integration.
 */
public final class Quat {
    public float x;
    public float y;
    public float z;
    public float w;

    public Quat() {
        this(0f, 0f, 0f, 1f);
    }

    public Quat(float x, float y, float z, float w) {
        this.x = x;
        this.y = y;
        this.z = z;
        this.w = w;
    }

    public Quat identity() {
        x = 0f;
        y = 0f;
        z = 0f;
        w = 1f;
        return this;
    }

    public Quat set(Quat other) {
        this.x = other.x;
        this.y = other.y;
        this.z = other.z;
        this.w = other.w;
        return this;
    }

    public Quat setFromAxisAngle(float ax, float ay, float az, float radians) {
        float len = (float) Math.sqrt(ax * ax + ay * ay + az * az);
        if (len < 1e-6f) {
            return identity();
        }
        float half = radians * 0.5f;
        float s = (float) Math.sin(half) / len;
        this.x = ax * s;
        this.y = ay * s;
        this.z = az * s;
        this.w = (float) Math.cos(half);
        return normalizeLocal();
    }

    public Quat setFromEuler(float pitchRad, float yawRad, float rollRad) {
        float cx = (float) Math.cos(pitchRad * 0.5f);
        float sx = (float) Math.sin(pitchRad * 0.5f);
        float cy = (float) Math.cos(yawRad * 0.5f);
        float sy = (float) Math.sin(yawRad * 0.5f);
        float cz = (float) Math.cos(rollRad * 0.5f);
        float sz = (float) Math.sin(rollRad * 0.5f);

        this.w = cx * cy * cz + sx * sy * sz;
        this.x = sx * cy * cz - cx * sy * sz;
        this.y = cx * sy * cz + sx * cy * sz;
        this.z = cx * cy * sz - sx * sy * cz;
        return normalizeLocal();
    }

    public Quat mulLeft(Quat q) {
        float nw = q.w * w - q.x * x - q.y * y - q.z * z;
        float nx = q.w * x + q.x * w + q.y * z - q.z * y;
        float ny = q.w * y - q.x * z + q.y * w + q.z * x;
        float nz = q.w * z + q.x * y - q.y * x + q.z * w;
        x = nx;
        y = ny;
        z = nz;
        w = nw;
        return normalizeLocal();
    }

    public Quat integrateAngularVelocity(Vec3 omega, float dt) {
        float ox = omega.x * dt * 0.5f;
        float oy = omega.y * dt * 0.5f;
        float oz = omega.z * dt * 0.5f;
        float dx = ox * w + oy * z - oz * y;
        float dy = oy * w + oz * x - ox * z;
        float dz = oz * w + ox * y - oy * x;
        float dw = -ox * x - oy * y - oz * z;
        x += dx;
        y += dy;
        z += dz;
        w += dw;
        return normalizeLocal();
    }

    public Quat normalizeLocal() {
        float len = (float) Math.sqrt(x * x + y * y + z * z + w * w);
        if (len > 1e-6f) {
            float inv = 1.0f / len;
            x *= inv;
            y *= inv;
            z *= inv;
            w *= inv;
        } else {
            identity();
        }
        return this;
    }

    public Vec3 rotate(Vec3 v, Vec3 out) {
        float ux = y * v.z - z * v.y;
        float uy = z * v.x - x * v.z;
        float uz = x * v.y - y * v.x;
        float uux = y * uz - z * uy;
        float uuy = z * ux - x * uz;
        float uuz = x * uy - y * ux;
        return out.set(
            v.x + 2.0f * (w * ux + uux),
            v.y + 2.0f * (w * uy + uuy),
            v.z + 2.0f * (w * uz + uuz)
        );
    }
}
