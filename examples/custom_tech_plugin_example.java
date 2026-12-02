package com.astraforge.examples;

import com.astraforge.engine.core.AstraEngine;
import com.astraforge.engine.graphics.ShaderProgram;
import com.astraforge.engine.tech.CustomTechModule;

/**
 * Пример создания собственной кастомной технологии для движка AstraForge 3D!
 * Демонстрирует подключение модуля ThermalGuardTech через engine.registerCustomTech(...).
 */
public final class ThermalGuardTechExample implements CustomTechModule {
    private boolean enabled = true;
    private float batteryEcoTimer = 0f;

    public String getId() {
        return "thermal_guard";
    }

    public String getDisplayName() {
        return "ThermalGuard™ (Защита от перегрева)";
    }

    public String getDescription() {
        return "Плавное снижение нагрузки на шейдеры при длительных игровых сессиях на смартфоне.";
    }

    public boolean isEnabled() {
        return enabled;
    }

    public void setEnabled(boolean enabled) {
        this.enabled = enabled;
    }

    public void onFrameUpdate(AstraEngine engine, float dt) {
        if (!enabled) return;
        batteryEcoTimer += dt;
        // Пример: если FPS падает ниже 45, автоматически активируем HyperOpt™
        if (engine.profiler.currentFps < 45.0f && !engine.hyperOptTech.isEnabled()) {
            engine.hyperOptTech.setEnabled(true);
        }
    }

    public void onApplyShaderUniforms(ShaderProgram pbrShader, AstraEngine engine) {
        // Здесь можно передавать собственные uniform-переменные в GLSL шейдеры движка
    }

    public float getLastCpuTimeMs() {
        return 0.003f;
    }
}
