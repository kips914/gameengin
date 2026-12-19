using System;
using System.Collections.Generic;

namespace AstraForge.Engine.Rendering
{
    /// <summary>Helper that accumulates vertices/indices (8 floats/vertex) and bakes a MeshData.</summary>
    internal class MeshBuilder
    {
        private List<float> verts = new List<float>();
        private List<int> tris = new List<int>();

        public int AddVert(float px, float py, float pz, float nx, float ny, float nz, float u, float v)
        {
            float len = MathF.Sqrt(nx * nx + ny * ny + nz * nz);
            if (len < 1e-6f) len = 1f;
            int idx = verts.Count / 8;
            verts.Add(px); verts.Add(py); verts.Add(pz);
            verts.Add(nx / len); verts.Add(ny / len); verts.Add(nz / len);
            verts.Add(u); verts.Add(v);
            return idx;
        }

        public void AddTri(int a, int b, int c) => tris.AddRange(new[] { a, b, c });

        public void AddQuad(int a, int b, int c, int d) => tris.AddRange(new[] { a, b, c, a, c, d });

        public int VertexCount => verts.Count / 8;

        public MeshData ToData()
        {
            var wire = new List<ushort>();
            for (int i = 0; i < tris.Count; i += 3)
            {
                int a = tris[i], b = tris[i + 1], c = tris[i + 2];
                wire.Add((ushort)a); wire.Add((ushort)b);
                wire.Add((ushort)b); wire.Add((ushort)c);
                wire.Add((ushort)c); wire.Add((ushort)a);
            }
            return new MeshData
            {
                Vertices = verts.ToArray(),
                Indices = tris.ConvertAll(x => (ushort)x).ToArray(),
                WireIndices = wire.ToArray(),
                TriangleCount = tris.Count / 3
            };
        }
    }
}
