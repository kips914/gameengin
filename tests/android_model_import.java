import com.astraforge.engine.tools.BoundedModelInput;
import com.astraforge.engine.tools.ModelAssetLoader;
import com.astraforge.engine.graphics.Mesh;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;

public class android_model_import {
    private static void check(boolean v) { if (!v) throw new AssertionError(); }
    private static Mesh load(String name, String text) throws Exception {
        byte[] input = BoundedModelInput.read(new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8)));
        return ModelAssetLoader.loadFromBytes(name, input);
    }
    public static void main(String[] args) throws Exception {
        Mesh obj=load("test.obj","v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n");
        check(obj.indices.length==3 && obj.vertices.length==24);
        Mesh json=load("test.json","{\"vertices\":[0,0,0,1,0,0,0,1,0],\"indices\":[0,1,2]}");
        check(json.indices.length==3 && json.vertices.length==24);
        Mesh fbx=load("test.fbx","Vertices: *9 { a: 0,0,0,1,0,0,0,1,0 }\nPolygonVertexIndex: *3 { a: 0,1,-3 }");
        check(fbx.indices.length==3 && fbx.vertices.length==24);
        try {load("broken.obj","bad\n");throw new AssertionError();}catch(IllegalArgumentException expected) {}
        System.out.println("Android model importer: OBJ, JSON, ASCII FBX and invalid input on host OK");
    }
}
