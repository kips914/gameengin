package com.astraforge.example;
import com.astraforge.engine.core.NativeSphereWorld;
/** Standalone read-only query; not exported-scene or script integration. */
public final class NativeSphereWorldRayExample {
    private NativeSphereWorldRayExample() {}
    public static float demo() {
        float[] bodies={0,1,0,0,0,0,0,0,0,.5f,1,0,.5f};
        int[] types={0};float[] floor={0,-.5f,0,0,0,0,1,5,.5f,5};
        NativeSphereWorld.WorldRayHit hit=NativeSphereWorld.raycastWorld(bodies,types,floor,null,null,new float[]{0,4,0,0,-1,0},10,-1);
        if(hit==null || hit.kind!=NativeSphereWorld.HIT_BODY || hit.index!=0)throw new IllegalStateException("Expected sphere hit");
        NativeSphereWorld.WorldRayHit[] batch=NativeSphereWorld.raycastWorldBatch(bodies,types,floor,null,null,
            new float[]{0,4,0,0,-1,0,10, 0,4,0,0,-1,0,10},new int[]{-1,0});
        if(batch[0]==null || batch[0].kind!=NativeSphereWorld.HIT_BODY || batch[1]==null || batch[1].kind!=NativeSphereWorld.HIT_STATIC)
            throw new IllegalStateException("Expected sphere then floor");
        return hit.distance;
    }
}
