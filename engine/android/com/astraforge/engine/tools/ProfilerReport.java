package com.astraforge.engine.tools;

/** Versioned, platform-neutral metric names; unavailable values are JSON null. */
public final class ProfilerReport {
    private ProfilerReport() {}
    private static String number(float n) {return Float.isNaN(n)||Float.isInfinite(n)||n<0 ? "null" : Float.toString(n);}
    private static String number(long n) {return n<0 || n>9007199254740991L ? "null" : Long.toString(n);}
    private static String counter(boolean valid,int n) {return valid ? number((long)n) : "null";}
    public static String toJson(EngineProfiler.Snapshot p) {
        if(p==null)throw new IllegalArgumentException("Missing profiler snapshot");
        StringBuilder s=new StringBuilder(512);
        s.append("{\"format\":\"AstraForgeProfiler\",\"version\":1,\"platform\":\"android\",\"metrics\":{");
        s.append("\"fps\":").append(p.hasFrameSamples?number(p.fps):"null");
        s.append(",\"frameMs\":").append(p.hasFrameSamples?number(p.frameMs):"null");
        s.append(",\"renderThreadCpuMs\":").append(number(p.threadCpuMs));
        s.append(",\"frameWorkWallMs\":").append(number(p.workWallMs));
        s.append(",\"gpuRenderMs\":").append(number(p.gpuRenderMs));
        s.append(",\"physicsWallMs\":").append(number(p.physicsWallMs));
        s.append(",\"projectPhysicsWallMs\":null,\"jsHeapBytes\":null");
        s.append(",\"javaHeapBytes\":").append(number(p.javaHeapUsedBytes));
        s.append(",\"nativeHeapBytes\":").append(number(p.nativeHeapAllocatedBytes));
        s.append(",\"processPssBytes\":").append(number(p.processPssBytes));
        s.append(",\"processWorkingSetBytes\":null");
        s.append(",\"drawCalls\":").append(counter(p.hasRenderSamples,p.drawCalls));
        s.append(",\"triangles\":").append(counter(p.hasRenderSamples,p.activeTriangles));
        s.append(",\"renderWidth\":").append(counter(p.hasRenderSamples,p.renderWidth));
        s.append(",\"renderHeight\":").append(counter(p.hasRenderSamples,p.renderHeight));
        return s.append("}}").toString();
    }
}
