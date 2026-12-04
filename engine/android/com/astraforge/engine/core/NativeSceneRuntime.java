package com.astraforge.engine.core;

/**
 * Experimental programmatic scene + JavaScript API. Requires libastracore
 * built with ASTRA_NATIVE_SCRIPT=1. Project export uses the same core.
 * All calls and close() must occur on the constructing thread. Not a security
 * sandbox: never execute untrusted scripts. Call close() explicitly.
 */
public final class NativeSceneRuntime implements AutoCloseable {
    public static final int SCRIPT_OK=0, SCRIPT_INVALID_INPUT=1, SCRIPT_NOT_READY=2,
        SCRIPT_ERROR=3, SCRIPT_INTERRUPTED=4;
    public static String statusDescription(int status) {
        switch(status) {
            case SCRIPT_OK:return "ok";
            case SCRIPT_INVALID_INPUT:return "invalid input";
            case SCRIPT_NOT_READY:return "not ready";
            case SCRIPT_ERROR:return "script error";
            case SCRIPT_INTERRUPTED:return "execution limit";
            default:return "unknown error";
        }
    }
    static {System.loadLibrary("astracore");}
    private final Thread owner=Thread.currentThread();
    private long handle;
    private static native long createNative();
    private static native void closeNative(long handle);
    private static native int addNodeNative(long handle,int parent,float[] transform);
    private static native int addAnimatedNodeNative(long handle,int parent,float[] transform,double duration,boolean loop,double[] times,float[] keys);
    private static native int addScriptNative(long handle,int node,byte[] source);
    private static native void startNative(long handle);
    private static native void tickNative(long handle,double dt);
    private static native void tickWithPhysicsNative(long handle,double dt,float[] bodies,int[] types,float[] shapes,int[] bodyNodes,int[] staticNodes);
    private static native float[] matricesNative(long handle);
    private static native int[] scriptResultNative(long handle,int index);
    public NativeSceneRuntime() {handle=createNative();}
    private long checked() {
        if(Thread.currentThread()!=owner)throw new IllegalStateException("Scene runtime must remain on its owning thread");
        if(handle==0)throw new IllegalStateException("Scene runtime is closed");
        return handle;
    }
    /** Parent-first nodes; transform is position, Euler degrees and scale (9 floats). */
    public int addNode(int parent,float[] transform) {return addNodeNative(checked(),parent,transform);}
    /** Keys are 2..64 strictly increasing times and 9 floats each (position/rotation offsets, scale multiplier). */
    public int addAnimatedNode(int parent,float[] transform,double duration,boolean loop,double[] times,float[] keys) {
        return addAnimatedNodeNative(checked(),parent,transform,duration,loop,times,keys);
    }
    /** Strict UTF-8 JavaScript source declaring update(dt,self), at most 64 KiB;
     * NUL, malformed sequences and surrogate encodings are rejected. Returns SCRIPT_* load status. */
    public int addScript(int node,byte[] utf8Source) {return addScriptNative(checked(),node,utf8Source);}
    public void start() {startNative(checked());}
    public void tick(double seconds) {tickNative(checked(),seconds);}
    // Export adapter only: the JNI call copies and validates a read-only
    // primitive-world snapshot before executing any script.
    void tickWithPhysics(double seconds,float[] bodies,int[] types,float[] shapes,int[] bodyNodes,int[] staticNodes) {tickWithPhysicsNative(checked(),seconds,bodies,types,shapes,bodyNodes,staticNodes);}
    /** Snapshot: column-major 4x4 matrices, in node order. */
    public float[] matrices() {return matricesNative(checked());}
    /** Snapshot: node index, SCRIPT_* status, enabled flag (0/1). */
    public int[] scriptResult(int index) {return scriptResultNative(checked(),index);}
    public void close() {
        if(Thread.currentThread()!=owner)throw new IllegalStateException("Scene runtime must remain on its owning thread");
        if(handle!=0){closeNative(handle);handle=0;}
    }
}
