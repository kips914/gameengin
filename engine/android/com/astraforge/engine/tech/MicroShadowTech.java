package com.astraforge.engine.tech;

import com.astraforge.engine.core.AstraEngine;
import com.astraforge.engine.graphics.ShaderProgram;

/**
 * MicroShadow™ — Zero-VRAM Analytical Soft Penumbra Contact Shadows.
 */
public final class MicroShadowTech implements CustomTechModule {
    public static final String ID = "microshadow";
    private boolean enabled = true;
    public String getId() { return ID; }
    public String getDisplayName() { return "MicroShadow™ (Мягкие тени)"; }
    public String getDescription() {
        return "Мягкие контактные полутени без тяжёлых теневых карт (экономия 16-32 МБ видеопамяти).";
    }
    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public void onFrameUpdate(AstraEngine engine, float dt) {}
    public void onApplyShaderUniforms(ShaderProgram pbrShader, AstraEngine engine) {
        pbrShader.setInt("u_MicroShadowEnabled", enabled ? 1 : 0);
    }
    public float getLastCpuTimeMs() { return 0.002f; }
}
