package com.astraforge.engine.physics;

import com.astraforge.engine.math.AABB;
import com.astraforge.engine.math.Quat;
import com.astraforge.engine.math.Vec3;

/**
 * 3D Rigid Body with EXACT shape-specific convex support geometry (Cube OBB, Sphere,
 * Cylinder, Torus Ring, Capsule Segment, Cone), Archimedes weight/volume sinking physics,
 * cached orientation axes, and CPU-saving sleep states.
 */
public final class RigidBody {
    public static final int SHAPE_CUBE = 0;
    public static final int SHAPE_SPHERE = 1;
    public static final int SHAPE_CYLINDER = 2;
    public static final int SHAPE_TORUS = 3;
    public static final int SHAPE_CAPSULE = 4;
    public static final int SHAPE_CONE = 5;

    /** Neutral water mass (in kg) for a unit-scale (1.0x) object. Heavier objects sink! */
    public static final float NEUTRAL_WATER_MASS_KG = 5.0f;

    public int id;
    public int shapeType = SHAPE_CUBE;
    public boolean isKinematic = false;
    public boolean isStatic = false;
    public boolean isSleeping = false;
    public float sleepTimer = 0f;

    public final Vec3 position = new Vec3();
    public final Quat rotation = new Quat();
    public float uniformScale = 1.0f;

    // Exact per-shape local geometric parameters (matching MeshFactory dimensions!)
    public final Vec3 boxHalf = new Vec3(0.62f, 0.62f, 0.62f);
    public float sphereRadius = 0.68f;
    public float cylRadius = 0.56f;
    public float cylHalfH = 0.62f;
    public float torusMajorR = 0.54f;
    public float torusMinorR = 0.22f;
    public float capRadius = 0.45f;
    public float capHalfSeg = 0.34f;
    public float coneRadius = 0.64f;
    public float coneHalfH = 0.65f;
    public float boundingRadius = 0.75f;

    // Cached world orthonormal basis of rotation (updated zero-alloc per step)
    public final Vec3 axisX = new Vec3(1f, 0f, 0f);
    public final Vec3 axisY = new Vec3(0f, 1f, 0f);
    public final Vec3 axisZ = new Vec3(0f, 0f, 1f);

    public final Vec3 linearVelocity = new Vec3();
    public final Vec3 angularVelocity = new Vec3();
    public final Vec3 forceAccum = new Vec3();
    public final Vec3 torqueAccum = new Vec3();

    /** Weight/Mass in kilograms (0.2 kg light float .. 30.0 kg heavy sinker). */
    public float mass = 2.5f;
    public float invMass = 0.4f;
    public float displacedWaterMassKg = NEUTRAL_WATER_MASS_KG;
    public final Vec3 invInertiaWorld = new Vec3(1f, 1f, 1f);

    public float restitution = 0.52f;
    public float staticFriction = 0.58f;
    public float dynamicFriction = 0.38f;
    public float rollingResistance = 0.026f;
    public float linearDamping = 0.05f;
    public float angularDamping = 0.14f;
    public float dragCoefficient = 0.47f;
    public float crossSectionArea = 1.0f;
    public float magnusLiftFactor = 0.18f;
    public float surfaceHardness = 0.85f;
    public int materialSoundClass = 0; // 0=metal, 1=glass, 2=stone, 3=ceramic
    public boolean wasSubmerged = false;
    public final Vec3 inertiaPrincipal = new Vec3(1f, 1f, 1f);

    public final AABB worldAABB = new AABB();

    public RigidBody(int id, int shapeType, float massKg, float scale) {
        this.id = id;
        this.shapeType = shapeType;
        configureShapeAndMass(shapeType, massKg, scale);
    }

    public void configureShapeAndMass(int newShape, float massKg, float scale) {
        this.shapeType = newShape;
        this.uniformScale = Math.max(0.15f, scale);
        this.mass = Math.max(0.15f, massKg);

        float s = this.uniformScale;
        boxHalf.set(0.62f * s, 0.62f * s, 0.62f * s);
        sphereRadius = 0.68f * s;
        cylRadius = 0.56f * s;
        cylHalfH = 0.62f * s;
        torusMajorR = 0.54f * s;
        torusMinorR = 0.22f * s;
        capRadius = 0.45f * s;
        capHalfSeg = 0.34f * s;
        coneRadius = 0.64f * s;
        coneHalfH = 0.65f * s;

        // Displaced water mass scales with volume (s^3), adjusted by shape compactness
        float shapeVolFactor = 1.0f;
        if (shapeType == SHAPE_CUBE) {
            boundingRadius = 1.07f * 0.62f * s;
            shapeVolFactor = 1.15f;
            dragCoefficient = 1.05f;
            crossSectionArea = (1.24f * s) * (1.24f * s);
            rollingResistance = 0.062f;
        } else if (shapeType == SHAPE_SPHERE) {
            boundingRadius = sphereRadius;
            shapeVolFactor = 1.0f;
            dragCoefficient = 0.47f;
            crossSectionArea = 3.14159f * sphereRadius * sphereRadius;
            rollingResistance = 0.014f;
        } else if (shapeType == SHAPE_CYLINDER) {
            boundingRadius = (float) Math.sqrt(cylRadius * cylRadius + cylHalfH * cylHalfH);
            shapeVolFactor = 0.95f;
            dragCoefficient = 0.82f;
            crossSectionArea = (2f * cylRadius) * (2f * cylHalfH);
            rollingResistance = 0.024f;
        } else if (shapeType == SHAPE_TORUS) {
            boundingRadius = torusMajorR + torusMinorR;
            shapeVolFactor = 0.58f;
            dragCoefficient = 0.76f;
            crossSectionArea = 3.14159f * (torusMajorR + torusMinorR) * (2f * torusMinorR);
            rollingResistance = 0.032f;
        } else if (shapeType == SHAPE_CAPSULE) {
            boundingRadius = capHalfSeg + capRadius;
            shapeVolFactor = 0.88f;
            dragCoefficient = 0.42f;
            crossSectionArea = 3.14159f * capRadius * capRadius;
            rollingResistance = 0.018f;
        } else {
            boundingRadius = (float) Math.sqrt(coneRadius * coneRadius + coneHalfH * coneHalfH);
            shapeVolFactor = 0.65f;
            dragCoefficient = 0.50f;
            crossSectionArea = coneRadius * (2f * coneHalfH);
            rollingResistance = 0.030f;
        }

        displacedWaterMassKg = NEUTRAL_WATER_MASS_KG * s * s * s * shapeVolFactor;

        if (isStatic || isKinematic || this.mass <= 1e-5f) {
            this.invMass = 0f;
            this.inertiaPrincipal.set(0f, 0f, 0f);
            this.invInertiaWorld.set(0f, 0f, 0f);
            updateTransformsAndAABB();
            return;
        }

        this.invMass = 1.0f / this.mass;
        float r = Math.max(0.15f, boundingRadius * 0.78f);
        float ix = 0.42f * this.mass * r * r;
        float iy = (shapeType == SHAPE_CYLINDER || shapeType == SHAPE_CONE) ? 0.5f * this.mass * cylRadius * cylRadius : ix;
        float iz = ix;
        inertiaPrincipal.set(Math.max(1e-4f, ix), Math.max(1e-4f, iy), Math.max(1e-4f, iz));
        this.invInertiaWorld.set(1.0f / inertiaPrincipal.x, 1.0f / inertiaPrincipal.y, 1.0f / inertiaPrincipal.z);
        updateTransformsAndAABB();
    }

    public void setWeightKg(float newMassKg) {
        configureShapeAndMass(this.shapeType, newMassKg, this.uniformScale);
        wakeUp();
    }

    public boolean willSinkInWater() {
        return mass > displacedWaterMassKg;
    }

    public void setStaticOrKinematic(boolean stat, boolean kin) {
        this.isStatic = stat;
        this.isKinematic = kin;
        if (stat || kin) {
            this.invMass = 0f;
            this.invInertiaWorld.set(0f, 0f, 0f);
            this.linearVelocity.set(0f, 0f, 0f);
            this.angularVelocity.set(0f, 0f, 0f);
        } else {
            configureShapeAndMass(this.shapeType, Math.max(0.2f, this.mass), this.uniformScale);
        }
    }

    /**
     * Updates cached local-to-world orthonormal axes and tight world AABB (zero heap allocation).
     */
    public void updateTransformsAndAABB() {
        float x = rotation.x, y = rotation.y, z = rotation.z, w = rotation.w;
        float xx = x * x, yy = y * y, zz = z * z;
        float xy = x * y, xz = x * z, yz = y * z;
        float wx = w * x, wy = w * y, wz = w * z;

        axisX.set(1f - 2f * (yy + zz), 2f * (xy + wz), 2f * (xz - wy));
        axisY.set(2f * (xy - wz), 1f - 2f * (xx + zz), 2f * (yz + wx));
        axisZ.set(2f * (xz + wy), 2f * (yz - wx), 1f - 2f * (xx + yy));

        float ex = getSupportExtent(1f, 0f, 0f);
        float ey = getSupportExtent(0f, 1f, 0f);
        float ez = getSupportExtent(0f, 0f, 1f);
        worldAABB.setFromCenterExtents(position, ex + 0.02f, ey + 0.02f, ez + 0.02f);
    }

    /**
     * Exact convex support extent of this shape along world unit vector N = (nx, ny, nz).
     * Gives exact half-height/radius for Cube OBB, Cylinder, Torus, Capsule, Cone, and Sphere!
     */
    public float getSupportExtent(float nx, float ny, float nz) {
        if (shapeType == SHAPE_SPHERE) {
            return sphereRadius;
        }
        float dx = nx * axisX.x + ny * axisX.y + nz * axisX.z;
        float dy = nx * axisY.x + ny * axisY.y + nz * axisY.z;
        float dz = nx * axisZ.x + ny * axisZ.y + nz * axisZ.z;

        if (shapeType == SHAPE_CUBE) {
            return Math.abs(dx) * boxHalf.x + Math.abs(dy) * boxHalf.y + Math.abs(dz) * boxHalf.z;
        }
        float absDy = Math.abs(dy);
        float radial = (float) Math.sqrt(Math.max(0f, dx * dx + dz * dz));

        if (shapeType == SHAPE_CYLINDER) {
            return absDy * cylHalfH + radial * cylRadius;
        }
        if (shapeType == SHAPE_TORUS) {
            return radial * torusMajorR + torusMinorR;
        }
        if (shapeType == SHAPE_CAPSULE) {
            return absDy * capHalfSeg + capRadius;
        }
        if (shapeType == SHAPE_CONE) {
            // Max of apex (+coneHalfH * axisY) vs base rim (-coneHalfH * axisY + coneRadius * radial)
            float apexProj = dy * coneHalfH;
            float baseProj = -dy * coneHalfH + radial * coneRadius;
            return Math.max(apexProj, baseProj);
        }
        return sphereRadius;
    }

    /**
     * Computes contact lever-arm vector (P_contact - center) for a surface with outward normal N
     * pushing AGAINST this body (so contact is in direction -N).
     * Uses a deadzone on nearly-aligned faces so Cubes, Cylinders, Cones, and Tori rest 100% FLAT!
     */
    public void getContactLeverArm(float nx, float ny, float nz, Vec3 outArm) {
        if (shapeType == SHAPE_SPHERE) {
            outArm.set(-nx * sphereRadius, -ny * sphereRadius, -nz * sphereRadius);
            return;
        }
        float dx = nx * axisX.x + ny * axisX.y + nz * axisX.z;
        float dy = nx * axisY.x + ny * axisY.y + nz * axisY.z;
        float dz = nx * axisZ.x + ny * axisZ.y + nz * axisZ.z;

        float lx = 0f, ly = 0f, lz = 0f;
        float dead = 0.11f; // ~6 deg face-flatness snap deadzone prevents edge chatter

        if (shapeType == SHAPE_CUBE) {
            lx = (Math.abs(dx) < dead ? 0f : (dx > 0f ? -1f : 1f)) * boxHalf.x;
            ly = (Math.abs(dy) < dead ? 0f : (dy > 0f ? -1f : 1f)) * boxHalf.y;
            lz = (Math.abs(dz) < dead ? 0f : (dz > 0f ? -1f : 1f)) * boxHalf.z;
        } else if (shapeType == SHAPE_CYLINDER) {
            ly = (Math.abs(dy) < dead ? 0f : (dy > 0f ? -1f : 1f)) * cylHalfH;
            float rad = (float) Math.sqrt(dx * dx + dz * dz);
            if (rad > dead) {
                lx = (-dx / rad) * cylRadius;
                lz = (-dz / rad) * cylRadius;
            }
        } else if (shapeType == SHAPE_TORUS) {
            float rad = (float) Math.sqrt(dx * dx + dz * dz);
            if (rad > dead) {
                lx = (-dx / rad) * (torusMajorR + torusMinorR);
                lz = (-dz / rad) * (torusMajorR + torusMinorR);
            }
            ly = (Math.abs(dy) < dead ? 0f : (dy > 0f ? -1f : 1f)) * torusMinorR;
        } else if (shapeType == SHAPE_CAPSULE) {
            ly = (Math.abs(dy) < dead ? 0f : (dy > 0f ? -1f : 1f)) * capHalfSeg - dy * capRadius;
            lx = -dx * capRadius;
            lz = -dz * capRadius;
        } else if (shapeType == SHAPE_CONE) {
            float rad = (float) Math.sqrt(dx * dx + dz * dz);
            float apexDepth = -dy * coneHalfH;
            float baseDepth = dy * coneHalfH + rad * coneRadius;
            if (apexDepth > baseDepth + 0.02f) {
                ly = coneHalfH;
            } else {
                ly = -coneHalfH;
                if (rad > dead) {
                    lx = (-dx / rad) * coneRadius;
                    lz = (-dz / rad) * coneRadius;
                }
            }
        }

        outArm.set(
            axisX.x * lx + axisY.x * ly + axisZ.x * lz,
            axisX.y * lx + axisY.y * ly + axisZ.y * lz,
            axisX.z * lx + axisZ.z * ly + axisZ.z * lz
        );
    }

    public void wakeUp() {
        isSleeping = false;
        sleepTimer = 0f;
    }

    public void resetMotionAt(float px, float py, float pz) {
        position.set(px, py, pz);
        rotation.identity();
        linearVelocity.set(0f, 0f, 0f);
        angularVelocity.set(0f, 0f, 0f);
        forceAccum.set(0f, 0f, 0f);
        torqueAccum.set(0f, 0f, 0f);
        wakeUp();
        updateTransformsAndAABB();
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

    public void clearForces() {
        forceAccum.set(0f, 0f, 0f);
        torqueAccum.set(0f, 0f, 0f);
    }
}
