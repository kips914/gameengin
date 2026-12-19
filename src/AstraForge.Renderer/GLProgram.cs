using System;
using System.Collections.Generic;
using OpenTK.Graphics.OpenGL;

namespace AstraForge.Renderer
{
    /// <summary>Compiled GLSL program with cached uniform locations and typed setters.</summary>
    public class GLProgram
    {
        public int Handle;
        private Dictionary<string, int> _uniforms = new Dictionary<string, int>();

        public GLProgram(string vertSrc, string fragSrc)
        {
            int vs = _Compile(ShaderType.VertexShader, vertSrc);
            int fs = _Compile(ShaderType.FragmentShader, fragSrc);
            Handle = GL.CreateProgram();
            GL.AttachShader(Handle, vs);
            GL.AttachShader(Handle, fs);
            GL.LinkProgram(Handle);
            GL.GetProgram(Handle, GetProgramParameterName.LinkStatus, out int plink);
            if (plink != 1)
                throw new Exception("Program link failed: " + GL.GetProgramInfoLog(Handle));
            GL.DeleteShader(vs);
            GL.DeleteShader(fs);
        }

        private static int _Compile(ShaderType type, string src)
        {
            int s = GL.CreateShader(type);
            GL.ShaderSource(s, src);
            GL.CompileShader(s);
            GL.GetShader(s, ShaderParameter.CompileStatus, out int compiled);
            if (compiled != 1)
                throw new Exception($"{type} compile failed:\n{GL.GetShaderInfoLog(s)}\n--- source head ---\n" + src.Substring(0, System.Math.Min(200, src.Length)));
            return s;
        }

        public void Use() => GL.UseProgram(Handle);

        public int GetLoc(string name)
        {
            if (!_uniforms.TryGetValue(name, out int loc))
            {
                loc = GL.GetUniformLocation(Handle, name);
                _uniforms[name] = loc;
            }
            return loc;
        }

        public void SetInt(string name, int v) { int l = GetLoc(name); if (l >= 0) GL.Uniform1(l, v); }
        public void SetFloat(string name, float v) { int l = GetLoc(name); if (l >= 0) GL.Uniform1(l, v); }
        public void SetVec3(string name, float x, float y, float z) { int l = GetLoc(name); if (l >= 0) GL.Uniform3(l, x, y, z); }
        public void SetVec2(string name, float x, float y) { int l = GetLoc(name); if (l >= 0) GL.Uniform2(l, x, y); }
        public void SetMatrix4(string name, float[] m16) { int l = GetLoc(name); if (l >= 0) GL.UniformMatrix4(l, 1, false, m16); }
        public void SetVec4Array(string name, float[] data, int count)
        {
            int l = GetLoc(name);
            if (l >= 0) GL.Uniform4(l, count, data);
        }
        public void SetTexture(string name, int texUnit, int texHandle)
        {
            int l = GetLoc(name);
            if (l < 0) return;
            GL.ActiveTexture((TextureUnit)((int)TextureUnit.Texture0 + texUnit));
            GL.BindTexture(TextureTarget.Texture2D, texHandle);
            GL.Uniform1(l, texUnit);
        }
    }
}
