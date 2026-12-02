package com.astraforge.engine.math;

/**
 * Axis-Aligned Bounding Box used for broadphase culling and physics sweeps.
 */
public final class AABB {
    public final Vec3 min = new Vec3(-0.5f, -0.5f, -0.5f);
    public final Vec3 max = new Vec3(0.5f, 0.5f, 0.5f);

    public AABB setFromCenterExtents(Vec3 center, float hx, float hy, float hz) {
        min.set(center.x - hx, center.y - hy, center.z - hz);
        max.set(center.x + hx, center.y + hy, center.z + hz);
        return this;
    }

    public boolean overlaps(AABB other) {
        return (min.x <= other.max.x && max.x >= other.min.x) &&
               (min.y <= other.max.y && max.y >= other.min.y) &&
               (min.z <= other.max.z && max.z >= other.min.z);
    }
}
