package com.astraforge.engine.math;

/**
 * High-performance 3D vector for mobile physics and rendering.
 * Supports both immutable factory operations and zero-allocation in-place mutations.
 */
public final class Vec3 {
    public float x;
    public float y;
    public float z;

    public Vec3() {
        this(0f, 0f, 0f);
    }

    public Vec3(float x, float y, float z) {
        this.x = x;
        this.y = y;
        this.z = z;
    }

    public Vec3(Vec3 other) {
        this.x = other.x;
        this.y = other.y;
        this.z = other.z;
    }

    public Vec3 set(float x, float y, float z) {
        this.x = x;
        this.y = y;
        this.z = z;
        return this;
    }

    public Vec3 set(Vec3 other) {
        this.x = other.x;
        this.y = other.y;
        this.z = other.z;
        return this;
    }

    public Vec3 addLocal(Vec3 v) {
        this.x += v.x;
        this.y += v.y;
        this.z += v.z;
        return this;
    }

    public Vec3 addLocal(float dx, float dy, float dz) {
        this.x += dx;
        this.y += dy;
        this.z += dz;
        return this;
    }

    public Vec3 addScaledLocal(Vec3 v, float scale) {
        this.x += v.x * scale;
        this.y += v.y * scale;
        this.z += v.z * scale;
        return this;
    }

    public Vec3 subLocal(Vec3 v) {
        this.x -= v.x;
        this.y -= v.y;
        this.z -= v.z;
        return this;
    }

    public Vec3 scaleLocal(float s) {
        this.x *= s;
        this.y *= s;
        this.z *= s;
        return this;
    }

    public float dot(Vec3 v) {
        return this.x * v.x + this.y * v.y + this.z * v.z;
    }

    public Vec3 cross(Vec3 v, Vec3 out) {
        float cx = this.y * v.z - this.z * v.y;
        float cy = this.z * v.x - this.x * v.z;
        float cz = this.x * v.y - this.y * v.x;
        return out.set(cx, cy, cz);
    }

    public float lengthSq() {
        return x * x + y * y + z * z;
    }

    public float length() {
        return (float) Math.sqrt(x * x + y * y + z * z);
    }

    public float distanceTo(Vec3 v) {
        float dx = x - v.x;
        float dy = y - v.y;
        float dz = z - v.z;
        return (float) Math.sqrt(dx * dx + dy * dy + dz * dz);
    }

    public Vec3 normalizeLocal() {
        float len = length();
        if (len > 1e-6f) {
            float inv = 1.0f / len;
            x *= inv;
            y *= inv;
            z *= inv;
        }
        return this;
    }

    public Vec3 copy() {
        return new Vec3(x, y, z);
    }

    public static Vec3 add(Vec3 a, Vec3 b, Vec3 out) {
        return out.set(a.x + b.x, a.y + b.y, a.z + b.z);
    }

    public static Vec3 sub(Vec3 a, Vec3 b, Vec3 out) {
        return out.set(a.x - b.x, a.y - b.y, a.z - b.z);
    }

    public static Vec3 lerp(Vec3 a, Vec3 b, float t, Vec3 out) {
        return out.set(
            a.x + (b.x - a.x) * t,
            a.y + (b.y - a.y) * t,
            a.z + (b.z - a.z) * t
        );
    }
}
