package com.astraforge.engine.tools;

import com.astraforge.engine.graphics.Mesh;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.Reader;
import java.util.ArrayList;
import java.util.List;

/**
 * Wavefront .OBJ ASCII 3D Model Importer Tool for loading custom external 3D assets into AstraForge.
 */
public final class ObjMeshLoader {

    public static Mesh loadFromReader(Reader reader) throws IOException {
        List<float[]> positions = new ArrayList<float[]>();
        List<float[]> normals = new ArrayList<float[]>();
        List<float[]> uvs = new ArrayList<float[]>();
        List<Float> interleaved = new ArrayList<Float>();
        List<Short> indices = new ArrayList<Short>();

        BufferedReader br = new BufferedReader(reader);
        String line;
        while ((line = br.readLine()) != null) {
            line = line.trim();
            if (line.isEmpty() || line.startsWith("#")) continue;
            String[] tok = line.split("\\s+");
            if ("v".equals(tok[0]) && tok.length >= 4) {
                positions.add(new float[] {
                    Float.parseFloat(tok[1]), Float.parseFloat(tok[2]), Float.parseFloat(tok[3])
                });
            } else if ("vn".equals(tok[0]) && tok.length >= 4) {
                normals.add(new float[] {
                    Float.parseFloat(tok[1]), Float.parseFloat(tok[2]), Float.parseFloat(tok[3])
                });
            } else if ("vt".equals(tok[0]) && tok.length >= 3) {
                uvs.add(new float[] {
                    Float.parseFloat(tok[1]), Float.parseFloat(tok[2])
                });
            } else if ("f".equals(tok[0]) && tok.length >= 4) {
                short[] faceVerts = new short[tok.length - 1];
                for (int i = 1; i < tok.length; i++) {
                    String[] sub = tok[i].split("/");
                    int vi = Integer.parseInt(sub[0]) - 1;
                    int ti = (sub.length > 1 && !sub[1].isEmpty()) ? Integer.parseInt(sub[1]) - 1 : -1;
                    int ni = (sub.length > 2 && !sub[2].isEmpty()) ? Integer.parseInt(sub[2]) - 1 : -1;

                    float[] p = positions.get(Math.max(0, vi));
                    float[] n = (ni >= 0 && ni < normals.size()) ? normals.get(ni) : new float[] { 0f, 1f, 0f };
                    float[] t = (ti >= 0 && ti < uvs.size()) ? uvs.get(ti) : new float[] { 0f, 0f };

                    short idx = (short) (interleaved.size() / 8);
                    interleaved.add(p[0]); interleaved.add(p[1]); interleaved.add(p[2]);
                    interleaved.add(n[0]); interleaved.add(n[1]); interleaved.add(n[2]);
                    interleaved.add(t[0]); interleaved.add(t[1]);
                    faceVerts[i - 1] = idx;
                }
                for (int k = 1; k + 1 < faceVerts.length; k++) {
                    indices.add(faceVerts[0]);
                    indices.add(faceVerts[k]);
                    indices.add(faceVerts[k + 1]);
                }
            }
        }

        float[] vArr = new float[interleaved.size()];
        for (int i = 0; i < vArr.length; i++) vArr[i] = interleaved.get(i);
        short[] iArr = new short[indices.size()];
        for (int i = 0; i < iArr.length; i++) iArr[i] = indices.get(i);
        return new Mesh(vArr, iArr, null);
    }
}
