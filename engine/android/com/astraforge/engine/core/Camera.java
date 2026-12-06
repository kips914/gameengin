package com.astraforge.engine.core;

import com.astraforge.engine.math.Mat4;
import com.astraforge.engine.math.Vec3;

/**
 * Perspective 3D Orbit Camera supporting touch orbit, pinch-to-zoom, and screen-to-world ray unprojection.
 */
public final class Camera {
    public float fovYDeg = 48.0f;
    public float nearPlane = 0.12f;
    public float farPlane = 150.0f;
    public float aspect = 1.0f;

    public float yawRad = 0.48f;
    public float pitchRad = 0.34f;
    public float distance = 3.85f;

    public final Vec3 target = new Vec3(0f, -0.05f, 0f);
    public final Vec3 position = new Vec3(0f, 1.2f, 3.85f);
    public final Vec3 shakeOffset = new Vec3(0f, 0f, 0f);
    public final Vec3 up = new Vec3(0f, 1f, 0f);

    public final Mat4 viewMatrix = new Mat4();
    public final Mat4 projMatrix = new Mat4();
    public final Mat4 viewProjMatrix = new Mat4();
    public final Mat4 invViewProjMatrix = new Mat4();

    private boolean fixedProjectView = false;
    private final Vec3 projectPosition = new Vec3();
    private final Vec3 projectTarget = new Vec3();

    /** Set the initial, static, roll-free scene camera. Orbit and shake do not change it. */
    public void setProjectView(float x, float y, float z, float tx, float ty, float tz, float fov) {
        projectPosition.set(x, y, z);
        projectTarget.set(tx, ty, tz);
        yawRad = (float) Math.atan2(x - tx, z - tz);
        fovYDeg = fov;
        fixedProjectView = true;
    }

    public void updateMatrices() {
        if (fixedProjectView) {
            position.set(projectPosition);
            float dx=projectPosition.x-projectTarget.x, dy=projectPosition.y-projectTarget.y, dz=projectPosition.z-projectTarget.z;
            yawRad=(float)Math.atan2(dx,dz);
            pitchRad=(float)Math.atan2(dy,Math.sqrt(dx*dx+dz*dz));
            viewMatrix.lookAt(position, projectTarget, up);
            projMatrix.perspective(fovYDeg, Math.max(0.2f, aspect), nearPlane, farPlane);
            Mat4.multiply(projMatrix, viewMatrix, viewProjMatrix);
            viewProjMatrix.invert(invViewProjMatrix);
            return;
        }
        pitchRad = Math.max(-0.18f, Math.min(1.42f, pitchRad));
        distance = Math.max(1.80f, Math.min(24.0f, distance));

        float cosP = (float) Math.cos(pitchRad);
        position.set(
            target.x + (float) Math.sin(yawRad) * cosP * distance + shakeOffset.x,
            target.y + (float) Math.sin(pitchRad) * distance + shakeOffset.y,
            target.z + (float) Math.cos(yawRad) * cosP * distance + shakeOffset.z
        );

        viewMatrix.lookAt(position, target, up);
        projMatrix.perspective(fovYDeg, Math.max(0.2f, aspect), nearPlane, farPlane);
        Mat4.multiply(projMatrix, viewMatrix, viewProjMatrix);
        viewProjMatrix.invert(invViewProjMatrix);
    }
}
