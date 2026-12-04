package com.astraforge.engine.core;

/** Experimental ray-suspension vehicle model; requires the optional libastracore.
 * Static ground only. No chassis collision, dynamic ground or wheel inertia. */
public final class NativeVehicleSimulator {
    static { System.loadLibrary("astracore"); }
    private NativeVehicleSimulator() {}
    private static native int stepNative(float[] state, float[] config, float[] wheels, int[] shapeTypes, float[] shapeData,
        float[] meshVertices, int[] meshIndices, float[] controls, boolean tracked, float dt, float[] samples);
    /**
     * Fixed step, dt in (0,1/30] seconds. Positions/metres, mass/kg, angles/radians.
     * state[13]: position XYZ, quaternion XYZW, linear velocity XYZ, angular velocity XYZ (world).
     * config[7]: mass, inertia XYZ (local), gravity XYZ (world).
     * Each wheel has 14 floats: anchor XYZ (local), radius, rest length, spring,
     * damper, max suspension force, friction, drive force, lateral stiffness,
     * brake force, max steering angle, track side (-1/0/+1).
     * controls[3]: throttle [-1,1], steering [-1,1], brake [0,1]. In tracked
     * mode left/right forces are mixed independently; spin output is visual only.
     * shapeTypes correspond to NativePhysicsQueries BOX/SPHERE/CAPSULE/MESH.
     * Each shapeData record has 10 floats: position XYZ, quaternion XYZW, then
     * box half extents XYZ / sphere radius and two unused values / capsule radius,
     * half segment and one unused value / three unused values for a mesh. All mesh
     * instances share the same optional meshVertices (XYZ triples) and meshIndices.
     * samples (11 floats/wheel): grounded, contact XYZ, normal XYZ, suspension
     * length, normal force, visual spin delta, collider index (-1 if airborne).
     * On invalid input throws IllegalArgumentException; state and samples are
     * unchanged. Arrays and mesh data are copied on every call. Not thread-safe
     * if callers concurrently mutate the same input or output arrays.
     */
    public static void step(float[] state,float[] config,float[] wheels,int[] shapeTypes,float[] shapeData,
        float[] meshVertices,int[] meshIndices,float[] controls,boolean tracked,float dt,float[] samples) {
        if(stepNative(state,config,wheels,shapeTypes,shapeData,meshVertices,meshIndices,controls,tracked,dt,samples)!=0)
            throw new IllegalArgumentException("Invalid native vehicle step");
    }
}
