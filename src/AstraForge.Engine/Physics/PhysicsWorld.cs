using System;
using System.Collections.Generic;
using System.Diagnostics;
using AstraForge.Engine.Math;

namespace AstraForge.Engine.Physics
{
    /// <summary>Shape-accurate, spatial-hashed 3D physics world. Port of physicsWorld.js PhysicsWorld.</summary>
    public class PhysicsWorld
    {
        public System.Collections.Generic.List<RigidBody> bodies = new();
        public System.Collections.Generic.List<StaticBoxCollider> staticColliders = new();
        public System.Collections.Generic.List<SpringJoint> joints = new();
        public SoftBodyCloth cloth;

        public Vec3 gravity = new Vec3(0, -9.81f, 0);
        public bool gravityEnabled = false;
        public bool buoyancyEnabled = false;
        public bool vortexEnabled = false;
        public float waterLevelY = -0.32f;
        public float floorY = -1.15f;
        public float arenaBounds = 7.5f;
        public int subSteps = 2;
        public bool sleepOptimizationEnabled = true;

        public float lastStepMs = 0;
        public int activeCount = 0;
        public int sleepingCount = 0;

        private const int GRID_DIM = 16;
        private const int GRID_CELLS = GRID_DIM * GRID_DIM;
        private const float CELL_SIZE = 1.25f;
        private const float GRID_HALF = (GRID_DIM * CELL_SIZE) * 0.5f;

        private int[] _cellHeads = new int[GRID_CELLS];
        private int[] _nodeBodyIdx = new int[1024];
        private int[] _nodeNext = new int[1024];
        private int[] _pairStamp = new int[64 * 64];
        private int _stampId = 1;

        private Vec3 _tmpClosest = new Vec3();
        private Vec3 _tmpNormal = new Vec3();
        private Vec3 _tmpR1 = new Vec3();
        private Vec3 _tmpR2 = new Vec3();
        private Quat _tmpSpinQ = new Quat();

        public PhysicsWorld()
        {
            cloth = new SoftBodyCloth();
        }

        public float SampleWaveHeight(float x, float z, float timeSec)
        {
            float w1 = MathF.Sin(x * 1.85f + z * 1.35f + timeSec * 2.25f) * 0.042f;
            float w2 = MathF.Cos(-x * 1.25f + z * 2.20f - timeSec * 1.80f) * 0.032f;
            float rad = MathF.Sqrt(x * x + z * z);
            float w3 = MathF.Sin(rad * 4.20f - timeSec * 3.40f) * 0.020f * MathF.Exp(-rad * 0.22f);
            return waterLevelY + w1 + w2 + w3;
        }

        public void WakeAll()
        {
            for (int i = 0; i < bodies.Count; i++) bodies[i].WakeUp();
        }

        public void TriggerExplosion(Vec3 epicenter = null, float force = 9.2f, float radius = 6.8f)
        {
            Vec3 ep = epicenter ?? new Vec3(0, -0.8f, 0);
            for (int i = 0; i < bodies.Count; i++)
            {
                RigidBody b = bodies[i];
                if (b.invMass <= 0) continue;
                float dx = b.position.x - ep.x;
                float dy = b.position.y - ep.y + 0.45f;
                float dz = b.position.z - ep.z;
                float dist = MathF.Sqrt(dx * dx + dy * dy + dz * dz);
                if (dist < 0.05f) { dx = 0.2f; dy = 1.0f; dz = -0.15f; dist = 1.03f; }
                if (dist < radius)
                {
                    float atten = ((1.0f - (dist / radius) * 0.7f) * force * MathF.Max(0.8f, b.mass * 0.45f)) / dist;
                    b.ApplyImpulse(new Vec3(dx * atten, dy * atten, dz * atten));
                    b.angularVelocity.AddScaled(new Vec3(3.2f, -4.4f, 2.7f), 1.0f);
                }
            }
        }

        public void Step(float dt, float timeSec)
        {
            long t0 = Stopwatch.GetTimestamp();
            float clamped = MathF.Min(dt, 0.033f);
            int bodyCount = bodies.Count;
            int steps = bodyCount > 28 ? 2 : System.Math.Max(1, subSteps);
            float h = clamped / steps;

            for (int s = 0; s < steps; s++)
            {
                for (int j = 0; j < joints.Count; j++) joints[j].Solve(h);

                for (int i = 0; i < bodyCount; i++)
                {
                    RigidBody b = bodies[i];
                    if (b.isStatic || b.isKinematic)
                    {
                        b.UpdateAxesAndAABB();
                        continue;
                    }
                    if (sleepOptimizationEnabled && b.isSleeping) continue;

                    if (gravityEnabled) b.linearVelocity.AddScaled(gravity, h);

                    if (vortexEnabled)
                    {
                        float rx = -b.position.x, rz = -b.position.z;
                        float dist = MathF.Sqrt(rx * rx + rz * rz);
                        if (dist > 0.05f && dist < 7.0f)
                        {
                            float tx = -rz / dist, tz = rx / dist;
                            b.linearVelocity.x += (tx * 7.2f + (rx / dist) * 2.2f) * h;
                            b.linearVelocity.z += (tz * 7.2f + (rz / dist) * 2.2f) * h;
                        }
                    }

                    if (buoyancyEnabled)
                    {
                        float surfaceY = SampleWaveHeight(b.position.x, b.position.z, timeSec);
                        float bottomExt = b.SupportExtentAlong(0, -1, 0);
                        float topExt = b.SupportExtentAlong(0, 1, 0);
                        float totalH = MathF.Max(0.15f, bottomExt + topExt);
                        float bottomY = b.position.y - bottomExt;

                        if (bottomY < surfaceY)
                        {
                            float subFrac = MathF.Max(0, MathF.Min(1, (surfaceY - bottomY) / totalH));
                            float buoyantForceY = b.displacedWaterMassKg * 9.81f * subFrac;
                            b.forceAccum.y += buoyantForceY;

                            float waterLinDrag = MathF.Max(0.75f, 1.0f - 2.6f * subFrac * h);
                            float waterAngDrag = MathF.Max(0.70f, 1.0f - 3.4f * subFrac * h);
                            b.linearVelocity.x *= waterLinDrag;
                            b.linearVelocity.y *= MathF.Max(0.72f, 1.0f - 3.2f * subFrac * h);
                            b.linearVelocity.z *= waterLinDrag;
                            b.angularVelocity.x *= waterAngDrag;
                            b.angularVelocity.y *= waterAngDrag;
                            b.angularVelocity.z *= waterAngDrag;

                            if (b.mass <= b.displacedWaterMassKg && subFrac > 0.15f)
                            {
                                b.forceAccum.x += MathF.Cos(b.position.z * 1.4f + timeSec * 1.9f) * 0.45f * b.displacedWaterMassKg * subFrac;
                                b.forceAccum.z += MathF.Sin(b.position.x * 1.4f - timeSec * 1.6f) * 0.45f * b.displacedWaterMassKg * subFrac;
                            }
                        }
                    }

                    b.linearVelocity.AddScaled(b.forceAccum, b.invMass * h);
                    b.angularVelocity.x += b.torqueAccum.x * b.invInertia.x * h;
                    b.angularVelocity.y += b.torqueAccum.y * b.invInertia.y * h;
                    b.angularVelocity.z += b.torqueAccum.z * b.invInertia.z * h;

                    float linDamp = MathF.Max(0, 1.0f - b.linearDamping * h);
                    float angDamp = MathF.Max(0, 1.0f - b.angularDamping * h);
                    b.linearVelocity.x *= linDamp; b.linearVelocity.y *= linDamp; b.linearVelocity.z *= linDamp;
                    b.angularVelocity.x *= angDamp; b.angularVelocity.y *= angDamp; b.angularVelocity.z *= angDamp;

                    b.position.AddScaled(b.linearVelocity, h);

                    float wx = b.angularVelocity.x, wy = b.angularVelocity.y, wz = b.angularVelocity.z;
                    float wMag = MathF.Sqrt(wx * wx + wy * wy + wz * wz);
                    if (wMag > 1e-5f)
                    {
                        _tmpSpinQ.SetAxisAngle(wx / wMag, wy / wMag, wz / wMag, wMag * h);
                        b.rotation.MulLeft(_tmpSpinQ);
                    }

                    b.forceAccum.Set(0, 0, 0);
                    b.torqueAccum.Set(0, 0, 0);
                    b.UpdateAxesAndAABB();

                    _solveFloorAndWalls(b, h);
                    _solveStaticColliders(b, h);
                }

                _solveDynamicGridBroadphase(bodyCount);
            }

            cloth.Step(clamped, timeSec);

            activeCount = 0;
            sleepingCount = 0;
            for (int i = 0; i < bodies.Count; i++)
            {
                RigidBody b = bodies[i];
                if (b.isStatic || b.isKinematic) continue;
                float v2 = b.linearVelocity.LengthSq();
                float w2 = b.angularVelocity.LengthSq();
                if (sleepOptimizationEnabled && !vortexEnabled && !buoyancyEnabled && v2 < 0.0022f && w2 < 0.008f)
                {
                    b.sleepTimer += clamped;
                    if (b.sleepTimer > 0.65f)
                    {
                        b.isSleeping = true;
                        b.linearVelocity.Set(0, 0, 0);
                        b.angularVelocity.Set(0, 0, 0);
                    }
                }
                else
                {
                    b.sleepTimer = 0;
                    b.isSleeping = false;
                }
                if (b.isSleeping) sleepingCount++;
                else activeCount++;
            }

            long t1 = Stopwatch.GetTimestamp();
            lastStepMs = (float)((t1 - t0) / (double)Stopwatch.Frequency * 1000.0);
        }

        private void _solveFloorAndWalls(RigidBody b, float dt)
        {
            float extDown = b.SupportExtentAlong(0, -1, 0);
            float minBottom = b.position.y - extDown;
            if (minBottom < floorY)
            {
                b.position.y += (floorY - minBottom);
                b.ComputeContactOffset(0, -1, 0, _tmpR1);
                _applySurfaceImpulse(b, 0, 1, 0, _tmpR1, b.restitution, b.dynamicFriction, dt);
                b.UpdateAxesAndAABB();
            }

            float bound = arenaBounds;
            float extPosX = b.SupportExtentAlong(1, 0, 0);
            if (b.position.x + extPosX > bound) { b.position.x = bound - extPosX; if (b.linearVelocity.x > 0) b.linearVelocity.x = -b.linearVelocity.x * b.restitution; }
            float extNegX = b.SupportExtentAlong(-1, 0, 0);
            if (b.position.x - extNegX < -bound) { b.position.x = -bound + extNegX; if (b.linearVelocity.x < 0) b.linearVelocity.x = -b.linearVelocity.x * b.restitution; }
            float extPosZ = b.SupportExtentAlong(0, 0, 1);
            if (b.position.z + extPosZ > bound) { b.position.z = bound - extPosZ; if (b.linearVelocity.z > 0) b.linearVelocity.z = -b.linearVelocity.z * b.restitution; }
            float extNegZ = b.SupportExtentAlong(0, 0, -1);
            if (b.position.z - extNegZ < -bound) { b.position.z = -bound + extNegZ; if (b.linearVelocity.z < 0) b.linearVelocity.z = -b.linearVelocity.z * b.restitution; }
        }

        private void _solveStaticColliders(RigidBody b, float dt)
        {
            int scCount = staticColliders.Count;
            for (int i = 0; i < scCount; i++)
            {
                StaticBoxCollider sc = staticColliders[i];
                if (b.aabbMaxX < sc.minX || b.aabbMinX > sc.maxX ||
                    b.aabbMaxY < sc.minY || b.aabbMinY > sc.maxY ||
                    b.aabbMaxZ < sc.minZ || b.aabbMinZ > sc.maxZ) continue;

                float signedDist = sc.ClosestPointAndNormal(b.position.x, b.position.y, b.position.z, _tmpClosest, _tmpNormal);
                float nx = _tmpNormal.x, ny = _tmpNormal.y, nz = _tmpNormal.z;
                float supportR = b.SupportExtentAlong(-nx, -ny, -nz);
                float pen = supportR - signedDist;
                if (pen > 0)
                {
                    b.position.x += nx * pen;
                    b.position.y += ny * pen;
                    b.position.z += nz * pen;
                    b.ComputeContactOffset(-nx, -ny, -nz, _tmpR1);
                    _applySurfaceImpulse(b, nx, ny, nz, _tmpR1, MathF.Min(b.restitution, sc.restitution), MathF.Max(b.dynamicFriction, sc.friction), dt);
                    b.UpdateAxesAndAABB();
                }
            }
        }

        private void _applySurfaceImpulse(RigidBody b, float nx, float ny, float nz, Vec3 r, float rest, float fric, float dt)
        {
            float vcx = b.linearVelocity.x + (b.angularVelocity.y * r.z - b.angularVelocity.z * r.y);
            float vcy = b.linearVelocity.y + (b.angularVelocity.z * r.x - b.angularVelocity.x * r.z);
            float vcz = b.linearVelocity.z + (b.angularVelocity.x * r.y - b.angularVelocity.y * r.x);

            float vn = vcx * nx + vcy * ny + vcz * nz;
            if (vn >= 0) return;

            float rxnX = r.y * nz - r.z * ny;
            float rxnY = r.z * nx - r.x * nz;
            float rxnZ = r.x * ny - r.y * nx;
            float angTerm = rxnX * rxnX * b.invInertia.x + rxnY * rxnY * b.invInertia.y + rxnZ * rxnZ * b.invInertia.z;
            float effMass = b.invMass + angTerm;
            if (effMass <= 1e-6f) return;

            float bounce = -vn > 0.72f ? rest : 0;
            float jn = -(1.0f + bounce) * vn / effMass;

            b.linearVelocity.x += nx * jn * b.invMass;
            b.linearVelocity.y += ny * jn * b.invMass;
            b.linearVelocity.z += nz * jn * b.invMass;

            b.angularVelocity.x += rxnX * jn * b.invInertia.x * 0.55f;
            b.angularVelocity.y += rxnY * jn * b.invInertia.y * 0.55f;
            b.angularVelocity.z += rxnZ * jn * b.invInertia.z * 0.55f;

            float tx = vcx - nx * vn, ty = vcy - ny * vn, tz = vcz - nz * vn;
            float tLen = MathF.Sqrt(tx * tx + ty * ty + tz * tz);
            if (tLen > 1e-4f)
            {
                tx /= tLen; ty /= tLen; tz /= tLen;
                float jt = -tLen / effMass;
                float maxF = jn * fric;
                jt = MathF.Max(-maxF, MathF.Min(maxF, jt));
                b.linearVelocity.x += tx * jt * b.invMass;
                b.linearVelocity.y += ty * jt * b.invMass;
                b.linearVelocity.z += tz * jt * b.invMass;

                float rxtX = r.y * tz - r.z * ty;
                float rxtY = r.z * tx - r.x * tz;
                float rxtZ = r.x * ty - r.y * tx;
                b.angularVelocity.x += rxtX * jt * b.invInertia.x * 0.65f;
                b.angularVelocity.y += rxtY * jt * b.invInertia.y * 0.65f;
                b.angularVelocity.z += rxtZ * jt * b.invInertia.z * 0.65f;
            }

            if (ny > 0.85f && MathF.Abs(vn) < 1.2f)
            {
                if (b.shapeType == 0)
                {
                    Vec3 bestAx = b.axisY; float bestDot = MathF.Abs(b.axisY.y); float sign = b.axisY.y >= 0 ? 1 : -1;
                    if (MathF.Abs(b.axisX.y) > bestDot) { bestDot = MathF.Abs(b.axisX.y); bestAx = b.axisX; sign = b.axisX.y >= 0 ? 1 : -1; }
                    if (MathF.Abs(b.axisZ.y) > bestDot) { bestDot = MathF.Abs(b.axisZ.y); bestAx = b.axisZ; sign = b.axisZ.y >= 0 ? 1 : -1; }
                    if (bestDot > 0.84f && bestDot < 0.9999f)
                    {
                        b.angularVelocity.x += (-bestAx.z * sign) * 9.0f * dt;
                        b.angularVelocity.z += (bestAx.x * sign) * 9.0f * dt;
                    }
                }
                else if (b.shapeType == 2 || b.shapeType == 3)
                {
                    float ay = b.axisY.y;
                    if (MathF.Abs(ay) > 0.84f && MathF.Abs(ay) < 0.9999f)
                    {
                        float sign = ay >= 0 ? 1 : -1;
                        b.angularVelocity.x += (-b.axisY.z * sign) * 8.5f * dt;
                        b.angularVelocity.z += (b.axisY.x * sign) * 8.5f * dt;
                    }
                }
                else if (b.shapeType == 5 && b.axisY.y > 0.80f && b.axisY.y < 0.9999f)
                {
                    b.angularVelocity.x += (-b.axisY.z) * 8.5f * dt;
                    b.angularVelocity.z += (b.axisY.x) * 8.5f * dt;
                }
                b.angularVelocity.x *= 0.93f;
                b.angularVelocity.y *= 0.93f;
                b.angularVelocity.z *= 0.93f;
            }
        }

        private void _solveDynamicGridBroadphase(int n)
        {
            if (n <= 1) return;
            for (int i = 0; i < GRID_CELLS; i++) _cellHeads[i] = -1;
            int nodePtr = 0;

            for (int i = 0; i < n; i++)
            {
                RigidBody b = bodies[i];
                int minCX = System.Math.Max(0, System.Math.Min(GRID_DIM - 1, (int)(((b.aabbMinX + GRID_HALF) / CELL_SIZE))));
                int maxCX = System.Math.Max(0, System.Math.Min(GRID_DIM - 1, (int)(((b.aabbMaxX + GRID_HALF) / CELL_SIZE))));
                int minCZ = System.Math.Max(0, System.Math.Min(GRID_DIM - 1, (int)(((b.aabbMinZ + GRID_HALF) / CELL_SIZE))));
                int maxCZ = System.Math.Max(0, System.Math.Min(GRID_DIM - 1, (int)(((b.aabbMaxZ + GRID_HALF) / CELL_SIZE))));

                for (int cz = minCZ; cz <= maxCZ; cz++)
                {
                    int rowOff = cz * GRID_DIM;
                    for (int cx = minCX; cx <= maxCX; cx++)
                    {
                        if (nodePtr >= _nodeBodyIdx.Length) break;
                        int cell = rowOff + cx;
                        _nodeBodyIdx[nodePtr] = i;
                        _nodeNext[nodePtr] = _cellHeads[cell];
                        _cellHeads[cell] = nodePtr++;
                    }
                }
            }

            _stampId++;
            if (_stampId > 100000000) { for (int i = 0; i < _pairStamp.Length; i++) _pairStamp[i] = 0; _stampId = 1; }
            int maxTrack = System.Math.Min(n, 64);

            for (int cell = 0; cell < GRID_CELLS; cell++)
            {
                for (int pA = _cellHeads[cell]; pA != -1; pA = _nodeNext[pA])
                {
                    int i = _nodeBodyIdx[pA];
                    RigidBody a = bodies[i];
                    for (int pB = _nodeNext[pA]; pB != -1; pB = _nodeNext[pB])
                    {
                        int j = _nodeBodyIdx[pB];
                        int lo = System.Math.Min(i, j), hi = System.Math.Max(i, j);
                        if (hi < maxTrack)
                        {
                            int pKey = lo * 64 + hi;
                            if (_pairStamp[pKey] == _stampId) continue;
                            _pairStamp[pKey] = _stampId;
                        }
                        RigidBody b = bodies[j];
                        if ((a.invMass <= 0 && b.invMass <= 0) ||
                            (sleepOptimizationEnabled && a.isSleeping && b.isSleeping)) continue;
                        if (a.aabbMaxX < b.aabbMinX || a.aabbMinX > b.aabbMaxX ||
                            a.aabbMaxY < b.aabbMinY || a.aabbMinY > b.aabbMaxY ||
                            a.aabbMaxZ < b.aabbMinZ || a.aabbMinZ > b.aabbMaxZ) continue;
                        _solveShapePair(a, b);
                    }
                }
            }
        }

        private void _solveShapePair(RigidBody a, RigidBody b)
        {
            float nx = b.position.x - a.position.x;
            float ny = b.position.y - a.position.y;
            float nz = b.position.z - a.position.z;
            float dist = MathF.Sqrt(nx * nx + ny * ny + nz * nz);
            if (dist < 1e-4f) { nx = 0; ny = 1; nz = 0; dist = 1e-4f; }
            else { nx /= dist; ny /= dist; nz /= dist; }

            if (a.shapeType == 0)
            {
                float lx = nx * a.axisX.x + ny * a.axisX.y + nz * a.axisX.z;
                float ly = nx * a.axisY.x + ny * a.axisY.y + nz * a.axisY.z;
                float lz = nx * a.axisZ.x + ny * a.axisZ.y + nz * a.axisZ.z;
                float ax = MathF.Abs(lx), ay = MathF.Abs(ly), az = MathF.Abs(lz);
                if (ax > ay && ax > az && ax > 0.72f) { float s = lx >= 0 ? 1 : -1; nx = a.axisX.x * s; ny = a.axisX.y * s; nz = a.axisX.z * s; }
                else if (ay > ax && ay > az && ay > 0.72f) { float s = ly >= 0 ? 1 : -1; nx = a.axisY.x * s; ny = a.axisY.y * s; nz = a.axisY.z * s; }
                else if (az > 0.72f) { float s = lz >= 0 ? 1 : -1; nx = a.axisZ.x * s; ny = a.axisZ.y * s; nz = a.axisZ.z * s; }
            }

            float projDist = (b.position.x - a.position.x) * nx + (b.position.y - a.position.y) * ny + (b.position.z - a.position.z) * nz;
            float ra = a.SupportExtentAlong(nx, ny, nz);
            float rb = b.SupportExtentAlong(-nx, -ny, -nz);
            float pen = (ra + rb) - projDist;
            if (pen <= 0) return;

            a.WakeUp();
            b.WakeUp();
            float totalInvMass = a.invMass + b.invMass;
            if (totalInvMass <= 0) return;

            float corr = (MathF.Max(pen - 0.003f, 0) / totalInvMass) * 0.82f;
            a.position.x -= nx * corr * a.invMass;
            a.position.y -= ny * corr * a.invMass;
            a.position.z -= nz * corr * a.invMass;
            b.position.x += nx * corr * b.invMass;
            b.position.y += ny * corr * b.invMass;
            b.position.z += nz * corr * b.invMass;

            a.ComputeContactOffset(nx, ny, nz, _tmpR1);
            b.ComputeContactOffset(-nx, -ny, -nz, _tmpR2);

            float vaX = a.linearVelocity.x + (a.angularVelocity.y * _tmpR1.z - a.angularVelocity.z * _tmpR1.y);
            float vaY = a.linearVelocity.y + (a.angularVelocity.z * _tmpR1.x - a.angularVelocity.x * _tmpR1.z);
            float vaZ = a.linearVelocity.z + (a.angularVelocity.x * _tmpR1.y - a.angularVelocity.y * _tmpR1.x);

            float vbX = b.linearVelocity.x + (b.angularVelocity.y * _tmpR2.z - b.angularVelocity.z * _tmpR2.y);
            float vbY = b.linearVelocity.y + (b.angularVelocity.z * _tmpR2.x - b.angularVelocity.x * _tmpR2.z);
            float vbZ = b.linearVelocity.z + (b.angularVelocity.x * _tmpR2.y - b.angularVelocity.y * _tmpR2.x);

            float rvx = vbX - vaX, rvy = vbY - vaY, rvz = vbZ - vaZ;
            float velAlongN = rvx * nx + rvy * ny + rvz * nz;
            if (velAlongN > 0) return;

            float e = -velAlongN > 0.65f ? MathF.Min(a.restitution, b.restitution) : 0;
            float jImp = -(1.0f + e) * velAlongN / totalInvMass;

            float ix = nx * jImp, iy = ny * jImp, iz = nz * jImp;
            a.linearVelocity.x -= ix * a.invMass;
            a.linearVelocity.y -= iy * a.invMass;
            a.linearVelocity.z -= iz * a.invMass;
            b.linearVelocity.x += ix * b.invMass;
            b.linearVelocity.y += iy * b.invMass;
            b.linearVelocity.z += iz * b.invMass;

            a.angularVelocity.x -= (_tmpR1.y * iz - _tmpR1.z * iy) * a.invInertia.x * 0.45f;
            a.angularVelocity.y -= (_tmpR1.z * ix - _tmpR1.x * iz) * a.invInertia.y * 0.45f;
            a.angularVelocity.z -= (_tmpR1.x * iy - _tmpR1.y * ix) * a.invInertia.z * 0.45f;

            b.angularVelocity.x += (_tmpR2.y * iz - _tmpR2.z * iy) * b.invInertia.x * 0.45f;
            b.angularVelocity.y += (_tmpR2.z * ix - _tmpR2.x * iz) * b.invInertia.y * 0.45f;
            b.angularVelocity.z += (_tmpR2.x * iy - _tmpR2.y * ix) * b.invInertia.z * 0.45f;

            a.UpdateAxesAndAABB();
            b.UpdateAxesAndAABB();
        }
    }
}
