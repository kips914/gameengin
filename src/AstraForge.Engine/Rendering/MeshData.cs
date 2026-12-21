namespace AstraForge.Engine.Rendering
{
    /// <summary>Interleaved vertex (pos3/normal3/uv2) + index geometry. Consumed by the GL renderer.</summary>
    public class MeshData
    {
        // 8 floats per vertex: x,y,z, nx,ny,nz, u,v
        public float[] Vertices;
        public ushort[] Indices;
        public ushort[] WireIndices;
        public int TriangleCount;

        public int VertexCount => Vertices == null ? 0 : Vertices.Length / 8;
    }
}
