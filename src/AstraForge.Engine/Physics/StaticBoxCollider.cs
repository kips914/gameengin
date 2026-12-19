using System;
using AstraForge.Engine.Math;

namespace AstraForge.Engine.Physics
{
    /// <summary>Axis-aligned or tilted OBB static collider. Port of physicsWorld.js StaticBoxCollider.</summary>
    public class StaticBoxCollider
    {
        public float cx, cy, cz, hx, hy, hz;
        public float cosX, sinX;
        public float restitution, friction;
        public float minX, maxX, minY, maxY, minZ, maxZ;

        public StaticBoxCollider(float cx, float cy, float cz, float hx, float hy, float hz,
                                 float tiltXRad = 0, float restitution = 0.45f, float friction = 0.48f)
        {
            this.cx = cx; this.cy = cy; this.cz = cz;
            this.hx = hx; this.hy = hy; this.hz = hz;
            this.cosX = MathF.Cos(tiltXRad);
            this.sinX = MathF.Sin(tiltXRad);
            this.restitution = restitution;
            this.friction = friction;
            float ey = MathF.Abs(hy * this.cosX) + MathF.Abs(hz * this.sinX);
            float ez = MathF.Abs(hy * this.sinX) + MathF.Abs(hz * this.cosX);
            minX = cx - hx; maxX = cx + hx;
            minY = cy - ey; maxY = cy + ey;
            minZ = cz - ez; maxZ = cz + ez;
        }

        // Returns positive distance when outside, negative penetration when inside.
        public float ClosestPointAndNormal(float px, float py, float pz, Vec3 outClosest, Vec3 outNormal)
        {
            float dx = px - cx, dy = py - cy, dz = pz - cz;
            float lx = dx;
            float ly = dy * cosX + dz * sinX;
            float lz = -dy * sinX + dz * cosX;

            float qx = MathF.Max(-hx, MathF.Min(hx, lx));
            float qy = MathF.Max(-hy, MathF.Min(hy, ly));
            float qz = MathF.Max(-hz, MathF.Min(hz, lz));

            float rx = lx - qx, ry = ly - qy, rz = lz - qz;
            float d2 = rx * rx + ry * ry + rz * rz;
            if (d2 > 1e-9f)
            {
                float d = MathF.Sqrt(d2);
                float lnx = rx / d, lny = ry / d, lnz = rz / d;
                outNormal.Set(lnx, lny * cosX - lnz * sinX, lny * sinX + lnz * cosX);
                outClosest.Set(cx + qx, cy + (qy * cosX - qz * sinX), cz + (qy * sinX + qz * cosX));
                return d;
            }

            float pxPen = hx - MathF.Abs(lx);
            float pyPen = hy - MathF.Abs(ly);
            float pzPen = hz - MathF.Abs(lz);
            float lnx2 = 0, lny2 = 0, lnz2 = 0, sqx = lx, sqy = ly, sqz = lz, pen;
            if (pyPen <= pxPen && pyPen <= pzPen) { lny2 = ly >= 0 ? 1 : -1; sqy = lny2 * hy; pen = pyPen; }
            else if (pxPen <= pzPen) { lnx2 = lx >= 0 ? 1 : -1; sqx = lnx2 * hx; pen = pxPen; }
            else { lnz2 = lz >= 0 ? 1 : -1; sqz = lnz2 * hz; pen = pzPen; }
            outNormal.Set(lnx2, lny2 * cosX - lnz2 * sinX, lny2 * sinX + lnz2 * cosX);
            outClosest.Set(cx + sqx, cy + (sqy * cosX - sqz * sinX), cz + (sqy * sinX + sqz * cosX));
            return -pen;
        }
    }
}
