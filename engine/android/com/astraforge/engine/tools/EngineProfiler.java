package com.astraforge.engine.tools;

/**
 * Rolling frame interval, worst-frame FPS, physics time and renderer counters.
 * CPU is GL-thread CPU time; heap fields are Java and native allocations, not VRAM.
 */
public final class EngineProfiler {
    public volatile float currentFps = 60.0f;
    public volatile float avgFrameTimeMs = 16.6f;
    public volatile float minFpsWindow = 60.0f;
    /** Legacy alias; measures elapsed time, not thread CPU time. */
    @Deprecated public volatile float physicsCpuMs = 0f;
    public volatile float physicsWallMs = 0f;
    public volatile float customTechCpuMs = 0f;
    public volatile float threadCpuMs = -1f;
    public volatile float workWallMs = -1f;
    /** Asynchronously completed GPU render query, or -1 when unavailable. */
    public volatile float gpuRenderMs = -1f;
    public volatile long javaHeapUsedBytes = -1;
    public volatile long nativeHeapAllocatedBytes = -1;
    /** Approximate proportional set size (PSS) of this process, not VRAM. */
    public volatile long processPssBytes = -1;
    public volatile boolean hasFrameSamples = false;
    private boolean hasRenderSample = false;
    private boolean hasPhysicsSample = false, hasTechSample = false;
    public volatile int drawCalls = 0;
    public volatile int activeTriangles = 0;
    public volatile int renderWidth = 0;
    public volatile int renderHeight = 0;

    /** Immutable, safely published measurements from one GL-thread update.
     * Some measurements (GPU and memory) are sampled asynchronously and may
     * be older than the frame; -1 means not available. */
    public static final class Snapshot {
        public final boolean hasFrameSamples, hasRenderSamples;
        public final float fps, frameMs, physicsWallMs, threadCpuMs, workWallMs, gpuRenderMs;
        public final long javaHeapUsedBytes, nativeHeapAllocatedBytes, processPssBytes;
        public final int drawCalls, activeTriangles, renderWidth, renderHeight;
        private Snapshot(EngineProfiler p) {
            hasFrameSamples=p.hasFrameSamples;hasRenderSamples=p.hasRenderSample;fps=p.currentFps;frameMs=p.avgFrameTimeMs;
            physicsWallMs=p.hasPhysicsSample?p.physicsWallMs:-1f;
            threadCpuMs=p.threadCpuMs;workWallMs=p.workWallMs;gpuRenderMs=p.gpuRenderMs;
            javaHeapUsedBytes=p.javaHeapUsedBytes;nativeHeapAllocatedBytes=p.nativeHeapAllocatedBytes;processPssBytes=p.processPssBytes;
            drawCalls=p.drawCalls;activeTriangles=p.activeTriangles;renderWidth=p.renderWidth;renderHeight=p.renderHeight;
        }
    }
    private volatile Snapshot latest=new Snapshot(this);
    public Snapshot snapshot(){return latest;}

    private int framesAccum = 0;
    private float timeAccumSec = 0f;
    private float worstFrameSec = 0f;

    public void recordWork(float cpuMs, float wallMs) {
        threadCpuMs = Float.isNaN(cpuMs) || Float.isInfinite(cpuMs) || cpuMs < 0 ? -1f : cpuMs;
        workWallMs = Float.isNaN(wallMs) || Float.isInfinite(wallMs) || wallMs < 0 ? -1f : wallMs;
    }
    public void recordGpu(float ms) {gpuRenderMs=Float.isNaN(ms)||Float.isInfinite(ms)||ms<0 ? -1f : ms;}
    public void recordMemory(long javaBytes, long nativeBytes) { recordMemory(javaBytes,nativeBytes,-1); }
    public void recordMemory(long javaBytes, long nativeBytes, long pssBytes) {
        javaHeapUsedBytes = javaBytes >= 0 ? javaBytes : -1;
        nativeHeapAllocatedBytes = nativeBytes >= 0 ? nativeBytes : -1;
        processPssBytes = pssBytes >= 0 ? pssBytes : -1;
    }

    public void recordFrame(float dtSec, float physMs, float techMs, int draws, int tris, int rw, int rh) {
        if (!Float.isNaN(physMs) && !Float.isInfinite(physMs) && physMs >= 0) {
            physicsWallMs = hasPhysicsSample ? physicsWallMs * 0.85f + physMs * 0.15f : physMs;
            physicsCpuMs = physicsWallMs;hasPhysicsSample = true;
        } else hasPhysicsSample = false;
        if (!Float.isNaN(techMs) && !Float.isInfinite(techMs) && techMs >= 0) {
            customTechCpuMs = hasTechSample ? customTechCpuMs * 0.85f + techMs * 0.15f : techMs;
            hasTechSample = true;
        } else hasTechSample = false;
        hasRenderSample=true;
        drawCalls = draws;
        activeTriangles = tris;
        renderWidth = rw;
        renderHeight = rh;

        if (Float.isNaN(dtSec) || Float.isInfinite(dtSec) || dtSec <= 0f || dtSec > 1.0f) {
            hasFrameSamples=false;framesAccum=0;timeAccumSec=0f;worstFrameSec=0f;
            latest=new Snapshot(this);
            return;
        }
        framesAccum++;
        timeAccumSec += dtSec;
        if (dtSec > worstFrameSec) worstFrameSec = dtSec;
        if (timeAccumSec >= 0.30f) {
            hasFrameSamples = true;
            currentFps = framesAccum / timeAccumSec;
            avgFrameTimeMs = (timeAccumSec * 1000.0f) / Math.max(1, framesAccum);
            minFpsWindow = worstFrameSec > 1e-4f ? (1.0f / worstFrameSec) : currentFps;
            framesAccum = 0;
            timeAccumSec = 0f;
            worstFrameSec = 0f;
        }
        latest=new Snapshot(this);
    }
}
