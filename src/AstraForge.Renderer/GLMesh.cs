using OpenTK.Graphics.OpenGL;
using AstraForge.Engine.Rendering;

namespace AstraForge.Renderer
{
    /// <summary>GPU-resident mesh: VAO + vertex buffer + index buffers (triangle + wireframe).</summary>
    public class GLMesh
    {
        public int Vao;
        public int Vbo;
        public int Ibo;       // triangle indices
        public int WireIbo;   // line indices
        public int IndexCount;
        public int WireIndexCount;
        public int VertexCount;

        public static GLMesh FromMeshData(MeshData md)
        {
            var m = new GLMesh();
            m.VertexCount = md.VertexCount;

            m.Vao = GL.CreateVertexArray();
            GL.BindVertexArray(m.Vao);

            m.Vbo = GL.CreateBuffer();
            GL.BindBuffer(BufferTarget.ArrayBuffer, m.Vbo);
            GL.BufferData(BufferTarget.ArrayBuffer, md.Vertices.Length * 4, md.Vertices, BufferUsageHint.StaticDraw);

            // layout: loc0 pos(3), loc1 normal(3), loc2 uv(2) -> stride 32 bytes
            GL.EnableVertexAttribArray(0);
            GL.VertexAttribPointer(0, 3, VertexAttribPointerType.Float, false, 32, 0);
            GL.EnableVertexAttribArray(1);
            GL.VertexAttribPointer(1, 3, VertexAttribPointerType.Float, false, 32, 12);
            GL.EnableVertexAttribArray(2);
            GL.VertexAttribPointer(2, 2, VertexAttribPointerType.Float, false, 32, 24);

            m.Ibo = GL.CreateBuffer();
            GL.BindBuffer(BufferTarget.ElementArrayBuffer, m.Ibo);
            GL.BufferData(BufferTarget.ElementArrayBuffer, md.Indices.Length * 2, md.Indices, BufferUsageHint.StaticDraw);
            m.IndexCount = md.Indices.Length;

            m.WireIbo = GL.CreateBuffer();
            GL.BindBuffer(BufferTarget.ElementArrayBuffer, m.WireIbo);
            GL.BufferData(BufferTarget.ElementArrayBuffer, md.WireIndices.Length * 2, md.WireIndices, BufferUsageHint.StaticDraw);
            m.WireIndexCount = md.WireIndices.Length;

            // Ensure the VAO records the triangle index buffer (not the wire one).
            GL.BindBuffer(BufferTarget.ElementArrayBuffer, m.Ibo);
            GL.BindVertexArray(0);
            return m;
        }

        public void Bind() => GL.BindVertexArray(Vao);

        public static void Delete(GLMesh m)
        {
            if (m == null) return;
            GL.DeleteVertexArray(m.Vao);
            GL.DeleteBuffer(m.Vbo);
            GL.DeleteBuffer(m.Ibo);
            GL.DeleteBuffer(m.WireIbo);
        }
    }
}
