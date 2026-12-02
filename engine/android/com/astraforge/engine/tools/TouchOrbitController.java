package com.astraforge.engine.tools;

import com.astraforge.engine.core.Camera;
import com.astraforge.engine.core.Entity;
import com.astraforge.engine.math.Quat;

/**
 * Multi-Touch Gesture Controller for mobile 3D inspection & gameplay:
 *  - 1-finger drag: 360° Arcball/Quaternion Object Spin (with smooth inertia!) OR Camera Orbit
 *  - 2-finger pinch: Smooth Camera Zoom
 */
public final class TouchOrbitController {
    public static final int MODE_SPIN_OBJECT = 0;
    public static final int MODE_ORBIT_CAMERA = 1;

    public int touchMode = MODE_SPIN_OBJECT;
    public boolean autoRotateObject = false;
    public float spinVelX = 0.0f;
    public float spinVelY = 0.55f;
    public float damping = 4.2f;

    private final Quat deltaYaw = new Quat();
    private final Quat deltaPitch = new Quat();

    public void onSingleFingerDrag(float dxPx, float dyPx, float screenDensity, Camera cam) {
        float sens = 0.0065f / Math.max(0.75f, screenDensity * 0.45f);
        if (touchMode == MODE_SPIN_OBJECT) {
            spinVelY = dxPx * sens * 58.0f;
            spinVelX = dyPx * sens * 58.0f;
        } else {
            cam.yawRad -= dxPx * sens * 0.85f;
            cam.pitchRad += dyPx * sens * 0.85f;
        }
    }

    public void onPinchZoom(float scaleRatio, Camera cam) {
        if (scaleRatio > 0.05f) {
            cam.distance /= scaleRatio;
            cam.distance = Math.max(1.80f, Math.min(24.0f, cam.distance));
        }
    }

    public void updateInertia(Entity targetEntity, float dt) {
        if (targetEntity == null) return;
        if (targetEntity.rigidBody != null && !targetEntity.rigidBody.isKinematic && !targetEntity.rigidBody.isStatic) {
            // When dynamic gravity is active, apply finger spin directly as angular velocity
            if (Math.abs(spinVelX) > 0.05f || Math.abs(spinVelY) > 0.05f) {
                targetEntity.rigidBody.wakeUp();
                targetEntity.rigidBody.angularVelocity.y = spinVelY * 0.65f;
                targetEntity.rigidBody.angularVelocity.x = spinVelX * 0.65f;
            }
            spinVelX *= Math.max(0f, 1.0f - damping * dt);
            spinVelY *= Math.max(0f, 1.0f - damping * dt);
            return;
        }

        float wy = spinVelY;
        float wx = spinVelX;
        if (autoRotateObject && Math.abs(spinVelY) < 0.85f && Math.abs(spinVelX) < 0.35f) {
            wy += 0.72f;
        }

        if (Math.abs(wy) > 1e-4f || Math.abs(wx) > 1e-4f) {
            deltaYaw.setFromAxisAngle(0f, 1f, 0f, wy * dt);
            deltaPitch.setFromAxisAngle(1f, 0f, 0f, wx * dt);
            targetEntity.rotation.mulLeft(deltaYaw);
            targetEntity.rotation.mulLeft(deltaPitch);
        }

        float decay = Math.max(0f, 1.0f - damping * dt);
        spinVelX *= decay;
        spinVelY *= decay;
    }

    public void resetObjectRotation(Entity targetEntity) {
        spinVelX = 0f;
        spinVelY = 0f;
        if (targetEntity != null) {
            targetEntity.rotation.identity();
        }
    }
}
