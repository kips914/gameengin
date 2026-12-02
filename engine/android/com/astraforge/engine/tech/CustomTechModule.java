package com.astraforge.engine.tech;

import com.astraforge.engine.core.AstraEngine;
import com.astraforge.engine.graphics.ShaderProgram;

/**
 * Pluggable Custom Technology interface for AstraForge 3D Mobile Engine.
 * Allows built-in and developer-authored custom rendering/physics/optimization
 * technologies (such as LiteRay™ and HyperOpt™) to hook directly into the frame pipeline.
 */
public interface CustomTechModule {
    String getId();
    String getDisplayName();
    String getDescription();
    boolean isEnabled();
    void setEnabled(boolean enabled);
    void onFrameUpdate(AstraEngine engine, float dt);
    void onApplyShaderUniforms(ShaderProgram pbrShader, AstraEngine engine);
    float getLastCpuTimeMs();
}
