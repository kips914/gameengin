package com.astraforge.engine.physics;

import com.astraforge.engine.math.AABB;
import com.astraforge.engine.math.Vec3;

/**
 * Static 3D Oriented/Sloped Box Collider used for Houses, Roofs, City Skyscrapers,
 * Walls, Ramps, and Platforms in game maps.
 */
public final class StaticBoxCollider {
    public final Vec3 center = new Vec3();
    public final Vec3 halfExtents = new Vec3(0.5f, 0.5f, 0.5f);
    // Optional X/Z tilt angles (in radians) for ramps and pitched house roofs
    public float cosTiltX = 1.0f;
    public float sinTiltX = 0.0f;
    public float cosTiltZ = 1.0f;
    public float sinTiltZ = 0.0f;
    public boolean hasTilt = false;
    public float restitution = 0.45f;
    public float friction = 0.48f;
    public final AABB worldAABB = new AABB();

    public StaticBoxCollider(float cx, float cy, float cz, float hx, float hy, float hz) {
        this.center.set(cx, cy, cz);
        this.halfExtents.set(hx, hy, hz);
        computeAABB();
    }

    public StaticBoxCollider setTiltZ(float angleRad) {
        this.cosTiltZ = (float) Math.cos(angleRad);
        this.sinTiltZ = (float) Math.sin(angleRad);
        this.hasTilt = Math.abs(angleRad) > 1e-4f || Math.abs(sinTiltX) > 1e-4f;
        computeAABB();
        return this;
    }

    public StaticBoxCollider setTiltX(float angleRad) {
        this.cosTiltX = (float) Math.cos(angleRad);
        this.sinTiltX = (float) Math.sin(angleRad);
        this.hasTilt = Math.abs(angleRad) > 1e-4f || Math.abs(sinTiltZ) > 1e-4f;
        computeAABB();
        return this;
    }

    private void computeAABB() {
        if (!hasTilt) {
            worldAABB.setFromCenterExtents(center, halfExtents.x, halfExtents.y, halfExtents.z);
        } else {
            float r = (float) Math.sqrt(
                halfExtents.x * halfExtents.x +
                halfExtents.y * halfExtents.y +
                halfExtents.z * halfExtents.z
            );
            worldAABB.setFromCenterExtents(center, r, r, r);
        }
    }

    /**
     * Transforms a world vector relative to center into local collider coordinates.
     */
    public void worldOffsetToLocal(float wx, float wy, float wz, Vec3 outLocal) {
        if (!hasTilt) {
            outLocal.set(wx, wy, wz);
            return;
        }
        // Inverse Z rotation (-tiltZ) then inverse X rotation (-tiltX)
        float x1 = wx * cosTiltZ + wy * sinTiltZ;
        float y1 = -wx * sinTiltZ + wy * cosTiltZ;
        float z1 = wz;

        float x2 = x1;
        float y2 = y1 * cosTiltX + z1 * sinTiltX;
        float z2 = -y1 * sinTiltX + z1 * cosTiltX;
        outLocal.set(x2, y2, z2);
    }

    /**
     * Transforms a local vector back to world direction/offset.
     */
    public void localVectorToWorld(float lx, float ly, float lz, Vec3 outWorld) {
        if (!hasTilt) {
            outWorld.set(lx, ly, lz);
            return;
        }
        // Forward X rotation (+tiltX) then forward Z rotation (+tiltZ)
        float x1 = lx;
        float y1 = ly * cosTiltX - lz * sinTiltX;
        float z1 = ly * sinTiltX + lz * cosTiltX;

        float x2 = x1 * cosTiltZ - y1 * sinTiltZ;
        float y2 = x1 * sinTiltZ + y1 * cosTiltZ;
        float z2 = z1;
        outWorld.set(x2, y2, z2);
    }
}
