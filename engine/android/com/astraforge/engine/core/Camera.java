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

    public void updateMatrices() {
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
