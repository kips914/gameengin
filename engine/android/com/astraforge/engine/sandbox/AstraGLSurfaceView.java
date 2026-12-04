package com.astraforge.engine.sandbox;

import android.content.Context;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.app.Activity;
import android.widget.Toast;
import android.util.Log;
import android.opengl.GLSurfaceView;
import android.view.GestureDetector;
import android.view.MotionEvent;
import android.view.ScaleGestureDetector;
import com.astraforge.engine.core.AstraEngine;
import com.astraforge.engine.core.AstraProjectBootstrap;
import com.astraforge.engine.core.Entity;
import com.astraforge.engine.core.ProjectThreadRelease;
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
    private boolean scriptFailure = false;
    // UI-thread state: after onPause returns, queued GL-thread cleanup is complete.
    private boolean scriptsPaused = false;

    public AstraGLSurfaceView(Context context) {
        super(context);
        engine.projectAssetContext=context.getApplicationContext();
        AstraProjectBootstrap.apply(engine);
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
                queueEvent(new Runnable() {
                    public void run() {
                        engine.triggerRealisticExplosion(engine.effectsLibrary.selectedExplosionType);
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
        engine.onGraphicsContextCreated();
    }

    public void onSurfaceChanged(GL10 gl, int width, int height) {
        engine.renderer.onSurfaceChanged(width, height);
    }

    public void onDrawFrame(GL10 gl) {
        if(scriptFailure)return;
        try {
            engine.startProjectScriptScene();
            engine.stepAndRender();
            final int disabled=engine.newlyDisabledProjectScripts();
            if(disabled>0) {
                final String warning=engine.lastDisabledProjectScriptMessage()+(disabled>1 ? " (and "+(disabled-1)+" more)" : "");
                post(new Runnable(){public void run(){Toast.makeText(getContext(),warning,Toast.LENGTH_LONG).show();}});
            }
        } catch(final RuntimeException ex) {scriptError(ex);}
        catch(final LinkageError ex) {scriptError(ex);}
    }
    private void scriptError(final Throwable ex) {
        scriptFailure=true;
        try {engine.stopProjectScriptScene();} catch(RuntimeException ignored) {}
        post(new Runnable(){public void run(){
            new AlertDialog.Builder(getContext()).setTitle("AstraForge scene error")
                .setMessage("Scene runtime failed: "+String.valueOf(ex.getMessage()))
                .setCancelable(false).setPositiveButton("Close",new DialogInterface.OnClickListener(){
                    public void onClick(DialogInterface dialog,int which) {if(getContext() instanceof Activity)((Activity)getContext()).finish();}
                }).show();
        }});
    }
    @Override public void onResume() {
        scriptsPaused=false;
        super.onResume();
    }
    @Override public void onPause() {
        // GLSurfaceView processes queued events before acknowledging pause. The
        // VM must be destroyed on its owner thread before it may be replaced.
        queueEvent(new Runnable(){public void run(){engine.stopProjectScriptScene();}});
        super.onPause();scriptsPaused=true;
    }
    @Override protected void onAttachedToWindow() {
        super.onAttachedToWindow();scriptsPaused=false;
    }
    @Override protected void onDetachedFromWindow() {
        // A host may remove the view without first pausing its Activity. Queue
        // cleanup and wait before GLSurfaceView tells its GL thread to exit.
        if(AstraProjectBootstrap.scriptsPresent() && !scriptsPaused) {
            try {
                ProjectThreadRelease.close(new ProjectThreadRelease.Dispatcher(){
                    public void post(Runnable task){queueEvent(task);}
                },new Runnable(){public void run(){engine.stopProjectScriptScene();}},2000);
            } catch(RuntimeException ex) {Log.e("AstraForge", "Cannot release script scene before GL thread exit",ex);}
        }
        super.onDetachedFromWindow();scriptsPaused=true;
    }
}
