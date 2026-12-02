package com.astraforge.engine.core;

import com.astraforge.engine.math.Vec3;
import java.util.ArrayList;
import java.util.List;

/**
 * 3D Scene container managing Entities, Sun Directional Light, and Environment state.
 */
public final class Scene {
    public final List<Entity> entities = new ArrayList<Entity>();
    public final Vec3 sunDirection = new Vec3(0.52f, 0.76f, 0.39f);
    public float sunAzimuthDeg = 42.0f;
    public float sunElevationDeg = 52.0f;
    public boolean animateSatellites = true;

    private int nextEntityId = 1;

    public Scene() {
        updateSunVector();
    }

    public int allocateId() {
        return nextEntityId++;
    }

    public void addEntity(Entity e) {
        entities.add(e);
    }

    public Entity findById(int id) {
        for (int i = 0; i < entities.size(); i++) {
            Entity e = entities.get(i);
            if (e.id == id) return e;
        }
        return null;
    }

    public void updateSunVector() {
        float az = (float) Math.toRadians(sunAzimuthDeg);
        float el = (float) Math.toRadians(Math.max(8.0f, Math.min(85.0f, sunElevationDeg)));
        float cosEl = (float) Math.cos(el);
        sunDirection.set(
            (float) Math.cos(az) * cosEl,
            (float) Math.sin(el),
            (float) Math.sin(az) * cosEl
        ).normalizeLocal();
    }
}
