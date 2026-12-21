using System;

namespace AstraForge.Engine.Math
{
    /// <summary>4x4 matrix stored column-major (m[0..3]=col0). Port of engine/web/core/math3d.js Mat4.</summary>
    public class Mat4
    {
        public float[] m;

        public Mat4()
        {
            m = new float[16];
            Identity();
        }

        public Mat4 Identity()
        {
            float[] m = this.m;
            for (int i = 0; i < 16; i++) m[i] = 0f;
            m[0] = 1f; m[5] = 1f; m[10] = 1f; m[15] = 1f;
            return this;
        }

        public Mat4 Perspective(float fovYDeg, float aspect, float near, float far)
        {
            float f = 1.0f / MathF.Tan((fovYDeg * MathF.PI) / 360.0f);
            float nf = 1.0f / (near - far);
            float[] m = this.m;
            for (int i = 0; i < 16; i++) m[i] = 0f;
            m[0] = f / aspect;
            m[5] = f;
            m[10] = (far + near) * nf;
            m[11] = -1.0f;
            m[14] = 2.0f * far * near * nf;
            return this;
        }

        public Mat4 LookAt(Vec3 eye, Vec3 center, Vec3 up)
        {
            float zx = eye.x - center.x, zy = eye.y - center.y, zz = eye.z - center.z;
            float len = MathF.Sqrt(zx * zx + zy * zy + zz * zz); if (len < 1e-6f) len = 1f;
            zx /= len; zy /= len; zz /= len;

            float xx = up.y * zz - up.z * zy;
            float xy = up.z * zx - up.x * zz;
            float xz = up.x * zy - up.y * zx;
            len = MathF.Sqrt(xx * xx + xy * xy + xz * xz); if (len < 1e-6f) len = 1f;
            xx /= len; xy /= len; xz /= len;

            float yx = zy * xz - zz * xy;
            float yy = zz * xx - zx * xz;
            float yz = zx * xy - zy * xx;

            float[] m = this.m;
            m[0] = xx; m[1] = yx; m[2] = zx; m[3] = 0f;
            m[4] = xy; m[5] = yy; m[6] = zy; m[7] = 0f;
            m[8] = xz; m[9] = yz; m[10] = zz; m[11] = 0f;
            m[12] = -(xx * eye.x + xy * eye.y + xz * eye.z);
            m[13] = -(yx * eye.x + yy * eye.y + yz * eye.z);
            m[14] = -(zx * eye.x + zy * eye.y + zz * eye.z);
            m[15] = 1f;
            return this;
        }

        public Mat4 SetTRS(Vec3 pos, Quat rot, Vec3 scale)
        {
            float xx = rot.x * rot.x, yy = rot.y * rot.y, zz = rot.z * rot.z;
            float xy = rot.x * rot.y, xz = rot.x * rot.z, yz = rot.y * rot.z;
            float wx = rot.w * rot.x, wy = rot.w * rot.y, wz = rot.w * rot.z;
            float[] m = this.m;
            m[0] = (1 - 2 * (yy + zz)) * scale.x;
            m[1] = 2 * (xy + wz) * scale.x;
            m[2] = 2 * (xz - wy) * scale.x;
            m[3] = 0f;
            m[4] = 2 * (xy - wz) * scale.y;
            m[5] = (1 - 2 * (xx + zz)) * scale.y;
            m[6] = 2 * (yz + wx) * scale.y;
            m[7] = 0f;
            m[8] = 2 * (xz + wy) * scale.z;
            m[9] = 2 * (yz - wx) * scale.z;
            m[10] = (1 - 2 * (xx + yy)) * scale.z;
            m[11] = 0f;
            m[12] = pos.x; m[13] = pos.y; m[14] = pos.z; m[15] = 1f;
            return this;
        }

        public static Mat4 Multiply(Mat4 a, Mat4 b, Mat4 outM)
        {
            float[] am = a.m, bm = b.m, rm = outM.m;
            float a00 = am[0], a01 = am[1], a02 = am[2], a03 = am[3];
            float a10 = am[4], a11 = am[5], a12 = am[6], a13 = am[7];
            float a20 = am[8], a21 = am[9], a22 = am[10], a23 = am[11];
            float a30 = am[12], a31 = am[13], a32 = am[14], a33 = am[15];
            for (int c = 0; c < 4; c++)
            {
                float b0 = bm[c * 4], b1 = bm[c * 4 + 1], b2 = bm[c * 4 + 2], b3 = bm[c * 4 + 3];
                rm[c * 4] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
                rm[c * 4 + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
                rm[c * 4 + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
                rm[c * 4 + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
            }
            return outM;
        }

        public bool Invert(Mat4 outM)
        {
            float[] a = this.m, inv = outM.m;
            float a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
            float a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
            float a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
            float a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
            float b00 = a00 * a11 - a01 * a10;
            float b01 = a00 * a12 - a02 * a10;
            float b02 = a00 * a13 - a03 * a10;
            float b03 = a01 * a12 - a02 * a11;
            float b04 = a01 * a13 - a03 * a11;
            float b05 = a02 * a13 - a03 * a12;
            float b06 = a20 * a31 - a21 * a30;
            float b07 = a20 * a32 - a22 * a30;
            float b08 = a20 * a33 - a23 * a30;
            float b09 = a21 * a32 - a22 * a31;
            float b10 = a21 * a33 - a23 * a31;
            float b11 = a22 * a33 - a23 * a32;
            float det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
            if (det == 0f) return false;
            det = 1.0f / det;
            inv[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
            inv[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
            inv[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
            inv[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
            inv[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
            inv[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
            inv[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
            inv[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
            inv[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
            inv[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
            inv[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
            inv[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
            inv[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
            inv[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
            inv[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
            inv[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
            return true;
        }
    }
}
