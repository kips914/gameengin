package com.astraforge.engine.math;

import android.opengl.Matrix;

/**
 * Column-major 4x4 matrix compatible with OpenGL ES 3.0 uniform matrices.
 */
public final class Mat4 {
    public final float[] m = new float[16];

    public Mat4() {
        identity();
    }

    public Mat4 identity() {
        Matrix.setIdentityM(m, 0);
        return this;
    }

    public Mat4 perspective(float fovYDeg, float aspect, float near, float far) {
        Matrix.perspectiveM(m, 0, fovYDeg, aspect, near, far);
        return this;
    }

    public Mat4 lookAt(Vec3 eye, Vec3 center, Vec3 up) {
        Matrix.setLookAtM(m, 0, eye.x, eye.y, eye.z, center.x, center.y, center.z, up.x, up.y, up.z);
        return this;
    }

    public Mat4 setTRS(Vec3 pos, Quat rot, Vec3 scale) {
        float xx = rot.x * rot.x;
        float yy = rot.y * rot.y;
        float zz = rot.z * rot.z;
        float xy = rot.x * rot.y;
        float xz = rot.x * rot.z;
        float yz = rot.y * rot.z;
        float wx = rot.w * rot.x;
        float wy = rot.w * rot.y;
        float wz = rot.w * rot.z;

        m[0] = (1.0f - 2.0f * (yy + zz)) * scale.x;
        m[1] = (2.0f * (xy + wz)) * scale.x;
        m[2] = (2.0f * (xz - wy)) * scale.x;
        m[3] = 0.0f;

        m[4] = (2.0f * (xy - wz)) * scale.y;
        m[5] = (1.0f - 2.0f * (xx + zz)) * scale.y;
        m[6] = (2.0f * (yz + wx)) * scale.y;
        m[7] = 0.0f;

        m[8] = (2.0f * (xz + wy)) * scale.z;
        m[9] = (2.0f * (yz - wx)) * scale.z;
        m[10] = (1.0f - 2.0f * (xx + yy)) * scale.z;
        m[11] = 0.0f;

        m[12] = pos.x;
        m[13] = pos.y;
        m[14] = pos.z;
        m[15] = 1.0f;
        return this;
    }

    public static Mat4 multiply(Mat4 lhs, Mat4 rhs, Mat4 out) {
        Matrix.multiplyMM(out.m, 0, lhs.m, 0, rhs.m, 0);
        return out;
    }

    public boolean invert(Mat4 out) {
        return Matrix.invertM(out.m, 0, this.m, 0);
    }
}
