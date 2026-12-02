package com.astraforge.engine.physics;

import com.astraforge.engine.math.Ray;
import com.astraforge.engine.math.Vec3;
import java.util.ArrayList;
import java.util.List;

/**
 * AstraPhysics 3D World Solver.
 * Implements sub-stepped Symplectic Euler integration, Broadphase AABB pruning,
 * Sequential Impulse collision resolution with Coulomb friction, Archimedes fluid buoyancy,
 * quadratic air drag, Hooke spring joints, force fields, and sleep islands.
 */
public final class PhysicsWorld {
    public final List<RigidBody> bodies = new ArrayList<RigidBody>();
    public final List<SpringJoint> joints = new ArrayList<SpringJoint>();
    public final List<ForceField> forceFields = new ArrayList<ForceField>();
    public ClothPatch clothPatch;

    public final Vec3 gravity = new Vec3(0f, -9.81f, 0f);
    public boolean gravityEnabled = false;
    public boolean buoyancyEnabled = false;
    public float waterLevelY = -0.55f;
    public float fluidDensity = 2.6f;

    public float floorY = -1.15f;
    public float arenaBounds = 3.2f;
    public int subSteps = 3;
    public boolean sleepOptimizationEnabled = true;

    public int activeBodyCount = 0;
    public int sleepingBodyCount = 0;
    public float lastStepTimeMs = 0f;

    private final Vec3 tmpNormal = new Vec3();
    private final Vec3 tmpRelVel = new Vec3();
    private final Vec3 tmpTangent = new Vec3();
    private final Vec3 tmpDrag = new Vec3();

    public void addBody(RigidBody body) {
        bodies.add(body);
    }

    public void removeDynamicBodiesExcept(int keepId) {
        for (int i = bodies.size() - 1; i >= 0; i--) {
            if (bodies.get(i).id != keepId) {
                bodies.remove(i);
            }
        }
    }

    public void wakeAll() {
        for (int i = 0; i < bodies.size(); i++) {
            bodies.get(i).wakeUp();
        }
    }

    public void triggerExplosionImpulse(Vec3 epicenter, float blastForce, float blastRadius) {
        Vec3 dir = new Vec3();
        for (int i = 0; i < bodies.size(); i++) {
            RigidBody b = bodies.get(i);
            if (b.invMass <= 0f) continue;
            dir.set(
                b.position.x - epicenter.x,
                b.position.y - epicenter.y + 0.45f,
                b.position.z - epicenter.z
            );
            float dist = dir.length();
            if (dist < 0.05f) {
                dir.set(0.2f, 1.0f, -0.15f);
                dist = 0.25f;
            }
            if (dist < blastRadius) {
                dir.normalizeLocal();
                float atten = 1.0f - (dist / blastRadius) * 0.7f;
                dir.scaleLocal(blastForce * atten);
                b.applyImpulse(dir);
                b.angularVelocity.addLocal(
                    (b.id % 3 - 1) * 4.5f,
                    ((b.id + 1) % 3 - 1) * 5.2f,
                    (b.id % 2 == 0 ? 3.8f : -3.8f)
                );
            }
        }
    }

    public RigidBody raycast(Ray ray, float[] outHitDist) {
        RigidBody closest = null;
        float bestT = 1e20f;
        for (int i = 0; i < bodies.size(); i++) {
            RigidBody b = bodies.get(i);
            float t = ray.intersectSphere(b.position, b.boundingRadius);
            if (t > 0f && t < bestT) {
                bestT = t;
                closest = b;
            }
        }
        if (outHitDist != null && outHitDist.length > 0) {
            outHitDist[0] = closest != null ? bestT : -1f;
        }
        return closest;
    }

    public void step(float dt, float totalTimeSec) {
        long t0 = System.nanoTime();
        float clampedDt = Math.min(dt, 0.033f);
        int steps = Math.max(1, subSteps);
        float h = clampedDt / steps;

        for (int s = 0; s < steps; s++) {
            // 1. Solve spring joints & force fields
            for (int j = 0; j < joints.size(); j++) {
                joints.get(j).solve(h);
            }
            for (int f = 0; f < forceFields.size(); f++) {
                ForceField ff = forceFields.get(f);
                if (!ff.enabled) continue;
                for (int i = 0; i < bodies.size(); i++) {
                    ff.applyTo(bodies.get(i));
                }
            }

            // 2. Integrate forces, gravity, aerodynamic drag, and buoyancy
            for (int i = 0; i < bodies.size(); i++) {
                RigidBody b = bodies.get(i);
                if (b.invMass <= 0f) {
                    b.updateAABB();
                    continue;
                }
                if (sleepOptimizationEnabled && b.isSleeping) {
                    continue;
                }

                if (gravityEnabled) {
                    b.linearVelocity.addScaledLocal(gravity, h);
                }

                // Archimedes fluid buoyancy
                if (buoyancyEnabled) {
                    float bottomY = b.position.y - b.boundingRadius;
                    if (bottomY < waterLevelY) {
                        float submerged = Math.min(1.0f, (waterLevelY - bottomY) / (2.0f * b.boundingRadius));
                        float upAccel = 9.81f * fluidDensity * submerged * b.buoyancyFactor;
                        b.linearVelocity.y += upAccel * h;
                        // Viscous water damping
                        float waterDamp = Math.max(0.0f, 1.0f - 2.8f * submerged * h);
                        b.linearVelocity.scaleLocal(waterDamp);
                        b.angularVelocity.scaleLocal(waterDamp);
                    }
                }

                // Quadratic aerodynamic drag
                float speedSq = b.linearVelocity.lengthSq();
                if (speedSq > 0.01f) {
                    float speed = (float) Math.sqrt(speedSq);
                    float dragMag = 0.04f * b.dragCoefficient * speedSq * b.invMass;
                    tmpDrag.set(b.linearVelocity).scaleLocal(-dragMag / speed);
                    b.linearVelocity.addScaledLocal(tmpDrag, h);
                }

                // Integrate external force & torque accumulators
                b.linearVelocity.addScaledLocal(b.forceAccum, b.invMass * h);
                b.angularVelocity.x += b.torqueAccum.x * b.invInertiaLocal.x * h;
                b.angularVelocity.y += b.torqueAccum.y * b.invInertiaLocal.y * h;
                b.angularVelocity.z += b.torqueAccum.z * b.invInertiaLocal.z * h;

                // Damping
                float linDamp = Math.max(0f, 1.0f - b.linearDamping * h);
                float angDamp = Math.max(0f, 1.0f - b.angularDamping * h);
                b.linearVelocity.scaleLocal(linDamp);
                b.angularVelocity.scaleLocal(angDamp);

                // Integrate position & orientation
                b.position.addScaledLocal(b.linearVelocity, h);
                b.rotation.integrateAngularVelocity(b.angularVelocity, h);
                b.updateAABB();
            }

            // 3. Solve body-floor and arena wall collisions
            for (int i = 0; i < bodies.size(); i++) {
                RigidBody b = bodies.get(i);
                if (b.invMass <= 0f || (sleepOptimizationEnabled && b.isSleeping)) continue;
                solvePlaneAndArenaBounds(b);
            }

            // 4. Broadphase AABB + Narrowphase Sequential Impulse Body-Body Collisions
            int n = bodies.size();
            for (int i = 0; i < n; i++) {
                RigidBody a = bodies.get(i);
                for (int j = i + 1; j < n; j++) {
                    RigidBody b = bodies.get(j);
                    if (a.invMass <= 0f && b.invMass <= 0f) continue;
                    if (sleepOptimizationEnabled && a.isSleeping && b.isSleeping) continue;
                    if (!a.worldAABB.overlaps(b.worldAABB)) continue;
                    solveBodyPairCollision(a, b);
                }
            }
        }

        // Clear accumulated per-frame forces & update sleep island states
        activeBodyCount = 0;
        sleepingBodyCount = 0;
        for (int i = 0; i < bodies.size(); i++) {
            RigidBody b = bodies.get(i);
            b.clearForces();
            if (b.invMass <= 0f) continue;

            if (sleepOptimizationEnabled && gravityEnabled && !buoyancyEnabled) {
                float ke = b.linearVelocity.lengthSq() + b.angularVelocity.lengthSq();
                if (ke < 0.0025f && Math.abs(b.position.y - b.boundingRadius - floorY) < 0.04f) {
                    b.sleepTimer += clampedDt;
                    if (b.sleepTimer > 0.75f) {
                        b.isSleeping = true;
                        b.linearVelocity.set(0f, 0f, 0f);
                        b.angularVelocity.set(0f, 0f, 0f);
                    }
                } else {
                    b.sleepTimer = 0f;
                    b.isSleeping = false;
                }
            } else {
                b.isSleeping = false;
            }

            if (b.isSleeping) sleepingBodyCount++;
            else activeBodyCount++;
        }

        // Step soft-body cloth if enabled
        if (clothPatch != null && clothPatch.enabled) {
            Vec3 heroPos = bodies.isEmpty() ? null : bodies.get(0).position;
            float heroRad = bodies.isEmpty() ? 0f : bodies.get(0).boundingRadius;
            clothPatch.step(clampedDt, totalTimeSec, heroPos, heroRad);
        }

        lastStepTimeMs = (System.nanoTime() - t0) / 1000000.0f;
    }

    private void solvePlaneAndArenaBounds(RigidBody b) {
        float effectiveRadius = (b.shapeType == RigidBody.SHAPE_CUBE)
            ? b.halfExtents.y * 1.04f
            : (b.shapeType == RigidBody.SHAPE_TORUS ? b.halfExtents.y * 1.35f : b.boundingRadius);

        float minY = floorY + effectiveRadius;
        if (b.position.y < minY) {
            b.position.y = minY;
            if (b.linearVelocity.y < 0f) {
                float bounce = (Math.abs(b.linearVelocity.y) > 0.35f) ? b.restitution : 0.0f;
                b.linearVelocity.y = -b.linearVelocity.y * bounce;

                // Coulomb floor friction + rolling angular velocity coupling
                float frictionKeep = Math.max(0f, 1.0f - b.dynamicFriction * 0.14f);
                b.linearVelocity.x *= frictionKeep;
                b.linearVelocity.z *= frictionKeep;

                b.angularVelocity.x = b.linearVelocity.z / Math.max(0.15f, effectiveRadius);
                b.angularVelocity.z = -b.linearVelocity.x / Math.max(0.15f, effectiveRadius);
            }
        }

        // Invisible studio bounds so bodies stay visible on mobile screen
        float maxCoord = arenaBounds - b.boundingRadius;
        if (b.position.x < -maxCoord) {
            b.position.x = -maxCoord;
            if (b.linearVelocity.x < 0f) b.linearVelocity.x = -b.linearVelocity.x * b.restitution;
        } else if (b.position.x > maxCoord) {
            b.position.x = maxCoord;
            if (b.linearVelocity.x > 0f) b.linearVelocity.x = -b.linearVelocity.x * b.restitution;
        }

        if (b.position.z < -maxCoord) {
            b.position.z = -maxCoord;
            if (b.linearVelocity.z < 0f) b.linearVelocity.z = -b.linearVelocity.z * b.restitution;
        } else if (b.position.z > maxCoord) {
            b.position.z = maxCoord;
            if (b.linearVelocity.z > 0f) b.linearVelocity.z = -b.linearVelocity.z * b.restitution;
        }
    }

    private void solveBodyPairCollision(RigidBody a, RigidBody b) {
        tmpNormal.set(
            b.position.x - a.position.x,
            b.position.y - a.position.y,
            b.position.z - a.position.z
        );
        float distSq = tmpNormal.lengthSq();
        float minDist = a.boundingRadius + b.boundingRadius;
        if (distSq >= minDist * minDist) return;

        a.wakeUp();
        b.wakeUp();

        float dist = (float) Math.sqrt(distSq);
        if (dist < 1e-5f) {
            tmpNormal.set(0f, 1f, 0f);
            dist = 1e-4f;
        } else {
            tmpNormal.scaleLocal(1.0f / dist);
        }

        float penetration = minDist - dist;
        float totalInvMass = a.invMass + b.invMass;
        if (totalInvMass <= 0f) return;

        // Baumgarte positional correction (prevents sinking)
        float slop = 0.004f;
        float percent = 0.78f;
        float corrMag = Math.max(0f, penetration - slop) / totalInvMass * percent;
        a.position.addScaledLocal(tmpNormal, -corrMag * a.invMass);
        b.position.addScaledLocal(tmpNormal, corrMag * b.invMass);

        // Relative velocity
        tmpRelVel.set(
            b.linearVelocity.x - a.linearVelocity.x,
            b.linearVelocity.y - a.linearVelocity.y,
            b.linearVelocity.z - a.linearVelocity.z
        );
        float velAlongNormal = tmpRelVel.dot(tmpNormal);
        if (velAlongNormal > 0f) return;

        float e = Math.min(a.restitution, b.restitution);
        float j = -(1.0f + e) * velAlongNormal / totalInvMass;

        float ix = tmpNormal.x * j;
        float iy = tmpNormal.y * j;
        float iz = tmpNormal.z * j;

        a.linearVelocity.addLocal(-ix * a.invMass, -iy * a.invMass, -iz * a.invMass);
        b.linearVelocity.addLocal(ix * b.invMass, iy * b.invMass, iz * b.invMass);

        // Coulomb tangential friction impulse + spin transfer
        tmpTangent.set(
            tmpRelVel.x - tmpNormal.x * velAlongNormal,
            tmpRelVel.y - tmpNormal.y * velAlongNormal,
            tmpRelVel.z - tmpNormal.z * velAlongNormal
        );
        if (tmpTangent.lengthSq() > 1e-6f) {
            tmpTangent.normalizeLocal();
            float jt = -tmpRelVel.dot(tmpTangent) / totalInvMass;
            float mu = 0.5f * (a.dynamicFriction + b.dynamicFriction);
            float maxFriction = j * mu;
            if (Math.abs(jt) > maxFriction) {
                jt = jt > 0f ? maxFriction : -maxFriction;
            }
            float fx = tmpTangent.x * jt;
            float fy = tmpTangent.y * jt;
            float fz = tmpTangent.z * jt;
            a.linearVelocity.addLocal(-fx * a.invMass, -fy * a.invMass, -fz * a.invMass);
            b.linearVelocity.addLocal(fx * b.invMass, fy * b.invMass, fz * b.invMass);

            // Angular torque impulse from off-center contact friction
            a.angularVelocity.addLocal(fy * 0.35f * a.invMass, -fx * 0.35f * a.invMass, fz * 0.25f * a.invMass);
            b.angularVelocity.addLocal(-fy * 0.35f * b.invMass, fx * 0.35f * b.invMass, -fz * 0.25f * b.invMass);
        }
    }
}
