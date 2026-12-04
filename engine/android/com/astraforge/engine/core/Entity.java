package com.astraforge.engine.core;

import com.astraforge.engine.graphics.Material;
import com.astraforge.engine.graphics.Mesh;
import com.astraforge.engine.graphics.ProjectTexture;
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
    public Mesh projectMesh; // shared immutable project geometry, if any
    public boolean projectPrimitive=false; // same culling semantics as a built-in primitive
    public ProjectTexture projectTexture;
    public boolean projectGltfMaterial=false, projectDoubleSided=false;
    public RigidBody rigidBody;

    public final Vec3 position = new Vec3();
    public final Quat rotation = new Quat();
    public final Vec3 scale = new Vec3(1f, 1f, 1f);
    public final Mat4 modelMatrix = new Mat4();

    private boolean staticProjectMatrix = false;
    private float projectBoundingRadius = 0f;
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

    /** Installs a baked world transform including parent rotation, scale and shear. */
    public void setStaticProjectMatrix(float[] matrix) {
        if (matrix == null || matrix.length != 16) throw new IllegalArgumentException("Expected a 4x4 matrix");
        System.arraycopy(matrix, 0, modelMatrix.m, 0, 16);
        position.set(matrix[12], matrix[13], matrix[14]);
        // Frobenius norm is conservative for non-uniform scale and shear.
        double sum=0;
        for (int c=0;c<3;c++) for (int r=0;r<3;r++) sum += (double)matrix[c*4+r]*matrix[c*4+r];
        projectBoundingRadius=(float)(1.1 * Math.sqrt(sum));
        staticProjectMatrix=true;
    }

    public void updateModelMatrix() {
        if (!staticProjectMatrix) modelMatrix.setTRS(position, rotation, scale);
    }

    public float getBoundingRadius() {
        if (staticProjectMatrix) return projectBoundingRadius;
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
