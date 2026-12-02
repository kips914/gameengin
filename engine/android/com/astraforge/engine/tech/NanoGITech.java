package com.astraforge.engine.tech;

import com.astraforge.engine.core.AstraEngine;
import com.astraforge.engine.graphics.ShaderProgram;

/**
 * NanoGI™ — Analytical Sky-Ground Hemisphere & Proximity Bounce Global Illumination.
 */
public final class NanoGITech implements CustomTechModule {
    public static final String ID = "nanogi";
    private boolean enabled = true;
    public String getId() { return ID; }
    public String getDisplayName() { return "NanoGI™ (Глобальное освещение)"; }
    public String getDescription() {
        return "Сверхлёгкое аналитическое непрямое освещение от неба и отражённого света пола.";
    }
    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public void onFrameUpdate(AstraEngine engine, float dt) {}
    public void onApplyShaderUniforms(ShaderProgram pbrShader, AstraEngine engine) {
        pbrShader.setInt("u_NanoGIEnabled", enabled ? 1 : 0);
    }
    public float getLastCpuTimeMs() { return 0.002f; }
}
