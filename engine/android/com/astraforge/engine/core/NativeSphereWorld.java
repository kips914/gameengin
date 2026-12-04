package com.astraforge.engine.core;

/** Experimental sphere dynamics over static colliders; requires optional libastracore.
 * The project adapter uses it for limited scene physics; it is separate from
 * the existing Android demo physics world. */
public final class NativeSphereWorld {
    static { System.loadLibrary("astracore"); }
    private NativeSphereWorld() {}
    private static native int stepNative(float[] bodies,float[] config,int iterations,int[] shapeTypes,
        float[] shapeData,float[] meshVertices,int[] meshIndices,float[] surfaceMaterials,float dt);
    private static native int stepWithContactsNative(float[] bodies,float[] config,int iterations,int[] shapeTypes,
        float[] shapeData,float[] meshVertices,int[] meshIndices,float[] surfaceMaterials,float dt,
        int[] eventIndices,float[] eventGeometry,int[] eventSummary);
    public static final int MAX_CONTACT_EVENTS=256;
    private static native int raycastWorldNative(float[] bodies,int[] shapeTypes,float[] shapeData,
        float[] meshVertices,int[] meshIndices,float[] ray,float maxDistance,int ignoreBody,int[] ids,float[] geometry);
    private static native int raycastWorldBatchNative(float[] bodies,int[] shapeTypes,float[] shapeData,
        float[] meshVertices,int[] meshIndices,float[] rays,int[] ignores,int[] statuses,int[] ids,float[] geometry);
    public static final int MAX_WORLD_RAYS=64;
    public static final int HIT_BODY=0,HIT_STATIC=1;
    public static final class WorldRayHit {
        public final int kind,index,triangle;
        public final float distance;
        public final float[] point,normal;
        private WorldRayHit(int[] ids,float[] g) {
            kind=ids[0];index=ids[1];triangle=ids[2];distance=g[0];
            point=new float[]{g[1],g[2],g[3]};normal=new float[]{g[4],g[5],g[6]};
        }
    }
    /** Read-only ray query over sphere bodies and static colliders in the same
     * packed format as step. ray contains origin XYZ and direction XYZ; it is
     * normalized internally. ignoreBody is -1 or an index (still validated).
     * Ties prefer bodies, then statics, both in array order. A ray starting
     * inside a solid returns its exit; mesh normals retain triangle winding.
     * Returns null on a miss and throws IllegalArgumentException on invalid
     * inputs. Arrays are copied through JNI; no scene or script integration.
     * Do not mutate input arrays concurrently with this call. */
    public static WorldRayHit raycastWorld(float[] bodies,int[] shapeTypes,float[] shapeData,
        float[] meshVertices,int[] meshIndices,float[] ray,float maxDistance,int ignoreBody) {
        int[] ids=new int[3];float[] geometry=new float[7];
        int status=raycastWorldNative(bodies,shapeTypes,shapeData,meshVertices,meshIndices,ray,maxDistance,ignoreBody,ids,geometry);
        if(status<0)throw new IllegalArgumentException("Invalid native sphere world ray query");
        return status==0?null:new WorldRayHit(ids,geometry);
    }

    /** Up to 64 queries; each 7-float record is origin XYZ, direction XYZ and
     * maximum distance. ignores[i] is -1 or a body index. Copies the world only
     * once per JNI call. Returns one result or null per ray. The entire call
     * fails on any invalid query/world or mesh work-limit violation; there are
     * no partial results. Empty batches still validate the world. */
    public static WorldRayHit[] raycastWorldBatch(float[] bodies,int[] shapeTypes,float[] shapeData,
        float[] meshVertices,int[] meshIndices,float[] rays,int[] ignores) {
        if(rays==null||ignores==null||ignores.length>MAX_WORLD_RAYS||rays.length!=ignores.length*7)
            throw new IllegalArgumentException("Invalid native sphere world ray batch");
        int n=ignores.length;int[] statuses=new int[n],ids=new int[n*3];float[] geometry=new float[n*7];
        if(raycastWorldBatchNative(bodies,shapeTypes,shapeData,meshVertices,meshIndices,rays,ignores,statuses,ids,geometry)<0)
            throw new IllegalArgumentException("Invalid native sphere world ray batch");
        WorldRayHit[] hits=new WorldRayHit[n];
        for(int i=0;i<n;i++)if(statuses[i]==1) {
            int[] oneId={ids[i*3],ids[i*3+1],ids[i*3+2]};float[] oneGeometry=new float[7];
            System.arraycopy(geometry,i*7,oneGeometry,0,7);hits[i]=new WorldRayHit(oneId,oneGeometry);
        }
        return hits;
    }

    /**
     * Fixed step (0,1/30] seconds. Each body contains 13 floats: position XYZ,
     * velocity XYZ, force XYZ, radius, inverse mass, restitution, friction.
     * inverse mass 0 represents an immovable sphere and requires zero velocity.
     * Forces are consumed on success; bodies are unchanged on invalid input.
     * Config: gravity XYZ and restitution velocity threshold. Iterations 1..16.
     * Shape types and 10-float shapeData records use NativeVehicleSimulator's
     * static collider format. Mesh instances share one optional mesh array.
     * At most 128 bodies and 128 static colliders. The native API further limits
     * total mesh vertices, triangles, and per-step triangle work. Returns solver
     * contact visits (not unique pairs). JNI copies all arrays on every call.
     * No angular motion, CCD, joints, or dynamic non-spheres.
     * Do not mutate input arrays concurrently with this call.
     */
    public static int step(float[] bodies,float[] config,int iterations,int[] shapeTypes,float[] shapeData,
        float[] meshVertices,int[] meshIndices,float dt) {
        return step(bodies,config,iterations,shapeTypes,shapeData,meshVertices,meshIndices,null,dt);
    }
    /**
     * Fixed step with bounded, per-pair contact observations (not begin/end events).
     * Each event uses four ints: kind (0 other body, 1 static collider), body A
     * index, body B or collider index, triangle index (-1 for primitives). Seven
     * floats follow: point XYZ, normal XYZ (B to A), and penetration. Arrays
     * must have equal capacity (indices.length/4 == geometry.length/7), at most
     * 256. summary[0] is the number written; summary[1] is the total unique
     * contacts, so a smaller first value reports truncation. Capacity 0 is
     * allowed to count without copying. Unused array elements are unchanged.
     * Contacts capture the first solver visit per pair during this fixed step.
     * Do not alias any output array with an input array or another output.
     * On invalid inputs bodies and outputs remain unchanged. Return value is
     * solver contact visits (including repeats), as in step().
     */
    public static int stepWithContacts(float[] bodies,float[] config,int iterations,int[] shapeTypes,float[] shapeData,
        float[] meshVertices,int[] meshIndices,float[] surfaceMaterials,float dt,
        int[] eventIndices,float[] eventGeometry,int[] eventSummary) {
        int contacts=stepWithContactsNative(bodies,config,iterations,shapeTypes,shapeData,meshVertices,meshIndices,surfaceMaterials,dt,eventIndices,eventGeometry,eventSummary);
        if(contacts<0)throw new IllegalArgumentException("Invalid native sphere world contact step");
        return contacts;
    }

    /** Optional per-collider restitution and friction pairs; null keeps legacy body-only response. */
    public static int step(float[] bodies,float[] config,int iterations,int[] shapeTypes,float[] shapeData,
        float[] meshVertices,int[] meshIndices,float[] surfaceMaterials,float dt) {
        int contacts=stepNative(bodies,config,iterations,shapeTypes,shapeData,meshVertices,meshIndices,surfaceMaterials,dt);
        if(contacts<0)throw new IllegalArgumentException("Invalid native sphere world step");
        return contacts;
    }
}
