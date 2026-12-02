package com.astraforge.engine.core;

import com.astraforge.engine.graphics.Material;
import com.astraforge.engine.graphics.MeshFactory;
import com.astraforge.engine.math.Mat4;
import com.astraforge.engine.math.Quat;
import com.astraforge.engine.math.Vec3;
import com.astraforge.engine.physics.RigidBody;

/**
 * 3D Scene Entity combining Spatial Transform, Mesh Shape, PBR/LiteRay Material, and RigidBody.
 */
public final class Entity {
    public final int id;
    public String name;
    public int meshType = MeshFactory.MESH_CUBE;
    public Material material;
    public RigidBody rigidBody;

    public final Vec3 position = new Vec3();
    public final Quat rotation = new Quat();
    public final Vec3 scale = new Vec3(1f, 1f, 1f);
    public final Mat4 modelMatrix = new Mat4();

    public boolean visible = true;
    public boolean isFloor = false;
    public boolean isSatellite = false;
    public boolean isDynamicSpawn = false;
    public float orbitAngle = 0f;
    public float orbitRadius = 2.1f;
    public float orbitHeight = 0.25f;
    public float orbitSpeed = 0.85f;

    public Entity(int id, String name, int meshType, Material material) {
        this.id = id;
        this.name = name;
        this.meshType = meshType;
        this.material = material;
    }

    public void syncFromPhysics() {
        if (rigidBody != null && !rigidBody.isKinematic && !rigidBody.isStatic) {
            position.set(rigidBody.position);
            rotation.set(rigidBody.rotation);
        } else if (rigidBody != null) {
            rigidBody.position.set(position);
            rigidBody.rotation.set(rotation);
            rigidBody.updateTransformsAndAABB();
        }
    }

    public void updateModelMatrix() {
        modelMatrix.setTRS(position, rotation, scale);
    }

    public float getBoundingRadius() {
        if (rigidBody != null) return rigidBody.boundingRadius;
        float maxScale = Math.max(scale.x, Math.max(scale.y, scale.z));
        if (meshType == MeshFactory.MESH_CUSTOM_MODEL) return 0.95f * maxScale;
        if (meshType == MeshFactory.MESH_CUBE) return 0.68f * maxScale;
        if (meshType == MeshFactory.MESH_TORUS) return 0.72f * maxScale;
        if (meshType == MeshFactory.MESH_CAPSULE) return 0.75f * maxScale;
        return 0.62f * maxScale;
    }

    public float getApproxWorldRadius() {
        return getBoundingRadius();
    }
}
