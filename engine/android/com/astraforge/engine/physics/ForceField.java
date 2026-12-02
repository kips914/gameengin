package com.astraforge.engine.physics;

import com.astraforge.engine.math.Vec3;

/**
 * Spatial Force Field supporting Radial Attractors, Repulsors, and Vortex Swirls.
 */
public final class ForceField {
    public static final int TYPE_ATTRACTOR = 0;
    public static final int TYPE_VORTEX = 1;
    public static final int TYPE_REPULSOR = 2;

    public int type = TYPE_VORTEX;
    public final Vec3 center = new Vec3(0f, 0.5f, 0f);
    public float radius = 4.5f;
    public float strength = 9.0f;
    public boolean enabled = false;

    private final Vec3 dir = new Vec3();
    private final Vec3 force = new Vec3();

    public void applyTo(RigidBody body) {
        if (!enabled || body.invMass <= 0f) return;
        dir.set(
            center.x - body.position.x,
            center.y - body.position.y,
            center.z - body.position.z
        );
        float dist = dir.length();
        if (dist < 0.08f || dist > radius) return;

        float falloff = 1.0f - (dist / radius);
        dir.scaleLocal(1.0f / dist);

        if (type == TYPE_ATTRACTOR) {
            force.set(dir.x * strength * falloff, dir.y * strength * falloff, dir.z * strength * falloff);
            body.applyForce(force);
        } else if (type == TYPE_REPULSOR) {
            force.set(-dir.x * strength * falloff, -dir.y * strength * falloff, -dir.z * strength * falloff);
            body.applyForce(force);
        } else if (type == TYPE_VORTEX) {
            // Tangential swirl + gentle inward pull
            float tx = -dir.z;
            float tz = dir.x;
            force.set(
                (tx * strength + dir.x * strength * 0.35f) * falloff,
                dir.y * strength * 0.25f * falloff,
                (tz * strength + dir.z * strength * 0.35f) * falloff
            );
            body.applyForce(force);
        }
    }
}
