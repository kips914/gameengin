package com.astraforge.engine.graphics;

import com.astraforge.engine.core.Entity;
import com.astraforge.engine.math.Vec3;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;

/** Stable far-to-near order for screen-space glass compositing. */
public final class GlassRenderQueue {
    private GlassRenderQueue() {}
    private static double distanceSquared(Entity e,Vec3 camera) {
        double x=(double)e.position.x-camera.x,y=(double)e.position.y-camera.y,z=(double)e.position.z-camera.z;
        return x*x+y*y+z*z;
    }
    public static void sort(List<Entity> items,final Vec3 camera) {
        Collections.sort(items,new Comparator<Entity>() {
            public int compare(Entity a,Entity b) {
                return Double.compare(distanceSquared(b,camera),distanceSquared(a,camera));
            }
        });
    }
}
