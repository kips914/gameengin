package com.astraforge.engine.core;

/** Low-level JNI ray queries; no integration, collision response, or simulation.
 * Requires libastracore.so built with the Android NDK. */
public final class NativePhysicsQueries {
    public static final int BOX=0, SPHERE=1, CAPSULE=2, MESH=3;
    static { System.loadLibrary("astracore"); }
    private NativePhysicsQueries() {}
    public static final class Hit {
        public final float distance;
        public final float[] point, normal;
        /** Zero-based triangle index for a mesh, otherwise -1. */
        public final int triangle;
        private Hit(float[] v) {distance=v[0];point=new float[]{v[1],v[2],v[3]};normal=new float[]{v[4],v[5],v[6]};triangle=(int)v[7];}
    }
    private static native int raycastNative(int type, float[] pose, float[] parameters, float[] vertices, int[] indices, float[] ray, float maxDistance, float[] out);
    /**
     * pose: translation XYZ and quaternion XYZW. Scale is not supported.
     * parameters: box half-extents XYZ, sphere radius, capsule radius and
     * half-segment, or an empty array for a mesh. ray: origin XYZ, direction
     * XYZ; direction is normalized internally. Mesh vertices are local XYZ
     * triples and indices are triangle triples. Returns null on a miss.
     * Invalid input throws IllegalArgumentException. Mesh arrays are copied per
     * call; this prototype is not suitable for high-volume mesh queries.
     */
    public static Hit raycast(int type, float[] pose, float[] parameters, float[] vertices, int[] indices, float[] ray, float maxDistance) {
        float[] values=new float[8];
        int status=raycastNative(type,pose,parameters,vertices,indices,ray,maxDistance,values);
        if(status<0)throw new IllegalArgumentException("Invalid native ray query");
        return status==0?null:new Hit(values);
    }
}
