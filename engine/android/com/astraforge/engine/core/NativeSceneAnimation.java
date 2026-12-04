package com.astraforge.engine.core;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;

/** JNI bridge to the same C++ project animation evaluator used by Windows. */
final class NativeSceneAnimation {
    private static final int NODE_BYTES=60, KEY_BYTES=44;
    private final ByteBuffer nodes, keys, output;
    private final FloatBuffer matrices;
    private final int count;

    private static native boolean evaluateNative(ByteBuffer nodes, ByteBuffer keys, int count, double time, ByteBuffer output);

    NativeSceneAnimation(ProjectAnimation.Node[] source) {
        System.loadLibrary("astracore");
        if (source == null || source.length > 256) throw new IllegalArgumentException("Invalid project nodes");
        count=source.length;
        int total=0;
        for (int i=0;i<count;i++) {
            ProjectAnimation.Node n=source[i];
            if(n==null || n.keys==null || n.keys.length>64) throw new IllegalArgumentException("Invalid project keys");
            total+=n.keys.length;
        }
        nodes=ByteBuffer.allocateDirect(count*NODE_BYTES).order(ByteOrder.nativeOrder());
        keys=ByteBuffer.allocateDirect(total*KEY_BYTES).order(ByteOrder.nativeOrder());
        output=ByteBuffer.allocateDirect(count*16*4).order(ByteOrder.nativeOrder());
        matrices=output.asFloatBuffer();
        int first=0;
        for(int i=0;i<count;i++) {
            ProjectAnimation.Node n=source[i];
            nodes.putInt(n.parent);
            putVec(nodes,n.position);putVec(nodes,n.rotation);putVec(nodes,n.scale);
            nodes.putDouble(n.duration).putInt(n.loop?1:0).putInt(first).putInt(n.keys.length);
            for (ProjectAnimation.Key key:n.keys) {
                if(key==null)throw new IllegalArgumentException("Invalid project key");
                keys.putDouble(key.time);putVec(keys,key.position);putVec(keys,key.rotation);putVec(keys,key.scale);
            }
            first+=n.keys.length;
        }
        nodes.rewind();keys.rewind();
    }
    private static void putVec(ByteBuffer dest, float[] v) {
        if(v==null || v.length!=3)throw new IllegalArgumentException("Expected vector of length 3");
        dest.putFloat(v[0]).putFloat(v[1]).putFloat(v[2]);
    }
    void evaluate(double time, float[][] world) {
        if(!evaluateNative(nodes,keys,count,time,output)) throw new IllegalStateException("Invalid native project animation data");
        matrices.position(0);
        for(int i=0;i<count;i++) matrices.get(world[i],0,16);
    }
}
