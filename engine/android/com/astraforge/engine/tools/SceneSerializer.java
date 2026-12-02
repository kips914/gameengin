package com.astraforge.engine.tools;

import com.astraforge.engine.core.Entity;
import com.astraforge.engine.core.Scene;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * JSON Scene Serializer Tool for exporting and saving mobile 3D scene hierarchies.
 */
public final class SceneSerializer {

    public static String toJson(Scene scene) throws JSONException {
        JSONObject root = new JSONObject();
        root.put("engine", "AstraForge3D");
        root.put("version", "1.0.0");
        root.put("sunAzimuthDeg", scene.sunAzimuthDeg);
        root.put("sunElevationDeg", scene.sunElevationDeg);

        JSONArray arr = new JSONArray();
        for (int i = 0; i < scene.entities.size(); i++) {
            Entity e = scene.entities.get(i);
            JSONObject obj = new JSONObject();
            obj.put("id", e.id);
            obj.put("name", e.name);
            obj.put("meshType", e.meshType);
            obj.put("material", e.material.name);
            obj.put("metallic", e.material.metallic);
            obj.put("roughness", e.material.roughness);
            JSONArray pos = new JSONArray();
            pos.put(e.position.x); pos.put(e.position.y); pos.put(e.position.z);
            obj.put("position", pos);
            arr.put(obj);
        }
        root.put("entities", arr);
        return root.toString(2);
    }
}
