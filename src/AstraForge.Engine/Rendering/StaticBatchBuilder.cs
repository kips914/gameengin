using System;
using System.Collections.Generic;

namespace AstraForge.Engine.Rendering
{
    /// <summary>Batches multiple box/roof/cone solids into one MeshData. Port of meshFactory.js StaticBatchBuilder.</summary>
    public class StaticBatchBuilder
    {
        private MeshBuilder b = new MeshBuilder();

        public bool IsEmpty() => b.VertexCount == 0;
        private int VertCount => b.VertexCount;

        public void AddBox(float cx, float cy, float cz, float hx, float hy, float hz, float tiltXRad = 0)
        {
            float c = MathF.Cos(tiltXRad);
            float s = MathF.Sin(tiltXRad);
            // [fn, fu, fv, su, sv, sn]
            float[][] faces = new float[][]
            {
                new[]{0,0,1, 1,0,0, 0,1,0, hx,hy,hz},
                new[]{0,0,-1, -1,0,0, 0,1,0, hx,hy,hz},
                new[]{1,0,0, 0,0,-1, 0,1,0, hz,hy,hx},
                new[]{-1,0,0, 0,0,1, 0,1,0, hz,hy,hx},
                new[]{0,1,0, 1,0,0, 0,0,-1, hx,hz,hy},
                new[]{0,-1,0, 1,0,0, 0,0,1, hx,hz,hy}
            };
            float[] cornersX = { -1, 1, 1, -1 };
            float[] cornersY = { -1, -1, 1, 1 };
            for (int f = 0; f < 6; f++)
            {
                float[] F = faces[f];
                float fnx = F[0], fny = F[1], fnz = F[2];
                float fux = F[3], fuy = F[4], fuz = F[5];
                float fvx = F[6], fvy = F[7], fvz = F[8];
                float su = F[9], sv = F[10], sn = F[11];
                float rny = fny * c - fnz * s;
                float rnz = fny * s + fnz * c;
                int[] idx = new int[4];
                for (int k = 0; k < 4; k++)
                {
                    float cu = cornersX[k] * su;
                    float cv = cornersY[k] * sv;
                    float lx = fnx * sn + fux * cu + fvx * cv;
                    float ly = fny * sn + fuy * cu + fvy * cv;
                    float lz = fnz * sn + fuz * cu + fvz * cv;
                    float wy = cy + (ly * c - lz * s);
                    float wz = cz + (ly * s + lz * c);
                    float u = (k == 1 || k == 2) ? su : 0;
                    float v = k >= 2 ? sv : 0;
                    idx[k] = b.AddVert(cx + lx, wy, wz, fnx, rny, rnz, u, v);
                }
                b.AddQuad(idx[0], idx[1], idx[2], idx[3]);
            }
        }

        public void AddPitchedRoof(float cx, float baseY, float cz, float hx, float roofH, float hz)
        {
            float ridgeY = baseY + roofH;
            float ny = hx, nx = roofH;
            int i0 = b.AddVert(cx - hx, baseY, cz + hz, -nx, ny, 0, 0, 0);
            int i1 = b.AddVert(cx - hx, baseY, cz - hz, -nx, ny, 0, 1, 0);
            int i2 = b.AddVert(cx, ridgeY, cz - hz, -nx, ny, 0, 1, 1);
            int i3 = b.AddVert(cx, ridgeY, cz + hz, -nx, ny, 0, 0, 1);
            b.AddQuad(i0, i1, i2, i3);

            int j0 = b.AddVert(cx + hx, baseY, cz - hz, nx, ny, 0, 0, 0);
            int j1 = b.AddVert(cx + hx, baseY, cz + hz, nx, ny, 0, 1, 0);
            int j2 = b.AddVert(cx, ridgeY, cz + hz, nx, ny, 0, 1, 1);
            int j3 = b.AddVert(cx, ridgeY, cz - hz, nx, ny, 0, 0, 1);
            b.AddQuad(j0, j1, j2, j3);

            int gf0 = b.AddVert(cx - hx, baseY, cz + hz, 0, 0, 1, 0, 0);
            int gf1 = b.AddVert(cx + hx, baseY, cz + hz, 0, 0, 1, 1, 0);
            int gf2 = b.AddVert(cx, ridgeY, cz + hz, 0, 0, 1, 0.5f, 1);
            b.AddTri(gf0, gf1, gf2);

            int gb0 = b.AddVert(cx + hx, baseY, cz - hz, 0, 0, -1, 0, 0);
            int gb1 = b.AddVert(cx - hx, baseY, cz - hz, 0, 0, -1, 1, 0);
            int gb2 = b.AddVert(cx, ridgeY, cz - hz, 0, 0, -1, 0.5f, 1);
            b.AddTri(gb0, gb1, gb2);
        }

        public void AddCone(float cx, float baseY, float cz, float radius, float height, int slices = 10)
        {
            float slope = radius / MathF.Max(0.05f, height);
            int apex = b.AddVert(cx, baseY + height, cz, 0, 1, 0, 0.5f, 1);
            int ring = VertCount;
            for (int j = 0; j <= slices; j++)
            {
                float th = (j / (float)slices) * MathF.PI * 2f;
                float cos = MathF.Cos(th), sin = MathF.Sin(th);
                b.AddVert(cx + cos * radius, baseY, cz + sin * radius, cos, slope, sin, j / (float)slices, 0);
            }
            for (int j = 0; j < slices; j++)
                b.AddTri(ring + j, apex, ring + j + 1);
        }

        public MeshData ToData() => b.ToData();
    }
}
