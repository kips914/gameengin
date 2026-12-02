package com.astraforge.engine.sandbox;

import android.content.Context;
import android.opengl.GLSurfaceView;
import android.view.GestureDetector;
import android.view.MotionEvent;
import android.view.ScaleGestureDetector;
import com.astraforge.engine.core.AstraEngine;
import com.astraforge.engine.core.Entity;
import com.astraforge.engine.math.Vec3;
import javax.microedition.khronos.egl.EGLConfig;
import javax.microedition.khronos.opengles.GL10;

/**
 * Built-in Hardware OpenGL ES 3.0 SurfaceView included directly inside AstraForge 3D Engine SDK.
 * Handles 1-finger 360° object/camera rotation, 2-finger pinch zoom, and double-tap physics impulse.
 */
public final class AstraGLSurfaceView extends GLSurfaceView implements GLSurfaceView.Renderer {
    public final AstraEngine engine = new AstraEngine();
    private final ScaleGestureDetector pinchDetector;
    private final GestureDetector tapDetector;
    private final float density;

    private float prevTouchX = 0f;
    private float prevTouchY = 0f;
    private boolean isPinching = false;

    public AstraGLSurfaceView(Context context) {
        super(context);
        this.density = context.getResources().getDisplayMetrics().density;

        setEGLContextClientVersion(3);
        setEGLConfigChooser(8, 8, 8, 8, 24, 0);
        setPreserveEGLContextOnPause(true);
        setRenderer(this);
        setRenderMode(GLSurfaceView.RENDERMODE_CONTINUOUSLY);

        this.pinchDetector = new ScaleGestureDetector(context, new ScaleGestureDetector.SimpleOnScaleGestureListener() {
            public boolean onScaleBegin(ScaleGestureDetector detector) {
                isPinching = true;
                return true;
            }

            public boolean onScale(ScaleGestureDetector detector) {
                final float factor = detector.getScaleFactor();
                queueEvent(new Runnable() {
                    public void run() {
                        engine.touchController.onPinchZoom(factor, engine.camera);
                    }
                });
                return true;
            }

            public void onScaleEnd(ScaleGestureDetector detector) {
                isPinching = false;
            }
        });

        this.tapDetector = new GestureDetector(context, new GestureDetector.SimpleOnGestureListener() {
            public boolean onDoubleTap(final MotionEvent e) {
                final float tx = e.getX();
                final float ty = e.getY();
                queueEvent(new Runnable() {
                    public void run() {
                        Entity picked = engine.pickEntityAtScreen(tx, ty);
                        if (picked != null && picked.rigidBody != null && !picked.rigidBody.isKinematic) {
                            float jumpJ = Math.max(6.0f, picked.rigidBody.mass * 5.8f);
                            picked.rigidBody.applyImpulse(new Vec3(0f, jumpJ, 0f));
                            picked.rigidBody.angularVelocity.addLocal(3.2f, 4.5f, -2.2f);
                        } else if (engine.heroEntity != null) {
                            engine.touchController.spinVelY += 6.5f;
                            engine.touchController.spinVelX -= 2.2f;
                        }
                    }
                });
                return true;
            }
        });
    }

    public boolean onTouchEvent(MotionEvent event) {
        pinchDetector.onTouchEvent(event);
        tapDetector.onTouchEvent(event);

        int action = event.getActionMasked();
        if (action == MotionEvent.ACTION_DOWN) {
            prevTouchX = event.getX();
            prevTouchY = event.getY();
        } else if (action == MotionEvent.ACTION_MOVE) {
            if (!isPinching && event.getPointerCount() == 1) {
                final float dx = event.getX() - prevTouchX;
                final float dy = event.getY() - prevTouchY;
                prevTouchX = event.getX();
                prevTouchY = event.getY();

                queueEvent(new Runnable() {
                    public void run() {
                        engine.touchController.onSingleFingerDrag(dx, dy, density, engine.camera);
                    }
                });
            }
        }
        return true;
    }

    public void onSurfaceCreated(GL10 gl, EGLConfig config) {
        engine.renderer.onSurfaceCreated(engine);
    }

    public void onSurfaceChanged(GL10 gl, int width, int height) {
        engine.renderer.onSurfaceChanged(width, height);
    }

    public void onDrawFrame(GL10 gl) {
        engine.stepAndRender();
    }
}
