using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Drawing.Text;
using OpenTK.Graphics.OpenGL;
using AstraForge.Engine;
using AstraForge.Engine.Math;
using AstraForge.Engine.ObjectModel;
using AstraForge.Engine.Scene;
using AstraForge.Engine.Tech;
using AstraForge.Engine.Rendering;
using AstraForge.Engine.Physics;
using AstraForge.Engine.World;
using AstraForge.Engine.AAV;

namespace AstraForge.Renderer
{
    /// <summary>OpenGL (desktop 3.30 core) renderer for the AstraForge engine. Context-agnostic.</summary>
    public class Renderer : GlUniformSink
    {
        private GLProgram _skyProg, _pbrProg, _waterProg, _postProg, _wireProg;
        private GLProgram _gridProg, _labelProg;

        // ground grid + axes line mesh
        private int _gridVao = 0, _gridVbo = 0, _gridVertCount = 0;

        // object-name label overlay (GDI bitmap -> GL texture)
        private int _labelTex = 0, _labelW = 0, _labelH = 0;
        private Bitmap _labelBmp = null;
        private Graphics _labelG = null;
        private Font _labelFont = null;
        private int _emptyVao;
        private GLMesh _waterMesh;
        private Dictionary<int, GLMesh> _meshCache = new Dictionary<int, GLMesh>();

        private List<GLMesh> _mapMeshes = new List<GLMesh>();
        private List<Material> _mapMats = new List<Material>();
        private int _mapVersion = -1;

        // cloth line mesh
        private int _clothVbo = 0, _clothIbo = 0, _clothVao = 0, _clothIndexCount = 0, _clothVertCount = 0;

        // post FBO
        private int _sceneFbo = 0, _sceneColor = 0, _sceneDepth = 0, _fboW = 0, _fboH = 0;

        // AAV (AstraForge Adaptive Vision)
        private AavCore _aav;
        private System.Diagnostics.Stopwatch _fpsSw = new System.Diagnostics.Stopwatch();
        private float _fpsEMA = 60f;

        private GLProgram _sinkProg = null;
        private int _drawCalls = 0, _triangles = 0;

        public Renderer()
        {
            _skyProg = new GLProgram(Shaders.SKY_VERT, Shaders.SKY_FRAG);
            _pbrProg = new GLProgram(Shaders.PBR_VERT, Shaders.PBR_FRAG);
            _waterProg = new GLProgram(Shaders.WATER_VERT, Shaders.WATER_FRAG);
            _postProg = new GLProgram(Shaders.POST_VERT, Shaders.POST_FRAG);
            _wireProg = new GLProgram(Shaders.WIRE_VERT, Shaders.WIRE_FRAG);
            _gridProg = new GLProgram(Shaders.GRID_VERT, Shaders.GRID_FRAG);
            _labelProg = new GLProgram(Shaders.LABEL_VERT, Shaders.LABEL_FRAG);
            _emptyVao = GL.GenVertexArray();
            _labelFont = new Font("Arial", 11f, FontStyle.Regular);
            _aav = new AavCore();
            _fpsSw.Start();
        }

        public override void SetInt(string name, int value) { if (_sinkProg != null) _sinkProg.SetInt(name, value); }
        public override void SetVec4Array(string name, float[] data, int count) { if (_sinkProg != null) _sinkProg.SetVec4Array(name, data, count); }

        private GLMesh GetMesh(int meshType)
        {
            if (!_meshCache.TryGetValue(meshType, out var m))
            {
                m = GLMesh.FromMeshData(MeshFactoryFor(meshType));
                _meshCache[meshType] = m;
            }
            return m;
        }

        private static MeshData MeshFactoryFor(int meshType)
        {
            return meshType switch
            {
                MeshTypes.SPHERE => MeshFactory.CreateSphereData(),
                MeshTypes.CYLINDER => MeshFactory.CreateCylinderData(),
                MeshTypes.TORUS => MeshFactory.CreateTorusData(),
                MeshTypes.CAPSULE => MeshFactory.CreateCapsuleData(),
                MeshTypes.CONE => MeshFactory.CreateConeData(),
                MeshTypes.FLOOR => MeshFactory.CreateFloorDiscData(),
                _ => MeshFactory.CreateBeveledCubeData()
            };
        }

        private void EnsureMapMeshes(AstraForgeEngine engine)
        {
            if (_mapVersion == engine.worldMap.version) return;
            _mapVersion = engine.worldMap.version;
            foreach (var m in _mapMeshes) GLMesh.Delete(m);
            _mapMeshes.Clear();
            _mapMats.Clear();
            foreach (var b in engine.worldMap.mapBatches)
            {
                _mapMeshes.Add(GLMesh.FromMeshData(b.Mesh));
                _mapMats.Add(b.Material);
            }
        }

        private void EnsureWater()
        {
            if (_waterMesh == null)
                _waterMesh = GLMesh.FromMeshData(MeshFactory.CreateWaterGridData());
        }

        private void EnsureTarget(int w, int h)
        {
            if (_sceneFbo != 0 && _fboW == w && _fboH == h) return;
            if (_sceneFbo != 0)
            {
                GL.DeleteFramebuffer(_sceneFbo);
                GL.DeleteTexture(_sceneColor);
                GL.DeleteTexture(_sceneDepth);
            }
            _fboW = w; _fboH = h;
            _sceneColor = GL.GenTexture();
            GL.BindTexture(TextureTarget.Texture2D, _sceneColor);
            GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba8, w, h, 0, OpenTK.Graphics.OpenGL.PixelFormat.Rgba, PixelType.UnsignedByte, IntPtr.Zero);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);

            // Shader-readable depth texture (AAV Temporal needs to sample depth for reprojection).
            _sceneDepth = AavDepth.Create(w, h);

            _sceneFbo = GL.GenFramebuffer();
            GL.BindFramebuffer(FramebufferTarget.Framebuffer, _sceneFbo);
            GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0, TextureTarget.Texture2D, _sceneColor, 0);
            AavDepth.Attach(_sceneFbo, _sceneDepth);
            GL.DrawBuffers(1, new[] { DrawBuffersEnum.ColorAttachment0 });
            var status = GL.CheckFramebufferStatus(FramebufferTarget.Framebuffer);
            if (status != FramebufferErrorCode.FramebufferComplete)
                throw new Exception("FBO incomplete: " + status);
            GL.BindFramebuffer(FramebufferTarget.Framebuffer, 0);
        }

        private static Mat4 Mvp(Mat4 proj, Mat4 view, Mat4 model)
        {
            var vm = Mat4.Multiply(view, model, new Mat4());
            return Mat4.Multiply(proj, vm, new Mat4());
        }

        private static Mat4 Vp(Mat4 proj, Mat4 view) => Mat4.Multiply(proj, view, new Mat4());

        private void SetMaterial(GLProgram p, Material m)
        {
            p.SetVec3("u_Albedo", m.albedo[0], m.albedo[1], m.albedo[2]);
            p.SetFloat("u_Metallic", m.metallic);
            p.SetFloat("u_Roughness", m.roughness);
            p.SetFloat("u_Transmission", m.transmission);
            p.SetFloat("u_IOR", m.ior);
            p.SetFloat("u_Clearcoat", m.clearcoat);
            p.SetVec3("u_Emissive", m.emissive[0], m.emissive[1], m.emissive[2]);
            p.SetInt("u_PatternType", m.patternType);
        }

        public void Render(AstraForgeEngine engine, int width, int height)
        {
            width = System.Math.Max(1, width); height = System.Math.Max(1, height);
            EnsureMapMeshes(engine);
            EnsureWater();

            // FPS measurement (own clock; also fixes the editor FPS readout that was never updated).
            float dt = 0f;
            if (_fpsSw.IsRunning) { dt = (float)_fpsSw.Elapsed.TotalSeconds; _fpsSw.Restart(); }
            if (dt > 0f && dt < 1.0f) _fpsEMA = _fpsEMA * 0.9f + (1.0f / dt) * 0.1f;
            engine.profiler.fps = _fpsEMA;

            // AAV active? (any compare mode except HyperOptCas drives the AAV pipeline)
            var aav = engine.aav;
            bool useAav = (aav.enabled || aav.compareMode != AavCompareMode.None)
                          && aav.compareMode != AavCompareMode.HyperOptCas;

            float scale = useAav ? aav.EffectiveRenderScale(_fpsEMA) : engine.hyperOpt.GetEffectiveScale();
            int tw = System.Math.Max(1, (int)MathF.Round(width * scale));
            int th = System.Math.Max(1, (int)MathF.Round(height * scale));

            EnsureTarget(tw, th);
            if (useAav) _aav.OnResize(width, height);

            _drawCalls = 0; _triangles = 0;

            if (useAav) _aav.BeginFrame(engine, width, height, _fpsEMA);

            // ---- Render scene into FBO ----
            GL.BindFramebuffer(FramebufferTarget.Framebuffer, _sceneFbo);
            GL.Viewport(0, 0, tw, th);
            GL.ClearColor(0.02f, 0.03f, 0.05f, 1.0f);
            GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);
            GL.Disable(EnableCap.CullFace);
            GL.Enable(EnableCap.DepthTest);
            GL.DepthMask(true);

            RenderScene(engine, tw, th);

            // ---- Post chain ----
            if (useAav)
            {
                _aav.Composite(engine, _sceneColor, _sceneDepth, tw, th, width, height);
            }
            else
            {
                GL.BindFramebuffer(FramebufferTarget.Framebuffer, 0);
                GL.Viewport(0, 0, width, height);
                GL.Disable(EnableCap.DepthTest);
                GL.Disable(EnableCap.Blend);
                _postProg.Use();
                _postProg.SetTexture("u_SceneTex", 0, _sceneColor);
                _postProg.SetVec2("u_TexelSize", 1.0f / tw, 1.0f / th);
                _postProg.SetFloat("u_Sharpness", engine.hyperOpt.casSharpness);
                GL.BindVertexArray(_emptyVao);
                GL.DrawArrays(PrimitiveType.Triangles, 0, 3);
                _drawCalls++;
            }

            int postDraws = useAav ? engine.aav.stats.drawCalls : 1;
            engine.profiler.drawCalls = _drawCalls + postDraws;
            engine.profiler.triangles = _triangles;
            engine.profiler.fboW = tw;
            engine.profiler.fboH = th;

            // Object-name labels drawn on top of the final image (screen space).
            RenderLabels(engine, width, height);
        }

        /// <summary>Recreate GL resources after a graphics context loss.</summary>
        public void OnContextLost()
        {
            if (_aav != null) _aav.Dispose();
            _aav = new AavCore();
            _fpsSw.Restart();
        }

        private void RenderScene(AstraForgeEngine engine, int tw, int th)
        {
            var cam = engine.camera;
            var proj = cam.proj;
            var view = cam.view;
            var vp = Vp(proj, view);

            // Sky
            _skyProg.Use();
            _skyProg.SetMatrix4("u_InvVP", cam.invVP.m);
            _skyProg.SetVec3("u_CamPos", cam.position.x, cam.position.y, cam.position.z);
            _skyProg.SetVec3("u_SunDir", engine.sunDir.x, engine.sunDir.y, engine.sunDir.z);
            GL.Disable(EnableCap.DepthTest);
            GL.BindVertexArray(_emptyVao);
            GL.DrawArrays(PrimitiveType.Triangles, 0, 3);
            _drawCalls++;
            GL.Enable(EnableCap.DepthTest);

            // Prefer the new GameObject/Component scene when present; otherwise fall back
            // to the legacy Entity3D showcase path.
            if (engine.scene != null && engine.scene.roots.Count > 0)
                RenderComponentScene(engine, proj, view, vp);
            else
            {
            // PBR entities
            _pbrProg.Use();
            _sinkProg = _pbrProg;
            _pbrProg.SetVec3("u_CamPos", cam.position.x, cam.position.y, cam.position.z);
            _pbrProg.SetVec3("u_SunDir", engine.sunDir.x, engine.sunDir.y, engine.sunDir.z);
            _pbrProg.SetFloat("u_FloorY", engine.physics.floorY);
            _pbrProg.SetFloat("u_Time", engine.elapsedSec);
            _pbrProg.SetInt("u_BuoyancyWaterEnabled", engine.physics.buoyancyEnabled ? 1 : 0);
            _pbrProg.SetFloat("u_WaterLevelY", engine.physics.waterLevelY);
            engine.techRegistry.ApplyUniformsAll(this, engine);

            // Static map batches (identity model)
            var identity = new Mat4();
            for (int i = 0; i < _mapMeshes.Count; i++)
            {
                var mm = _mapMeshes[i];
                mm.Bind();
                _pbrProg.SetMatrix4("u_Model", identity.m);
                _pbrProg.SetMatrix4("u_MVP", vp.m);
                SetMaterial(_pbrProg, _mapMats[i]);
                _pbrProg.SetInt("u_CurrentEntityId", -150);
                GL.BindBuffer(BufferTarget.ElementArrayBuffer, mm.Ibo);
                GL.DrawElements(PrimitiveType.Triangles, mm.IndexCount, DrawElementsType.UnsignedShort, 0);
                _drawCalls++; _triangles += mm.IndexCount / 3;
            }

            // Floor
            DrawEntity(engine, engine.floor, -100, proj, view);
            // Hero
            DrawEntity(engine, engine.hero, -100, proj, view);
            // Satellites + others
            foreach (var e in engine.entities)
            {
                if (e == engine.floor || e == engine.hero || e.isSatellite) continue;
                if (!e.visible) continue;
                DrawEntity(engine, e, e.id, proj, view);
            }
            foreach (var s in engine.satellites)
            {
                if (!s.visible) continue;
                DrawEntity(engine, s, s.id, proj, view);
            }

            _sinkProg = null;

            // Water
            RenderWater(engine, vp);

            // Cloth lines
            RenderCloth(engine, vp);

            // Wire overlay for selected
            RenderWire(engine, proj, view);
            }

            // Ground grid + XYZ axes (drawn last so it reads on top of the floor but is
            // still occluded by objects in front of it).
            RenderGizmos(engine, vp);
        }

        private void DrawEntity(AstraForgeEngine engine, Entity3D e, int entityId, Mat4 proj, Mat4 view)
        {
            if (e == null || !e.visible) return;
            var model = new Mat4(); model.SetTRS(e.position, e.rotation, e.scale);
            var mvp = Mvp(proj, view, model);
            var mesh = GetMesh(e.meshType);
            mesh.Bind();
            _pbrProg.SetMatrix4("u_Model", model.m);
            _pbrProg.SetMatrix4("u_MVP", mvp.m);
            SetMaterial(_pbrProg, e.material);
            _pbrProg.SetInt("u_CurrentEntityId", entityId);
            GL.BindBuffer(BufferTarget.ElementArrayBuffer, mesh.Ibo);
            GL.DrawElements(PrimitiveType.Triangles, mesh.IndexCount, DrawElementsType.UnsignedShort, 0);
            _drawCalls++; _triangles += mesh.IndexCount / 3;
        }

        private void RenderWater(AstraForgeEngine engine, Mat4 vp)
        {
            _waterProg.Use();
            _waterProg.SetMatrix4("u_VP", vp.m);
            _waterProg.SetFloat("u_WaterLevelY", engine.physics.waterLevelY);
            _waterProg.SetFloat("u_Time", engine.elapsedSec);
            _waterProg.SetVec3("u_CamPos", engine.camera.position.x, engine.camera.position.y, engine.camera.position.z);
            _waterProg.SetVec3("u_SunDir", engine.sunDir.x, engine.sunDir.y, engine.sunDir.z);
            _waterProg.SetFloat("u_FloorY", engine.physics.floorY);
            _waterProg.SetInt("u_ProxyCount", engine.liteRay.proxyCount);
            if (engine.liteRay.proxyCount > 0)
            {
                _waterProg.SetVec4Array("u_ProxyPosRad", engine.liteRay.proxyPosRad, engine.liteRay.proxyCount);
                _waterProg.SetVec4Array("u_ProxyColorMeta", engine.liteRay.proxyColorMeta, engine.liteRay.proxyCount);
            }
            GL.Enable(EnableCap.Blend);
            GL.BlendFunc(BlendingFactor.SrcAlpha, BlendingFactor.OneMinusSrcAlpha);
            GL.DepthMask(false);
            _waterMesh.Bind();
            GL.BindBuffer(BufferTarget.ElementArrayBuffer, _waterMesh.Ibo);
            GL.DrawElements(PrimitiveType.Triangles, _waterMesh.IndexCount, DrawElementsType.UnsignedShort, 0);
            _drawCalls++; _triangles += _waterMesh.IndexCount / 3;
            GL.DepthMask(true);
            GL.Disable(EnableCap.Blend);
        }

        private void RenderCloth(AstraForgeEngine engine, Mat4 vp)
        {
            var cloth = engine.physics.cloth;
            if (!cloth.enabled) return;
            int n = cloth.cols * cloth.rows;
            if (_clothVao == 0)
            {
                _clothVao = GL.GenVertexArray();
                _clothVbo = GL.GenBuffer();
                _clothIbo = GL.GenBuffer();
                _clothVertCount = n;
                var idx = new List<int>();
                for (int r = 0; r < cloth.rows; r++)
                    for (int c = 0; c < cloth.cols; c++)
                    {
                        int i = r * cloth.cols + c;
                        if (c + 1 < cloth.cols) { idx.Add(i); idx.Add(i + 1); }
                        if (r + 1 < cloth.rows) { idx.Add(i); idx.Add(i + cloth.cols); }
                    }
                _clothIndexCount = idx.Count;
                GL.BindVertexArray(_clothVao);
                GL.BindBuffer(BufferTarget.ArrayBuffer, _clothVbo);
                GL.BufferData(BufferTarget.ArrayBuffer, n * 3 * 4, IntPtr.Zero, BufferUsageHint.DynamicDraw);
                GL.EnableVertexAttribArray(0);
                GL.VertexAttribPointer(0, 3, VertexAttribPointerType.Float, false, 12, 0);
                GL.BindBuffer(BufferTarget.ElementArrayBuffer, _clothIbo);
                GL.BufferData(BufferTarget.ElementArrayBuffer, idx.Count * 2, idx.ToArray(), BufferUsageHint.StaticDraw);
                GL.BindVertexArray(0);
            }
            float[] pos = new float[n * 3];
            Array.Copy(cloth.pos, pos, n * 3);
            GL.BindBuffer(BufferTarget.ArrayBuffer, _clothVbo);
            GL.BufferSubData(BufferTarget.ArrayBuffer, IntPtr.Zero, n * 3 * 4, pos);

            _wireProg.Use();
            _wireProg.SetMatrix4("u_MVP", vp.m);
            _wireProg.SetVec3("u_WireColor", 0.4f, 0.9f, 1.0f);
            GL.BindVertexArray(_clothVao);
            GL.BindBuffer(BufferTarget.ElementArrayBuffer, _clothIbo);
            GL.DrawElements(PrimitiveType.Lines, _clothIndexCount, DrawElementsType.UnsignedShort, 0);
            _drawCalls++;
        }

        private void RenderWire(AstraForgeEngine engine, Mat4 proj, Mat4 view)
        {
            var sel = engine.selected;
            if (sel == null || sel == engine.floor || !sel.visible) return;
            var model = new Mat4(); model.SetTRS(sel.position, sel.rotation, sel.scale);
            var mvp = Mvp(proj, view, model);
            var mesh = GetMesh(sel.meshType);
            _wireProg.Use();
            _wireProg.SetMatrix4("u_MVP", mvp.m);
            _wireProg.SetVec3("u_WireColor", 1.0f, 0.85f, 0.1f);
            mesh.Bind();
            GL.BindBuffer(BufferTarget.ElementArrayBuffer, mesh.WireIbo);
            GL.DrawElements(PrimitiveType.Lines, mesh.WireIndexCount, DrawElementsType.UnsignedShort, 0);
            _drawCalls++;
            // restore triangle IBO for next time this VAO is bound
            GL.BindBuffer(BufferTarget.ElementArrayBuffer, mesh.Ibo);
        }

        // ------------------------------------------------------------------
        // New GameObject/Component scene rendering (Slice 6)
        // ------------------------------------------------------------------
        private void RenderComponentScene(AstraForgeEngine engine, Mat4 proj, Mat4 view, Mat4 vp)
        {
            var cam = engine.camera;
            _pbrProg.Use();
            _sinkProg = _pbrProg;
            _pbrProg.SetVec3("u_CamPos", cam.position.x, cam.position.y, cam.position.z);
            _pbrProg.SetVec3("u_SunDir", engine.sunDir.x, engine.sunDir.y, engine.sunDir.z);
            _pbrProg.SetFloat("u_FloorY", engine.physics.floorY);
            _pbrProg.SetFloat("u_Time", engine.elapsedSec);
            _pbrProg.SetInt("u_BuoyancyWaterEnabled", engine.physics.buoyancyEnabled ? 1 : 0);
            _pbrProg.SetFloat("u_WaterLevelY", engine.physics.waterLevelY);
            engine.techRegistry.ApplyUniformsAll(this, engine);

            var identity = new Mat4();
            foreach (var root in engine.scene.roots)
                DrawGameObject(engine, root, proj, view, identity);

            _sinkProg = null;

            if (engine.selectedGO != null)
                RenderWireGO(engine, engine.selectedGO, proj, view);
        }

        private void DrawGameObject(AstraForgeEngine engine, GameObject go, Mat4 proj, Mat4 view, Mat4 parentModel)
        {
            var t = go.transform;
            if (t == null) return;
            var local = new Mat4();
            local.SetTRS(t.localPosition, t.localRotation, t.localScale);
            var model = Mat4.Multiply(parentModel, local, new Mat4());

            if (go.activeInHierarchy)
            {
                var mf = go.GetComponent<MeshFilter>();
                var mr = go.GetComponent<MeshRenderer>();
                if (mf != null && mr != null)
                {
                    var mesh = GetMesh(mf.meshType);
                    mesh.Bind();
                    var mvp = Mvp(proj, view, model);
                    _pbrProg.SetMatrix4("u_Model", model.m);
                    _pbrProg.SetMatrix4("u_MVP", mvp.m);
                    SetMaterial(_pbrProg, mr.material ?? Materials.Presets[0]);
                    _pbrProg.SetInt("u_CurrentEntityId", -1);
                    GL.BindBuffer(BufferTarget.ElementArrayBuffer, mesh.Ibo);
                    GL.DrawElements(PrimitiveType.Triangles, mesh.IndexCount, DrawElementsType.UnsignedShort, 0);
                    _drawCalls++; _triangles += mesh.IndexCount / 3;
                }
            }
            foreach (var c in go.children) DrawGameObject(engine, c, proj, view, model);
        }

        private void RenderWireGO(AstraForgeEngine engine, GameObject go, Mat4 proj, Mat4 view)
        {
            var t = go.transform;
            if (t == null) return;
            var mf = go.GetComponent<MeshFilter>();
            if (mf == null) return;
            var model = new Mat4();
            model.SetTRS(t.GetWorldPosition(), t.localRotation, t.localScale);
            var mvp = Mvp(proj, view, model);
            var mesh = GetMesh(mf.meshType);
            _wireProg.Use();
            _wireProg.SetMatrix4("u_MVP", mvp.m);
            _wireProg.SetVec3("u_WireColor", 1.0f, 0.85f, 0.1f);
            mesh.Bind();
            GL.BindBuffer(BufferTarget.ElementArrayBuffer, mesh.WireIbo);
            GL.DrawElements(PrimitiveType.Lines, mesh.WireIndexCount, DrawElementsType.UnsignedShort, 0);
            _drawCalls++;
        }

        // ------------------------------------------------------------------
        // Ground grid + XYZ axes
        // ------------------------------------------------------------------
        private void RenderGizmos(AstraForgeEngine engine, Mat4 vp)
        {
            EnsureGizmos();
            var cam = engine.camera;
            _gridProg.Use();
            _gridProg.SetMatrix4("u_MVP", vp.m);
            _gridProg.SetVec3("u_CamPos", cam.position.x, cam.position.y, cam.position.z);
            _gridProg.SetFloat("u_Opacity", 0.5f);
            GL.BindVertexArray(_gridVao);
            GL.Enable(EnableCap.Blend);
            GL.BlendFunc(BlendingFactor.SrcAlpha, BlendingFactor.OneMinusSrcAlpha);
            GL.DepthMask(false);
            GL.DrawArrays(PrimitiveType.Lines, 0, _gridVertCount);
            _drawCalls++;
            GL.DepthMask(true);
            GL.Disable(EnableCap.Blend);
            GL.BindVertexArray(0);
        }

        private void EnsureGizmos()
        {
            if (_gridVao != 0) return;
            const int EXT = 22;
            const float Y = 0f;
            var v = new List<float>();
            void Line(float x1, float y1, float z1, float x2, float y2, float z2, float r, float g, float b)
            {
                v.Add(x1); v.Add(y1); v.Add(z1); v.Add(r); v.Add(g); v.Add(b);
                v.Add(x2); v.Add(y2); v.Add(z2); v.Add(r); v.Add(g); v.Add(b);
            }
            for (int i = -EXT; i <= EXT; i++)
            {
                bool major = (i % 5 == 0);
                float r = major ? 0.55f : 0.30f, g = major ? 0.62f : 0.34f, b = major ? 0.78f : 0.42f;
                Line(-EXT, Y, i, EXT, Y, i, r, g, b);
                Line(i, Y, -EXT, i, Y, EXT, r, g, b);
            }
            // XYZ axes from origin
            Line(0, Y, 0, EXT, Y, 0, 0.90f, 0.25f, 0.25f);      // X - red
            Line(0, Y, 0, 0, Y, EXT, 0.30f, 0.55f, 0.95f);      // Z - blue
            Line(0, Y, 0, 0, Y + EXT, 0, 0.35f, 0.85f, 0.35f);  // Y - green
            _gridVertCount = v.Count / 6;

            _gridVao = GL.GenVertexArray();
            _gridVbo = GL.GenBuffer();
            GL.BindVertexArray(_gridVao);
            GL.BindBuffer(BufferTarget.ArrayBuffer, _gridVbo);
            GL.BufferData(BufferTarget.ArrayBuffer, v.Count * 4, v.ToArray(), BufferUsageHint.StaticDraw);
            GL.EnableVertexAttribArray(0);
            GL.VertexAttribPointer(0, 3, VertexAttribPointerType.Float, false, 24, 0);
            GL.EnableVertexAttribArray(1);
            GL.VertexAttribPointer(1, 3, VertexAttribPointerType.Float, false, 24, 12);
            GL.BindVertexArray(0);
        }

        // ------------------------------------------------------------------
        // Object-name labels (screen-space GDI overlay)
        // ------------------------------------------------------------------
        private void RenderLabels(AstraForgeEngine engine, int w, int h)
        {
            if (_labelFont == null || w < 2 || h < 2) return;
            var vp = Vp(engine.camera.proj, engine.camera.view);
            EnsureLabelResources(w, h);

            _labelG.Clear(Color.Transparent);
            using var shadow = new SolidBrush(Color.FromArgb(170, 0, 0, 0));
            using var white = new SolidBrush(Color.White);
            using var selBrush = new SolidBrush(Color.FromArgb(255, 255, 214, 80));

            var list = new List<Entity3D>(engine.entities.Count + 8);
            if (engine.hero != null && engine.hero.visible) list.Add(engine.hero);
            foreach (var e in engine.entities) if (e.visible && e != engine.floor) list.Add(e);
            foreach (var s in engine.satellites) if (s.visible) list.Add(s);

            float[] m = vp.m;
            foreach (var e in list)
            {
                float maxS = Math.Max(e.scale.x, Math.Max(e.scale.y, e.scale.z));
                float oy = maxS * 0.5f + 0.6f;
                float wx = e.position.x, wy = e.position.y + oy, wz = e.position.z;
                float cw = m[3] * wx + m[7] * wy + m[11] * wz + m[15];
                if (cw <= 0.001f) continue;
                float cx = m[0] * wx + m[4] * wy + m[8] * wz + m[12];
                float cy = m[1] * wx + m[5] * wy + m[9] * wz + m[13];
                float ndcx = cx / cw, ndcy = cy / cw;
                if (ndcx < -1.1f || ndcx > 1.1f || ndcy < -1.1f || ndcy > 1.1f) continue;
                int sx = (int)((ndcx * 0.5f + 0.5f) * w);
                int sy = (int)((1.0f - (ndcy * 0.5f + 0.5f)) * h);
                string name = string.IsNullOrEmpty(e.name) ? ("#" + e.id) : e.name;
                var size = _labelG.MeasureString(name, _labelFont);
                int px = sx - (int)(size.Width / 2);
                int py = sy - (int)(size.Height / 2);
                var brush = (e == engine.selected) ? selBrush : white;
                _labelG.DrawString(name, _labelFont, shadow, px + 1, py + 1);
                _labelG.DrawString(name, _labelFont, brush, px, py);
            }

            var bd = _labelBmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
            GL.BindTexture(TextureTarget.Texture2D, _labelTex);
            GL.TexSubImage2D(TextureTarget.Texture2D, 0, 0, 0, w, h, OpenTK.Graphics.OpenGL.PixelFormat.Bgra, PixelType.UnsignedByte, bd.Scan0);
            _labelBmp.UnlockBits(bd);

            GL.BindFramebuffer(FramebufferTarget.Framebuffer, 0);
            GL.Viewport(0, 0, w, h);
            GL.Disable(EnableCap.DepthTest);
            GL.Enable(EnableCap.Blend);
            GL.BlendFunc(BlendingFactor.SrcAlpha, BlendingFactor.OneMinusSrcAlpha);
            _labelProg.Use();
            _labelProg.SetTexture("u_LabelTex", 0, _labelTex);
            GL.BindVertexArray(_emptyVao);
            GL.DrawArrays(PrimitiveType.Triangles, 0, 3);
            GL.Disable(EnableCap.Blend);
        }

        private void EnsureLabelResources(int w, int h)
        {
            if (_labelTex == 0) _labelTex = GL.GenTexture();
            if (_labelBmp == null || _labelW != w || _labelH != h)
            {
                if (_labelBmp != null) { _labelG.Dispose(); _labelBmp.Dispose(); }
                _labelW = w; _labelH = h;
                _labelBmp = new Bitmap(w, h, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
                _labelG = Graphics.FromImage(_labelBmp);
                _labelG.TextRenderingHint = TextRenderingHint.AntiAlias;
                GL.BindTexture(TextureTarget.Texture2D, _labelTex);
                GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba8, w, h, 0, OpenTK.Graphics.OpenGL.PixelFormat.Rgba, PixelType.UnsignedByte, IntPtr.Zero);
                GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
                GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
                GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
                GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
            }
        }
    }
}
