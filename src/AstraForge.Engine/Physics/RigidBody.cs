using System;
using AstraForge.Engine.Math;

namespace AstraForge.Engine.Physics
{
    public class RigidBody
    {
        public int id;
        public int shapeType = 0;
        public float scale = 1.0f;
        public bool isKinematic = false;
        public bool isStatic = false;
        public bool isSleeping = false;
        public float sleepTimer = 0;

        public Vec3 position = new Vec3();
        public Quat rotation = new Quat();
        public Vec3 linearVelocity = new Vec3();
        public Vec3 angularVelocity = new Vec3();
        public Vec3 forceAccum = new Vec3();
        public Vec3 torqueAccum = new Vec3();

        public float restitution = 0.54f;
        public float dynamicFriction = 0.42f;
        public float linearDamping = 0.04f;
        public float angularDamping = 0.12f;

        public Vec3 axisX = new Vec3(1, 0, 0);
        public Vec3 axisY = new Vec3(0, 1, 0);
        public Vec3 axisZ = new Vec3(0, 0, 1);

        public Vec3 halfExtents = new Vec3(0.62f, 0.62f, 0.62f);
        public float primRadius = 0.68f;
        public float primHalfHeight = 0.62f;
        public float torusTubeRadius = 0.22f;
        public float boundingRadius = 0.75f;
        public float displacedWaterMassKg = 5.0f;

        public float mass = 2.5f;
        public float invMass = 0f;
        public Vec3 invInertia = new Vec3(0, 0, 0);

        public float aabbMinX, aabbMaxX, aabbMinY, aabbMaxY, aabbMinZ, aabbMaxZ;

        public RigidBody(int id, int shapeType = 0, float massKg = 2.5f, float scale = 1.0f)
        {
            this.id = id;
            this.shapeType = shapeType;
            this.position = new Vec3();
            this.rotation = new Quat();
            this.linearVelocity = new Vec3();
            this.angularVelocity = new Vec3();
            this.forceAccum = new Vec3();
            this.torqueAccum = new Vec3();
            this.axisX = new Vec3(1, 0, 0);
            this.axisY = new Vec3(0, 1, 0);
            this.axisZ = new Vec3(0, 0, 1);
            this.halfExtents = new Vec3(0.62f, 0.62f, 0.62f);
            this.invInertia = new Vec3(0, 0, 0);
            ConfigureShapeAndMass(shapeType, massKg, scale);
        }

        public void ConfigureShapeAndMass(int shapeType, float massKg, float scale = 1.0f)
        {
            this.shapeType = shapeType;
            this.scale = MathF.Max(0.15f, scale);
            this.mass = MathF.Max(0.05f, massKg);
            float s = this.scale;

            if (shapeType == 0)
            {
                halfExtents.Set(0.62f * s, 0.62f * s, 0.62f * s);
                primRadius = 0.62f * s; primHalfHeight = 0.62f * s;
                boundingRadius = 1.074f * s;
                displacedWaterMassKg = Constants.NEUTRAL_WATER_MASS_KG * s * s * s;
            }
            else if (shapeType == 1)
            {
                primRadius = 0.68f * s; primHalfHeight = 0.68f * s;
                boundingRadius = 0.68f * s;
                displacedWaterMassKg = Constants.NEUTRAL_WATER_MASS_KG * 0.92f * s * s * s;
            }
            else if (shapeType == 2)
            {
                primRadius = 0.56f * s; primHalfHeight = 0.62f * s;
                boundingRadius = MathF.Sqrt(primRadius * primRadius + primHalfHeight * primHalfHeight);
                displacedWaterMassKg = Constants.NEUTRAL_WATER_MASS_KG * 0.88f * s * s * s;
            }
            else if (shapeType == 3)
            {
                primRadius = 0.54f * s; torusTubeRadius = 0.22f * s; primHalfHeight = 0.22f * s;
                boundingRadius = (0.54f + 0.22f) * s;
                displacedWaterMassKg = Constants.NEUTRAL_WATER_MASS_KG * 0.55f * s * s * s;
            }
            else if (shapeType == 4)
            {
                primRadius = 0.45f * s; primHalfHeight = 0.34f * s;
                boundingRadius = (0.45f + 0.34f) * s;
                displacedWaterMassKg = Constants.NEUTRAL_WATER_MASS_KG * 0.78f * s * s * s;
            }
            else
            {
                primRadius = 0.64f * s; primHalfHeight = 0.65f * s;
                boundingRadius = MathF.Sqrt(primRadius * primRadius + primHalfHeight * primHalfHeight);
                displacedWaterMassKg = Constants.NEUTRAL_WATER_MASS_KG * 0.62f * s * s * s;
            }

            if (isStatic || isKinematic || mass <= 1e-5f)
            {
                invMass = 0f;
                invInertia.Set(0, 0, 0);
            }
            else
            {
                invMass = 1.0f / mass;
                float r = MathF.Max(0.2f, boundingRadius * 0.72f);
                float I = 0.42f * mass * r * r;
                float invI = I > 1e-5f ? 1.0f / I : 1.0f;
                invInertia.Set(invI, invI, invI);
            }
            UpdateAxesAndAABB();
        }

        public void ConfigureMass(float mass, float scale) => ConfigureShapeAndMass(shapeType, mass, scale);

        public void SetWeightKg(float weightKg)
        {
            ConfigureShapeAndMass(shapeType, weightKg, scale);
            WakeUp();
        }

        public void SetKinematic(bool kin)
        {
            isKinematic = kin;
            if (kin)
            {
                invMass = 0f;
                invInertia.Set(0, 0, 0);
                linearVelocity.Set(0, 0, 0);
                angularVelocity.Set(0, 0, 0);
            }
            else
            {
                ConfigureShapeAndMass(shapeType, mass, scale);
            }
        }

        public void ResetMotionAt(float x, float y, float z)
        {
            position.Set(x, y, z);
            rotation.Identity();
            linearVelocity.Set(0, 0, 0);
            angularVelocity.Set(0, 0, 0);
            forceAccum.Set(0, 0, 0);
            torqueAccum.Set(0, 0, 0);
            WakeUp();
            UpdateAxesAndAABB();
        }

        public void UpdateAxesAndAABB()
        {
            float x = rotation.x, y = rotation.y, z = rotation.z, w = rotation.w;
            float x2 = x + x, y2 = y + y, z2 = z + z;
            float xx = x * x2, xy = x * y2, xz = x * z2;
            float yy = y * y2, yz = y * z2, zz = z * z2;
            float wx = w * x2, wy = w * y2, wz = w * z2;

            axisX.Set(1 - (yy + zz), xy + wz, xz - wy);
            axisY.Set(xy - wz, 1 - (xx + zz), yz + wx);
            axisZ.Set(xz + wy, yz - wx, 1 - (xx + yy));

            float ex = SupportExtentAlong(1, 0, 0);
            float ey = SupportExtentAlong(0, 1, 0);
            float ez = SupportExtentAlong(0, 0, 1);

            aabbMinX = position.x - ex; aabbMaxX = position.x + ex;
            aabbMinY = position.y - ey; aabbMaxY = position.y + ey;
            aabbMinZ = position.z - ez; aabbMaxZ = position.z + ez;
        }

        public float SupportExtentAlong(float dx, float dy, float dz)
        {
            if (shapeType == 1) return primRadius;
            float lx = dx * axisX.x + dy * axisX.y + dz * axisX.z;
            float ly = dx * axisY.x + dy * axisY.y + dz * axisY.z;
            float lz = dx * axisZ.x + dy * axisZ.y + dz * axisZ.z;

            if (shapeType == 0) return MathF.Abs(lx) * halfExtents.x + MathF.Abs(ly) * halfExtents.y + MathF.Abs(lz) * halfExtents.z;
            else if (shapeType == 2) return MathF.Abs(ly) * primHalfHeight + MathF.Sqrt(lx * lx + lz * lz) * primRadius;
            else if (shapeType == 3) return MathF.Sqrt(lx * lx + lz * lz) * primRadius + torusTubeRadius;
            else if (shapeType == 4) return MathF.Abs(ly) * primHalfHeight + primRadius;
            else
            {
                float radial = MathF.Sqrt(lx * lx + lz * lz);
                return MathF.Max(ly * primHalfHeight, -ly * primHalfHeight + radial * primRadius);
            }
        }

        public void ComputeContactOffset(float dx, float dy, float dz, Vec3 outOffset)
        {
            if (shapeType == 1)
            {
                outOffset.Set(dx * primRadius, dy * primRadius, dz * primRadius);
                return;
            }
            float lx = dx * axisX.x + dy * axisX.y + dz * axisX.z;
            float ly = dx * axisY.x + dy * axisY.y + dz * axisY.z;
            float lz = dx * axisZ.x + dy * axisZ.y + dz * axisZ.z;

            float sx = 0, sy = 0, sz = 0;
            float dzEps = 0.22f;
            if (shapeType == 0)
            {
                sx = MathF.Abs(lx) > dzEps ? (lx > 0 ? halfExtents.x : -halfExtents.x) : lx * halfExtents.x;
                sy = MathF.Abs(ly) > dzEps ? (ly > 0 ? halfExtents.y : -halfExtents.y) : ly * halfExtents.y;
                sz = MathF.Abs(lz) > dzEps ? (lz > 0 ? halfExtents.z : -halfExtents.z) : lz * halfExtents.z;
            }
            else if (shapeType == 2)
            {
                sy = MathF.Abs(ly) > dzEps ? (ly > 0 ? primHalfHeight : -primHalfHeight) : ly * primHalfHeight;
                float rLen = MathF.Sqrt(lx * lx + lz * lz);
                if (rLen > 0.20f) { sx = (lx / rLen) * primRadius; sz = (lz / rLen) * primRadius; }
            }
            else if (shapeType == 3)
            {
                float rLen = MathF.Sqrt(lx * lx + lz * lz);
                if (rLen > 0.16f) { sx = (lx / rLen) * primRadius; sz = (lz / rLen) * primRadius; }
                sx += lx * torusTubeRadius; sy += ly * torusTubeRadius; sz += lz * torusTubeRadius;
            }
            else if (shapeType == 4)
            {
                sy = MathF.Abs(ly) > 0.16f ? (ly > 0 ? primHalfHeight : -primHalfHeight) : 0;
                sx = lx * primRadius; sy += ly * primRadius; sz = lz * primRadius;
            }
            else
            {
                float rLen = MathF.Sqrt(lx * lx + lz * lz);
                if (ly * primHalfHeight >= -ly * primHalfHeight + rLen * primRadius) sy = primHalfHeight;
                else
                {
                    sy = -primHalfHeight;
                    if (rLen > 0.20f) { sx = (lx / rLen) * primRadius; sz = (lz / rLen) * primRadius; }
                }
            }
            outOffset.Set(
                axisX.x * sx + axisY.x * sy + axisZ.x * sz,
                axisX.y * sx + axisY.y * sy + axisZ.y * sz,
                axisX.z * sx + axisY.z * sy + axisZ.z * sz);
        }

        public void WakeUp() { isSleeping = false; sleepTimer = 0; }

        public void ApplyForce(Vec3 f)
        {
            if (invMass <= 0) return;
            WakeUp();
            forceAccum.AddScaled(f, 1.0f);
        }

        public void ApplyImpulse(Vec3 imp)
        {
            if (invMass <= 0) return;
            WakeUp();
            linearVelocity.AddScaled(imp, invMass);
        }
    }
}
