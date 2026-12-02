package com.astraforge.engine.tech;

import com.astraforge.engine.core.AstraEngine;
import com.astraforge.engine.graphics.ShaderProgram;
import java.util.ArrayList;
import java.util.List;

/**
 * Registry and lifecycle pipeline for Custom Engine Technologies.
 */
public final class CustomTechRegistry {
    private final List<CustomTechModule> modules = new ArrayList<CustomTechModule>();

    public void register(CustomTechModule module) {
        for (int i = 0; i < modules.size(); i++) {
            if (modules.get(i).getId().equals(module.getId())) {
                modules.set(i, module);
                return;
            }
        }
        modules.add(module);
    }

    public CustomTechModule get(String id) {
        for (int i = 0; i < modules.size(); i++) {
            CustomTechModule m = modules.get(i);
            if (m.getId().equals(id)) return m;
        }
        return null;
    }

    public List<CustomTechModule> getAll() {
        return modules;
    }

    public void updateAll(AstraEngine engine, float dt) {
        for (int i = 0; i < modules.size(); i++) {
            modules.get(i).onFrameUpdate(engine, dt);
        }
    }

    public void applyUniformsAll(ShaderProgram shader, AstraEngine engine) {
        for (int i = 0; i < modules.size(); i++) {
            modules.get(i).onApplyShaderUniforms(shader, engine);
        }
    }
}
