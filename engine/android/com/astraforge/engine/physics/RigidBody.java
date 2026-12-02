package com.astraforge.engine.physics;

import com.astraforge.engine.math.AABB;
import com.astraforge.engine.math.Quat;
import com.astraforge.engine.math.Vec3;

/**
 * 3D Rigid Body with shape-accurate inertia tensors, Coulomb friction,
 * aerodynamic drag, Archimedes buoyancy volume, and CPU-saving sleep states.
 */
public final class RigidBody {
    public static final int SHAPE_CUBE = 0;
    public static final int SHAPE_SPHERE = 1;
    public static final int SHAPE_CYLINDER = 2;
    public static final int SHAPE_TORUS = 3;
    public static final int SHAPE_CAPSULE = 4;
    public static final int SHAPE_CONE = 5;

    public int id;
    public int shapeType = SHAPE_SPHERE;
    public boolean isKinematic = false;
    public boolean isStatic = false;
    public boolean isSleeping = false;
    public float sleepTimer = 0f;

    public final Vec3 position = new Vec3();
    public final Quat rotation = new Quat();
    public final Vec3 halfExtents = new Vec3(0.5f, 0.5f, 0.5f);
    public float boundingRadius = 0.5f;

    public final Vec3 linearVelocity = new Vec3();
    public final Vec3 angularVelocity = new Vec3();
    public final Vec3 forceAccum = new Vec3();
    public final Vec3 torqueAccum = new Vec3();

    public float mass = 1.0f;
    public float invMass = 1.0f;
    public final Vec3 invInertiaLocal = new Vec3(1f, 1f, 1f);

    public float restitution = 0.62f;
    public float staticFriction = 0.48f;
    public float dynamicFriction = 0.34f;
    public float linearDamping = 0.04f;
    public float angularDamping = 0.08f;
    public float dragCoefficient = 0.47f;
    public float buoyancyFactor = 1.0f;

    public final AABB worldAABB = new AABB();

    public RigidBody(int id, int shapeType, float mass, float scale) {
        this.id = id;
        this.shapeType = shapeType;
        configureMassAndInertia(mass, scale);
    }

    public void configureMassAndInertia(float newMass, float scale) {
        this.mass = Math.max(0f, newMass);
        this.halfExtents.set(0.5f * scale, 0.5f * scale, 0.5f * scale);

        if (shapeType == SHAPE_CUBE) {
            this.boundingRadius = 0.72f * scale;
        } else if (shapeType == SHAPE_CAPSULE) {
            this.halfExtents.set(0.4f * scale, 0.72f * scale, 0.4f * scale);
            this.boundingRadius = 0.72f * scale;
        } else if (shapeType == SHAPE_CYLINDER || shapeType == SHAPE_CONE) {
            this.halfExtents.set(0.5f * scale, 0.6f * scale, 0.5f * scale);
            this.boundingRadius = 0.68f * scale;
        } else if (shapeType == SHAPE_TORUS) {
            this.halfExtents.set(0.65f * scale, 0.26f * scale, 0.65f * scale);
            this.boundingRadius = 0.68f * scale;
        } else {
            this.boundingRadius = 0.55f * scale;
        }

        if (isStatic || isKinematic || this.mass <= 1e-5f) {
            this.invMass = 0f;
            this.invInertiaLocal.set(0f, 0f, 0f);
            return;
        }

        this.invMass = 1.0f / this.mass;
        float r = boundingRadius;
        if (shapeType == SHAPE_SPHERE) {
            float i = (2.0f / 5.0f) * mass * r * r;
            float invI = i > 1e-5f ? 1.0f / i : 1.0f;
            invInertiaLocal.set(invI, invI, invI);
        } else if (shapeType == SHAPE_CUBE) {
            float wx = halfExtents.x * 2f;
            float wy = halfExtents.y * 2f;
            float wz = halfExtents.z * 2f;
            float ix = (1f / 12f) * mass * (wy * wy + wz * wz);
            float iy = (1f / 12f) * mass * (wx * wx + wz * wz);
            float iz = (1f / 12f) * mass * (wx * wx + wy * wy);
            invInertiaLocal.set(1f / ix, 1f / iy, 1f / iz);
        } else if (shapeType == SHAPE_CYLINDER || shapeType == SHAPE_CAPSULE) {
            float h = halfExtents.y * 2f;
            float rad = halfExtents.x;
            float ix = (1f / 12f) * mass * (3f * rad * rad + h * h);
            float iy = 0.5f * mass * rad * rad;
            invInertiaLocal.set(1f / ix, 1f / iy, 1f / ix);
        } else {
            float i = 0.45f * mass * r * r;
            invInertiaLocal.set(1f / i, 1f / i, 1f / i);
        }
        updateAABB();
    }

    public void setStaticOrKinematic(boolean stat, boolean kin) {
        this.isStatic = stat;
        this.isKinematic = kin;
        if (stat || kin) {
            this.invMass = 0f;
            this.invInertiaLocal.set(0f, 0f, 0f);
            this.linearVelocity.set(0f, 0f, 0f);
            this.angularVelocity.set(0f, 0f, 0f);
        } else {
            configureMassAndInertia(Math.max(0.5f, mass), boundingRadius / 0.55f);
        }
    }

    public void updateAABB() {
        float r = boundingRadius * 1.05f;
        worldAABB.setFromCenterExtents(position, r, r, r);
    }

    public void wakeUp() {
        isSleeping = false;
        sleepTimer = 0f;
    }

    public void applyForce(Vec3 force) {
        if (invMass <= 0f) return;
        wakeUp();
        forceAccum.addLocal(force);
    }

    public void applyImpulse(Vec3 impulse) {
        if (invMass <= 0f) return;
        wakeUp();
        linearVelocity.addScaledLocal(impulse, invMass);
    }

    public void applyAngularImpulse(Vec3 torqueImpulse) {
        if (invMass <= 0f) return;
        wakeUp();
        angularVelocity.x += torqueImpulse.x * invInertiaLocal.x;
        angularVelocity.y += torqueImpulse.y * invInertiaLocal.y;
        angularVelocity.z += torqueImpulse.z * invInertiaLocal.z;
    }

    public void clearForces() {
        forceAccum.set(0f, 0f, 0f);
        torqueAccum.set(0f, 0f, 0f);
    }
}
