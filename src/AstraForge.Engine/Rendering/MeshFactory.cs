using System;

namespace AstraForge.Engine.Rendering
{
    /// <summary>Procedural primitive geometry. Port of engine/web/renderer/meshFactory.js create* functions.</summary>
    public static class MeshFactory
    {
        public static MeshData CreateBeveledCubeData(float halfSize = 0.62f, int bevelTier = 3)
        {
            var b = new MeshBuilder();
            int segs = System.Math.Max(2, bevelTier * 4);
            float bevel = halfSize * 0.085f;
            float inner = halfSize - bevel;
            float[][] axes = new float[][]
            {
                new[]{1f,0f,0f, 0f,1f,0f, 0f,0f,1f},
                new[]{-1f,0f,0f, 0f,1f,0f, 0f,0f,-1f},
                new[]{0f,0f,-1f, 0f,1f,0f, 1f,0f,0f},
                new[]{0f,0f,1f, 0f,1f,0f, -1f,0f,0f},
                new[]{1f,0f,0f, 0f,0f,-1f, 0f,1f,0f},
                new[]{1f,0f,0f, 0f,0f,1f, 0f,-1f,0f}
            };

            for (int f = 0; f < 6; f++)
            {
                float[] ux = axes[f]; // 9 floats: ux(0,1,2), uy(3,4,5), uz(6,7,8)
                float ux0 = ux[0], ux1 = ux[1], ux2 = ux[2];
                float uy0 = ux[3], uy1 = ux[4], uy2 = ux[5];
                float uz0 = ux[6], uz1 = ux[7], uz2 = ux[8];
                int baseIdx = b.VertexCount;
                for (int iy = 0; iy <= segs; iy++)
                {
                    float v = iy / (float)segs;
                    float sy = (v * 2 - 1) * halfSize;
                    for (int ix = 0; ix <= segs; ix++)
                    {
                        float u = ix / (float)segs;
                        float sx = (u * 2 - 1) * halfSize;
                        float wx = ux0 * sx + uy0 * sy + uz0 * halfSize;
                        float wy = ux1 * sx + uy1 * sy + uz1 * halfSize;
                        float wz = ux2 * sx + uy2 * sy + uz2 * halfSize;
                        float cx = System.Math.Max(-inner, System.Math.Min(inner, wx));
                        float cy = System.Math.Max(-inner, System.Math.Min(inner, wy));
                        float cz = System.Math.Max(-inner, System.Math.Min(inner, wz));
                        float dx = wx - cx, dy = wy - cy, dz = wz - cz;
                        float dLen = MathF.Sqrt(dx * dx + dy * dy + dz * dz);
                        float nx = uz0, ny = uz1, nz = uz2;
                        if (dLen > 1e-5f) { nx = dx / dLen; ny = dy / dLen; nz = dz / dLen; }
                        b.AddVert(cx + nx * bevel, cy + ny * bevel, cz + nz * bevel, nx, ny, nz, u, v);
                    }
                }
                int row = segs + 1;
                for (int iy = 0; iy < segs; iy++)
                {
                    for (int ix = 0; ix < segs; ix++)
                    {
                        int i0 = baseIdx + iy * row + ix;
                        b.AddQuad(i0, i0 + 1, i0 + row + 1, i0 + row);
                    }
                }
            }
            return b.ToData();
        }

        public static MeshData CreateSphereData(float radius = 0.68f, int slices = 48, int stacks = 32)
        {
            var b = new MeshBuilder();
            for (int i = 0; i <= stacks; i++)
            {
                float v = i / (float)stacks;
                float phi = v * MathF.PI;
                float sp = MathF.Sin(phi), cp = MathF.Cos(phi);
                for (int j = 0; j <= slices; j++)
                {
                    float u = j / (float)slices;
                    float th = u * MathF.PI * 2f;
                    float nx = MathF.Cos(th) * sp, ny = cp, nz = MathF.Sin(th) * sp;
                    b.AddVert(nx * radius, ny * radius, nz * radius, nx, ny, nz, u, v);
                }
            }
            int row = slices + 1;
            for (int i = 0; i < stacks; i++)
                for (int j = 0; j < slices; j++)
                {
                    int i0 = i * row + j;
                    b.AddQuad(i0, i0 + row, i0 + row + 1, i0 + 1);
                }
            return b.ToData();
        }

        public static MeshData CreateCylinderData(float radius = 0.56f, float height = 1.24f, int slices = 44)
        {
            var b = new MeshBuilder();
            float h = height * 0.5f;
            int wallBase = b.VertexCount;
            for (int iy = 0; iy <= 1; iy++)
            {
                float y = iy == 0 ? -h : h;
                for (int j = 0; j <= slices; j++)
                {
                    float u = j / (float)slices;
                    float th = u * MathF.PI * 2f;
                    float nx = MathF.Cos(th), nz = MathF.Sin(th);
                    b.AddVert(nx * radius, y, nz * radius, nx, 0, nz, u, iy);
                }
            }
            int row = slices + 1;
            for (int j = 0; j < slices; j++)
            {
                int i0 = wallBase + j;
                b.AddQuad(i0, i0 + row, i0 + row + 1, i0 + 1);
            }
            int topC = b.AddVert(0, h, 0, 0, 1, 0, 0.5f, 0.5f);
            int topR = b.VertexCount;
            for (int j = 0; j <= slices; j++)
            {
                float th = (j / (float)slices) * MathF.PI * 2f;
                float cx = MathF.Cos(th), cz = MathF.Sin(th);
                b.AddVert(cx * radius, h, cz * radius, 0, 1, 0, cx * 0.5f + 0.5f, cz * 0.5f + 0.5f);
            }
            for (int j = 0; j < slices; j++) b.AddTri(topC, topR + j + 1, topR + j);

            int botC = b.AddVert(0, -h, 0, 0, -1, 0, 0.5f, 0.5f);
            int botR = b.VertexCount;
            for (int j = 0; j <= slices; j++)
            {
                float th = (j / (float)slices) * MathF.PI * 2f;
                float cx = MathF.Cos(th), cz = MathF.Sin(th);
                b.AddVert(cx * radius, -h, cz * radius, 0, -1, 0, cx * 0.5f + 0.5f, cz * 0.5f + 0.5f);
            }
            for (int j = 0; j < slices; j++) b.AddTri(botC, botR + j, botR + j + 1);
            return b.ToData();
        }

        public static MeshData CreateTorusData(float majorR = 0.54f, float minorR = 0.22f, int majorSegs = 48, int minorSegs = 26)
        {
            var b = new MeshBuilder();
            for (int i = 0; i <= majorSegs; i++)
            {
                float u = i / (float)majorSegs;
                float th = u * MathF.PI * 2f;
                float ct = MathF.Cos(th), st = MathF.Sin(th);
                for (int j = 0; j <= minorSegs; j++)
                {
                    float v = j / (float)minorSegs;
                    float ph = v * MathF.PI * 2f;
                    float cp = MathF.Cos(ph), sp = MathF.Sin(ph);
                    float r = majorR + minorR * cp;
                    b.AddVert(r * ct, minorR * sp, r * st, cp * ct, sp, cp * st, u, v);
                }
            }
            int row = minorSegs + 1;
            for (int i = 0; i < majorSegs; i++)
                for (int j = 0; j < minorSegs; j++)
                {
                    int i0 = i * row + j;
                    b.AddQuad(i0, i0 + row, i0 + row + 1, i0 + 1);
                }
            return b.ToData();
        }

        public static MeshData CreateCapsuleData(float radius = 0.45f, float cylHeight = 0.68f, int slices = 40, int hemiStacks = 12)
        {
            var b = new MeshBuilder();
            float halfCyl = cylHeight * 0.5f;
            int rings = hemiStacks * 2 + 1;
            for (int i = 0; i <= rings; i++)
            {
                float phi = i <= hemiStacks
                    ? (i / (float)hemiStacks) * (MathF.PI * 0.5f)
                    : MathF.PI * 0.5f + ((i - hemiStacks - 1) / (float)hemiStacks) * (MathF.PI * 0.5f);
                float yOff = i <= hemiStacks ? halfCyl : -halfCyl;
                float sp = MathF.Sin(phi), cp = MathF.Cos(phi);
                float v = i / (float)rings;
                for (int j = 0; j <= slices; j++)
                {
                    float u = j / (float)slices;
                    float th = u * MathF.PI * 2f;
                    float nx = MathF.Cos(th) * sp, ny = cp, nz = MathF.Sin(th) * sp;
                    b.AddVert(nx * radius, ny * radius + yOff, nz * radius, nx, ny, nz, u, v);
                }
            }
            int row = slices + 1;
            for (int i = 0; i < rings; i++)
                for (int j = 0; j < slices; j++)
                {
                    int i0 = i * row + j;
                    b.AddQuad(i0, i0 + row, i0 + row + 1, i0 + 1);
                }
            return b.ToData();
        }

        public static MeshData CreateConeData(float radius = 0.64f, float height = 1.30f, int slices = 44)
        {
            var b = new MeshBuilder();
            float h = height * 0.5f;
            float slope = radius / height;
            int baseIdx = b.VertexCount;
            for (int iy = 0; iy <= 1; iy++)
            {
                float r = iy == 0 ? radius : 0.001f;
                float y = iy == 0 ? -h : h;
                for (int j = 0; j <= slices; j++)
                {
                    float u = j / (float)slices;
                    float th = u * MathF.PI * 2f;
                    float cx = MathF.Cos(th), cz = MathF.Sin(th);
                    b.AddVert(cx * r, y, cz * r, cx, slope, cz, u, iy);
                }
            }
            int row = slices + 1;
            for (int j = 0; j < slices; j++)
            {
                int i0 = baseIdx + j;
                b.AddQuad(i0, i0 + row, i0 + row + 1, i0 + 1);
            }
            int botC = b.AddVert(0, -h, 0, 0, -1, 0, 0.5f, 0.5f);
            int botR = b.VertexCount;
            for (int j = 0; j <= slices; j++)
            {
                float th = (j / (float)slices) * MathF.PI * 2f;
                float cx = MathF.Cos(th), cz = MathF.Sin(th);
                b.AddVert(cx * radius, -h, cz * radius, 0, -1, 0, cx * 0.5f + 0.5f, cz * 0.5f + 0.5f);
            }
            for (int j = 0; j < slices; j++) b.AddTri(botC, botR + j, botR + j + 1);
            return b.ToData();
        }

        public static MeshData CreateFloorDiscData(float radius = 12.5f, int slices = 48)
        {
            var b = new MeshBuilder();
            int c = b.AddVert(0, 0, 0, 0, 1, 0, 0.5f, 0.5f);
            for (int j = 0; j <= slices; j++)
            {
                float th = (j / (float)slices) * MathF.PI * 2f;
                float cx = MathF.Cos(th), cz = MathF.Sin(th);
                b.AddVert(cx * radius, 0, cz * radius, 0, 1, 0, cx * 0.5f + 0.5f, cz * 0.5f + 0.5f);
            }
            for (int j = 0; j < slices; j++) b.AddTri(c, 1 + j + 1, 1 + j);
            return b.ToData();
        }

        public static MeshData CreateWaterGridData(float halfExtent = 9.2f, int gridDivs = 46)
        {
            var b = new MeshBuilder();
            for (int iz = 0; iz <= gridDivs; iz++)
            {
                float vz = iz / (float)gridDivs;
                float z = (vz * 2.0f - 1.0f) * halfExtent;
                for (int ix = 0; ix <= gridDivs; ix++)
                {
                    float ux = ix / (float)gridDivs;
                    float x = (ux * 2.0f - 1.0f) * halfExtent;
                    b.AddVert(x, 0, z, 0, 1, 0, ux, vz);
                }
            }
            int row = gridDivs + 1;
            for (int iz = 0; iz < gridDivs; iz++)
                for (int ix = 0; ix < gridDivs; ix++)
                {
                    int i0 = iz * row + ix;
                    b.AddQuad(i0, i0 + row, i0 + row + 1, i0 + 1);
                }
            return b.ToData();
        }
    }

}
