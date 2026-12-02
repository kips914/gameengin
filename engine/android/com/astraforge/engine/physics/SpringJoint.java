package com.astraforge.engine.physics;

import com.astraforge.engine.math.Vec3;

/**
 * Hooke's Law 3D Spring & Damper Joint (F = -k * (L - restLen) - c * relVel).
 * Can tether a RigidBody either to another RigidBody or to a world anchor point.
 */
public final class SpringJoint {
    public RigidBody bodyA;
    public RigidBody bodyB; // if null, uses worldAnchorB
    public final Vec3 worldAnchorB = new Vec3(0f, 2.2f, 0f);
    public float restLength = 1.4f;
    public float stiffness = 36.0f;
    public float damping = 4.2f;
    public boolean enabled = true;

    private final Vec3 delta = new Vec3();
    private final Vec3 relVel = new Vec3();
    private final Vec3 force = new Vec3();

    public SpringJoint(RigidBody bodyA, RigidBody bodyB, float restLength, float stiffness, float damping) {
        this.bodyA = bodyA;
        this.bodyB = bodyB;
        this.restLength = restLength;
        this.stiffness = stiffness;
        this.damping = damping;
    }

    public void solve(float dt) {
        if (!enabled || bodyA == null) return;

        Vec3 anchorBPos = (bodyB != null) ? bodyB.position : worldAnchorB;
        delta.set(
            bodyA.position.x - anchorBPos.x,
            bodyA.position.y - anchorBPos.y,
            bodyA.position.z - anchorBPos.z
        );

        float dist = delta.length();
        if (dist < 1e-5f) return;

        float invDist = 1.0f / dist;
        float nx = delta.x * invDist;
        float ny = delta.y * invDist;
        float nz = delta.z * invDist;

        if (bodyB != null) {
            relVel.set(
                bodyA.linearVelocity.x - bodyB.linearVelocity.x,
                bodyA.linearVelocity.y - bodyB.linearVelocity.y,
                bodyA.linearVelocity.z - bodyB.linearVelocity.z
            );
        } else {
            relVel.set(bodyA.linearVelocity);
        }

        float velAlongSpring = relVel.x * nx + relVel.y * ny + relVel.z * nz;
        float springMag = -stiffness * (dist - restLength) - damping * velAlongSpring;

        force.set(nx * springMag, ny * springMag, nz * springMag);
        if (bodyA.invMass > 0f) {
            bodyA.applyForce(force);
            // Subtle rotational pendulum coupling
            bodyA.angularVelocity.x += nz * springMag * 0.002f * dt;
            bodyA.angularVelocity.z -= nx * springMag * 0.002f * dt;
        }
        if (bodyB != null && bodyB.invMass > 0f) {
            force.scaleLocal(-1f);
            bodyB.applyForce(force);
        }
    }
}
