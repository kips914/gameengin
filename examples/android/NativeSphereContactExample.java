package com.astraforge.example;

import com.astraforge.engine.core.NativeSphereWorld;

/** Programmatic example, not wired to exported project scripts or demo physics. */
public final class NativeSphereContactExample {
    private NativeSphereContactExample() {}
    public static int stepOnce() {
        float[] bodies={0,.49f,0,0,-1,0,0,0,0,.5f,1,0,.5f};
        float[] config={0,-9.81f,0,.5f};
        int[] types={0};float[] floor={0,-.5f,0,0,0,0,1,5,.5f,5};
        int[] events=new int[16*4],summary=new int[2];float[] geometry=new float[16*7];
        NativeSphereWorld.stepWithContacts(bodies,config,4,types,floor,null,null,null,1f/120f,events,geometry,summary);
        // summary[0] is written entries; summary[1] also counts truncated ones.
        return summary[0];
    }
}
