using System;
using AstraForge.Engine.Math;

namespace AstraForge.Engine.Physics
{
    public class SpringJoint
    {
        public RigidBody bodyA;
        public Vec3 anchorPos;
        public float restLength;
        public float stiffness;
        public float damping;
        public bool enabled = false;

        public SpringJoint(RigidBody bodyA, Vec3 anchorPos = null, float restLength = 1.35f, float stiffness = 44.0f, float damping = 4.8f)
        {
            this.bodyA = bodyA;
            this.anchorPos = anchorPos ?? new Vec3(0, 1.75f, 0);
            this.restLength = restLength;
            this.stiffness = stiffness;
            this.damping = damping;
        }

        public void Solve(float dt)
        {
            if (!enabled || bodyA == null || bodyA.invMass <= 0) return;
            float dx = bodyA.position.x - anchorPos.x;
            float dy = bodyA.position.y - anchorPos.y;
            float dz = bodyA.position.z - anchorPos.z;
            float dist = MathF.Sqrt(dx * dx + dy * dy + dz * dz);
            if (dist < 1e-5f) return;

            float nx = dx / dist, ny = dy / dist, nz = dz / dist;
            float vAlong = bodyA.linearVelocity.x * nx + bodyA.linearVelocity.y * ny + bodyA.linearVelocity.z * nz;
            float fMag = -stiffness * (dist - restLength) - damping * vAlong;

            bodyA.WakeUp();
            bodyA.forceAccum.x += nx * fMag;
            bodyA.forceAccum.y += ny * fMag;
            bodyA.forceAccum.z += nz * fMag;
            bodyA.angularVelocity.x += nz * fMag * 0.002f * dt;
            bodyA.angularVelocity.z -= nx * fMag * 0.002f * dt;
        }
    }
}
