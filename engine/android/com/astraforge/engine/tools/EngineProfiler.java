package com.astraforge.engine.tools;

/**
 * Real-Time Mobile Engine Profiler tracking rolling FPS, 1% Low FPS, Frame Time (ms),
 * Physics CPU Time (ms), Active Triangles, Draw Calls, and Custom Tech savings.
 */
public final class EngineProfiler {
    public float currentFps = 60.0f;
    public float avgFrameTimeMs = 16.6f;
    public float minFpsWindow = 60.0f;
    public float physicsCpuMs = 0.1f;
    public float customTechCpuMs = 0.03f;
    public int drawCalls = 0;
    public int activeTriangles = 0;
    public int renderWidth = 0;
    public int renderHeight = 0;

    private int framesAccum = 0;
    private float timeAccumSec = 0f;
    private float worstFrameSec = 0f;

    public void recordFrame(float dtSec, float physMs, float techMs, int draws, int tris, int rw, int rh) {
        if (dtSec <= 0f || dtSec > 1.0f) return;
        framesAccum++;
        timeAccumSec += dtSec;
        if (dtSec > worstFrameSec) worstFrameSec = dtSec;

        physicsCpuMs = physicsCpuMs * 0.85f + physMs * 0.15f;
        customTechCpuMs = customTechCpuMs * 0.85f + techMs * 0.15f;
        drawCalls = draws;
        activeTriangles = tris;
        renderWidth = rw;
        renderHeight = rh;

        if (timeAccumSec >= 0.30f) {
            currentFps = framesAccum / timeAccumSec;
            avgFrameTimeMs = (timeAccumSec * 1000.0f) / Math.max(1, framesAccum);
            minFpsWindow = worstFrameSec > 1e-4f ? (1.0f / worstFrameSec) : currentFps;
            framesAccum = 0;
            timeAccumSec = 0f;
            worstFrameSec = 0f;
        }
    }
}
