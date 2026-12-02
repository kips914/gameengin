package com.astraforge.engine.tools;

import com.astraforge.engine.core.Entity;
import com.astraforge.engine.graphics.Mesh;
import com.astraforge.engine.math.Quat;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.Inflater;

/**
 * Universal 3D Model Importer (.OBJ, .FBX ASCII + Binary Kaydara, .JSON) &
 * AnimGraph™ Keyframe + GPU Skeletal Wave Animation Controller for Android OpenGL ES 3.0!
 */
public final class ModelAssetLoader {

    public static final int SAMPLE_OBJ_STARSHIP  = 0;
    public static final int SAMPLE_FBX_MECHACORE = 1;
    public static final int SAMPLE_JSON_ASTRABOT = 2;

    public static final int ANIM_OFF          = 0;
    public static final int ANIM_IDLE_FLOAT   = 1;
    public static final int ANIM_SPIN_SHOW    = 2;
    public static final int ANIM_HOP_WALK     = 3;
    public static final int ANIM_SKELETAL_GPU = 4;

    public static final class AnimationController {
        public int mode = ANIM_OFF;
        public float speed = 1.0f;
        public float animTime = 0f;
        public float baseScale = 1.0f;
        public float gpuWaveAmp = 0f;
        public float gpuWavePhase = 0f;
        private final Quat tmpQ = new Quat();

        public void update(Entity hero, float dt, float floorY, boolean gravityEnabled) {
            if (mode == ANIM_OFF || hero == null) {
                gpuWaveAmp = 0f;
                return;
            }
            animTime += dt * speed;
            gpuWavePhase = animTime * 4.2f;
            gpuWaveAmp = (mode == ANIM_SKELETAL_GPU) ? 0.24f : 0f;

            if (gravityEnabled && mode != ANIM_SKELETAL_GPU) return;

            float restY = 0.18f;
            if (mode == ANIM_IDLE_FLOAT) {
                hero.position.y = restY + (float) Math.sin(animTime * 2.4f) * 0.22f;
                float p = baseScale * (1.0f + (float) Math.sin(animTime * 4.8f) * 0.06f);
                hero.scale.set(p, p, p);
                tmpQ.setFromAxisAngle(0f, 1f, 0f, animTime * 0.9f);
                hero.rotation.set(tmpQ);
            } else if (mode == ANIM_SPIN_SHOW) {
                hero.position.y = restY + (float) Math.sin(animTime * 1.8f) * 0.08f;
                tmpQ.setFromAxisAngle(0f, 1f, 0f, animTime * 2.2f);
                hero.rotation.set(tmpQ);
            } else if (mode == ANIM_HOP_WALK) {
                float hop = Math.abs((float) Math.sin(animTime * 4.2f));
                hero.position.y = (floorY + 0.68f * baseScale) + hop * 0.52f;
                hero.position.x = (float) Math.sin(animTime * 2.1f) * 0.60f;
                float sy = baseScale * (0.88f + hop * 0.22f);
                float sxz = baseScale * (1.08f - hop * 0.10f);
                hero.scale.set(sxz, sy, sxz);
                tmpQ.setFromAxisAngle(0f, 0f, 1f, (float) Math.cos(animTime * 4.2f) * 0.18f);
                hero.rotation.set(tmpQ);
            } else if (mode == ANIM_SKELETAL_GPU && !gravityEnabled) {
                tmpQ.setFromAxisAngle(0f, 1f, 0f, animTime * 0.75f);
                hero.rotation.set(tmpQ);
            }
        }
    }

    public static byte[] readAllBytes(InputStream in) throws IOException {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) != -1) bos.write(buf, 0, n);
        return bos.toByteArray();
    }

    public static Mesh loadFromBytes(String fileName, byte[] data) throws Exception {
        String lower = fileName != null ? fileName.toLowerCase() : "";
        if (lower.endsWith(".fbx") || startsWithKaydara(data)) {
            return parseFbxBytes(data);
        } else if (lower.endsWith(".json")) {
            return parseJsonText(new String(data, StandardCharsets.UTF_8));
        }
        return parseObjText(new String(data, StandardCharsets.UTF_8));
    }

    private static boolean startsWithKaydara(byte[] b) {
        if (b == null || b.length < 18) return false;
        String hdr = new String(b, 0, 18, StandardCharsets.US_ASCII);
        return hdr.startsWith("Kaydara FBX Binary");
    }

    private static Mesh finalizeIndexed(List<Float> pos, List<Float> norm, List<Float> uvs, List<Integer> tris) {
        int vCount = Math.min(65530, pos.size() / 3);
        if (vCount == 0 || tris.size() < 3) {
            throw new IllegalArgumentException("Empty 3D model geometry");
        }
        float minX = 1e9f, minY = 1e9f, minZ = 1e9f;
        float maxX = -1e9f, maxY = -1e9f, maxZ = -1e9f;
        for (int i = 0; i < vCount * 3; i += 3) {
            float x = pos.get(i), y = pos.get(i + 1), z = pos.get(i + 2);
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y < minY) minY = y; if (y > maxY) maxY = y;
            if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
        }
        float cx = (minX + maxX) * 0.5f, cy = (minY + maxY) * 0.5f, cz = (minZ + maxZ) * 0.5f;
        float span = Math.max(1e-5f, Math.max(maxX - minX, Math.max(maxY - minY, maxZ - minZ)));
        float sc = 1.36f / span;

        float[] pArr = new float[vCount * 3];
        for (int i = 0; i < vCount * 3; i += 3) {
            pArr[i] = (pos.get(i) - cx) * sc;
            pArr[i + 1] = (pos.get(i + 1) - cy) * sc;
            pArr[i + 2] = (pos.get(i + 2) - cz) * sc;
        }

        float[] nArr = new float[vCount * 3];
        if (norm != null && norm.size() >= vCount * 3) {
            for (int i = 0; i < vCount * 3; i++) nArr[i] = norm.get(i);
        } else {
            for (int i = 0; i + 2 < tris.size(); i += 3) {
                int i0 = tris.get(i), i1 = tris.get(i + 1), i2 = tris.get(i + 2);
                if (i0 >= vCount || i1 >= vCount || i2 >= vCount) continue;
                float ax = pArr[i1 * 3] - pArr[i0 * 3], ay = pArr[i1 * 3 + 1] - pArr[i0 * 3 + 1], az = pArr[i1 * 3 + 2] - pArr[i0 * 3 + 2];
                float bx = pArr[i2 * 3] - pArr[i0 * 3], by = pArr[i2 * 3 + 1] - pArr[i0 * 3 + 1], bz = pArr[i2 * 3 + 2] - pArr[i0 * 3 + 2];
                float nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
                nArr[i0 * 3] += nx; nArr[i0 * 3 + 1] += ny; nArr[i0 * 3 + 2] += nz;
                nArr[i1 * 3] += nx; nArr[i1 * 3 + 1] += ny; nArr[i1 * 3 + 2] += nz;
                nArr[i2 * 3] += nx; nArr[i2 * 3 + 1] += ny; nArr[i2 * 3 + 2] += nz;
            }
            for (int i = 0; i < vCount * 3; i += 3) {
                float l = (float) Math.sqrt(nArr[i] * nArr[i] + nArr[i + 1] * nArr[i + 1] + nArr[i + 2] * nArr[i + 2]);
                if (l > 1e-6f) { nArr[i] /= l; nArr[i + 1] /= l; nArr[i + 2] /= l; }
                else nArr[i + 1] = 1f;
            }
        }

        float[] vBuf = new float[vCount * 8];
        for (int v = 0; v < vCount; v++) {
            int p3 = v * 3, dst = v * 8;
            vBuf[dst] = pArr[p3]; vBuf[dst + 1] = pArr[p3 + 1]; vBuf[dst + 2] = pArr[p3 + 2];
            vBuf[dst + 3] = nArr[p3]; vBuf[dst + 4] = nArr[p3 + 1]; vBuf[dst + 5] = nArr[p3 + 2];
            if (uvs != null && uvs.size() >= (v + 1) * 2) {
                vBuf[dst + 6] = uvs.get(v * 2);
                vBuf[dst + 7] = uvs.get(v * 2 + 1);
            } else {
                vBuf[dst + 6] = pArr[p3] * 0.75f + 0.5f;
                vBuf[dst + 7] = pArr[p3 + 1] * 0.75f + 0.5f;
            }
        }

        List<Short> validIdx = new ArrayList<Short>();
        for (int i = 0; i + 2 < tris.size(); i += 3) {
            int a = tris.get(i), b = tris.get(i + 1), c = tris.get(i + 2);
            if (a < vCount && b < vCount && c < vCount) {
                validIdx.add((short) a); validIdx.add((short) b); validIdx.add((short) c);
            }
        }
        short[] iArr = new short[validIdx.size()];
        for (int i = 0; i < iArr.length; i++) iArr[i] = validIdx.get(i);

        int triCount = iArr.length / 3;
        int wTris = Math.min(triCount, 4000);
        short[] wArr = new short[wTris * 6];
        for (int t = 0; t < wTris; t++) {
            short a = iArr[t * 3], b = iArr[t * 3 + 1], c = iArr[t * 3 + 2];
            wArr[t * 6] = a; wArr[t * 6 + 1] = b;
            wArr[t * 6 + 2] = b; wArr[t * 6 + 3] = c;
            wArr[t * 6 + 4] = c; wArr[t * 6 + 5] = a;
        }
        return new Mesh(vBuf, iArr, wArr);
    }

    public static Mesh parseObjText(String text) {
        List<Float> rawP = new ArrayList<Float>(), rawT = new ArrayList<Float>(), rawN = new ArrayList<Float>();
        List<Float> outP = new ArrayList<Float>(), outT = new ArrayList<Float>(), outN = new ArrayList<Float>();
        List<Integer> outIdx = new ArrayList<Integer>();
        Map<String, Integer> map = new HashMap<String, Integer>();

        String[] lines = text.split("\\r?\\n");
        for (int l = 0; l < lines.length; l++) {
            String line = lines[l].trim();
            if (line.isEmpty() || line.charAt(0) == '#') continue;
            String[] tok = line.split("\\s+");
            if ("v".equals(tok[0]) && tok.length >= 4) {
                rawP.add(Float.parseFloat(tok[1])); rawP.add(Float.parseFloat(tok[2])); rawP.add(Float.parseFloat(tok[3]));
            } else if ("vt".equals(tok[0]) && tok.length >= 3) {
                rawT.add(Float.parseFloat(tok[1])); rawT.add(Float.parseFloat(tok[2]));
            } else if ("vn".equals(tok[0]) && tok.length >= 4) {
                rawN.add(Float.parseFloat(tok[1])); rawN.add(Float.parseFloat(tok[2])); rawN.add(Float.parseFloat(tok[3]));
            } else if ("f".equals(tok[0]) && tok.length >= 4) {
                int[] poly = new int[tok.length - 1];
                int vTot = rawP.size() / 3, tTot = rawT.size() / 2, nTot = rawN.size() / 3;
                for (int k = 1; k < tok.length; k++) {
                    Integer cached = map.get(tok[k]);
                    if (cached == null) {
                        String[] sub = tok[k].split("/");
                        int vi = Integer.parseInt(sub[0]);
                        vi = (vi < 0 ? vTot + vi : vi - 1) * 3;
                        outP.add(rawP.get(Math.max(0, vi)));
                        outP.add(rawP.get(Math.max(0, vi + 1)));
                        outP.add(rawP.get(Math.max(0, vi + 2)));

                        if (sub.length > 1 && !sub[1].isEmpty()) {
                            int ti = Integer.parseInt(sub[1]);
                            ti = (ti < 0 ? tTot + ti : ti - 1) * 2;
                            outT.add(rawT.get(Math.max(0, ti))); outT.add(rawT.get(Math.max(0, ti + 1)));
                        } else {
                            outT.add(0.5f); outT.add(0.5f);
                        }
                        if (sub.length > 2 && !sub[2].isEmpty()) {
                            int ni = Integer.parseInt(sub[2]);
                            ni = (ni < 0 ? nTot + ni : ni - 1) * 3;
                            outN.add(rawN.get(Math.max(0, ni))); outN.add(rawN.get(Math.max(0, ni + 1))); outN.add(rawN.get(Math.max(0, ni + 2)));
                        }
                        cached = (outP.size() / 3) - 1;
                        map.put(tok[k], cached);
                    }
                    poly[k - 1] = cached;
                }
                for (int t = 1; t + 1 < poly.length; t++) {
                    outIdx.add(poly[0]); outIdx.add(poly[t]); outIdx.add(poly[t + 1]);
                }
            }
        }
        return finalizeIndexed(outP, outN.size() == outP.size() ? outN : null, outT, outIdx);
    }

    private static float[] extractNumberArray(String text, String keyRegex) {
        Matcher m = Pattern.compile(keyRegex, Pattern.DOTALL).matcher(text);
        if (!m.find()) return null;
        String body = m.group(1).trim();
        if (body.isEmpty()) return new float[0];
        String[] parts = body.split("[,\\s]+");
        float[] res = new float[parts.length];
        int c = 0;
        for (int i = 0; i < parts.length; i++) {
            if (!parts[i].isEmpty()) res[c++] = Float.parseFloat(parts[i]);
        }
        float[] trimmed = new float[c];
        System.arraycopy(res, 0, trimmed, 0, c);
        return trimmed;
    }

    public static Mesh parseJsonText(String json) {
        float[] verts = extractNumberArray(json, "\"(?:vertices|positions)\"\\s*:\\s*\\[([^\\]]+)\\]");
        float[] idxF = extractNumberArray(json, "\"indices\"\\s*:\\s*\\[([^\\]]+)\\]");
        if (verts == null || verts.length < 9) {
            throw new IllegalArgumentException("JSON model missing vertices array");
        }
        List<Float> p = new ArrayList<Float>(verts.length);
        for (int i = 0; i < verts.length; i++) p.add(verts[i]);
        List<Integer> idx = new ArrayList<Integer>();
        if (idxF != null && idxF.length >= 3) {
            for (int i = 0; i < idxF.length; i++) idx.add(Math.round(idxF[i]));
        } else {
            for (int i = 0; i < verts.length / 3; i++) idx.add(i);
        }
        return finalizeIndexed(p, null, null, idx);
    }

    private static Mesh triangulateFbx(float[] rawVerts, int[] polyIdx) {
        List<Float> outP = new ArrayList<Float>();
        List<Integer> outIdx = new ArrayList<Integer>();
        List<Integer> poly = new ArrayList<Integer>();
        for (int i = 0; i < polyIdx.length; i++) {
            int r = polyIdx[i];
            boolean end = r < 0;
            int vi = (end ? (~r) : r) * 3;
            int newIdx = outP.size() / 3;
            outP.add(rawVerts[Math.max(0, vi)]);
            outP.add(rawVerts[Math.max(0, vi + 1)]);
            outP.add(rawVerts[Math.max(0, vi + 2)]);
            poly.add(newIdx);
            if (end) {
                for (int t = 1; t + 1 < poly.size(); t++) {
                    outIdx.add(poly.get(0)); outIdx.add(poly.get(t)); outIdx.add(poly.get(t + 1));
                }
                poly.clear();
            }
        }
        return finalizeIndexed(outP, null, null, outIdx);
    }

    public static Mesh parseFbxBytes(byte[] bytes) throws Exception {
        if (!startsWithKaydara(bytes)) {
            String txt = new String(bytes, StandardCharsets.UTF_8);
            float[] v = extractNumberArray(txt, "Vertices\\s*:\\s*\\*\\d+\\s*\\{\\s*a:\\s*([^}]+)\\}");
            float[] pF = extractNumberArray(txt, "PolygonVertexIndex\\s*:\\s*\\*\\d+\\s*\\{\\s*a:\\s*([^}]+)\\}");
            if (v == null || pF == null) throw new IllegalArgumentException("Invalid ASCII FBX");
            int[] p = new int[pF.length];
            for (int i = 0; i < pF.length; i++) p[i] = Math.round(pF[i]);
            return triangulateFbx(v, p);
        }

        // Binary Kaydara FBX reader (v7000..7700+)
        ByteBuffer bb = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
        int version = bb.getInt(23);
        boolean is64 = version >= 7500;
        final float[][] holderV = new float[1][];
        final int[][] holderP = new int[1][];
        walkBinaryFbx(bb, bytes, 27, bytes.length, is64, holderV, holderP);
        if (holderV[0] == null || holderP[0] == null) {
            throw new IllegalArgumentException("Binary FBX contains no mesh geometry");
        }
        return triangulateFbx(holderV[0], holderP[0]);
    }

    private static void walkBinaryFbx(ByteBuffer bb, byte[] raw, int start, int limit, boolean is64,
                                      float[][] outV, int[][] outP) throws Exception {
        int cur = start;
        int hdrSize = is64 ? 25 : 13;
        while (cur + hdrSize < limit) {
            long endOff, numProps, propLen;
            int nameLen;
            if (is64) {
                endOff = bb.getLong(cur);
                numProps = bb.getLong(cur + 8);
                propLen = bb.getLong(cur + 16);
                nameLen = raw[cur + 24] & 0xFF;
                cur += 25;
            } else {
                endOff = bb.getInt(cur) & 0xFFFFFFFFL;
                numProps = bb.getInt(cur + 4) & 0xFFFFFFFFL;
                propLen = bb.getInt(cur + 8) & 0xFFFFFFFFL;
                nameLen = raw[cur + 12] & 0xFF;
                cur += 13;
            }
            if (endOff == 0) break;
            String name = new String(raw, cur, nameLen, StandardCharsets.US_ASCII);
            cur += nameLen;
            int propsEnd = (int) (cur + propLen);

            if (numProps >= 1 && ("Vertices".equals(name) || "PolygonVertexIndex".equals(name))) {
                char tc = (char) raw[cur];
                int arrLen = bb.getInt(cur + 1);
                int enc = bb.getInt(cur + 5);
                int compLen = bb.getInt(cur + 9);
                byte[] payload = new byte[compLen];
                System.arraycopy(raw, cur + 13, payload, 0, compLen);
                if (enc == 1) {
                    Inflater inf = new Inflater();
                    inf.setInput(payload);
                    ByteArrayOutputStream bos = new ByteArrayOutputStream(arrLen * 8);
                    byte[] tmp = new byte[4096];
                    while (!inf.finished()) {
                        int c = inf.inflate(tmp);
                        if (c == 0) break;
                        bos.write(tmp, 0, c);
                    }
                    inf.end();
                    payload = bos.toByteArray();
                }
                ByteBuffer ab = ByteBuffer.wrap(payload).order(ByteOrder.LITTLE_ENDIAN);
                if ("Vertices".equals(name) && outV[0] == null) {
                    float[] v = new float[arrLen];
                    for (int i = 0; i < arrLen; i++) v[i] = (tc == 'd') ? (float) ab.getDouble(i * 8) : ab.getFloat(i * 4);
                    outV[0] = v;
                } else if ("PolygonVertexIndex".equals(name) && outP[0] == null) {
                    int[] p = new int[arrLen];
                    for (int i = 0; i < arrLen; i++) p[i] = (tc == 'l') ? (int) ab.getLong(i * 8) : ab.getInt(i * 4);
                    outP[0] = p;
                }
            }
            if (propsEnd < endOff) {
                walkBinaryFbx(bb, raw, propsEnd, (int) endOff, is64, outV, outP);
            }
            cur = (int) endOff;
        }
    }

    public static Mesh createBuiltInSampleMesh(int sampleKind) {
        try {
            if (sampleKind == SAMPLE_OBJ_STARSHIP) {
                String obj =
                    "v 0.00 0.08 0.95\nv -0.22 0.05 0.18\nv 0.22 0.05 0.18\nv 0.00 0.26 -0.15\n" +
                    "v -0.88 -0.04 -0.45\nv 0.88 -0.04 -0.45\nv -0.26 0.02 -0.78\nv 0.26 0.02 -0.78\n" +
                    "v 0.00 -0.14 0.10\nv 0.00 0.46 -0.82\nv 0.00 -0.10 -0.80\n" +
                    "f 1 2 4\nf 1 4 3\nf 2 5 7\nf 2 7 4\nf 3 4 8\nf 3 8 6\nf 4 7 10\nf 4 10 8\n" +
                    "f 1 9 2\nf 1 3 9\nf 2 9 5\nf 3 6 9\nf 5 9 7\nf 6 8 9\nf 9 11 7\nf 9 8 11\nf 7 11 10\nf 8 10 11\n";
                return parseObjText(obj);
            } else if (sampleKind == SAMPLE_FBX_MECHACORE) {
                String fbx = "Objects: {\nGeometry: 1001, \"Geometry::Mecha\", \"Mesh\" {\n" +
                    "Vertices: *42 { a: 0,0.85,0, 0.55,0.28,0, 0,0.28,0.55, -0.55,0.28,0, 0,0.28,-0.55, " +
                    "0.82,0,0.32, 0.32,0,0.82, -0.32,0,0.82, -0.82,0,0.32, -0.82,0,-0.32, -0.32,0,-0.82, 0.32,0,-0.82, 0.82,0,-0.32, 0,-0.85,0 }\n" +
                    "PolygonVertexIndex: *72 { a: 0,2,-2, 0,3,-3, 0,4,-4, 0,1,-5, 1,2,6,-6, 2,3,8,-8, 3,4,10,-10, 4,1,12,-12, " +
                    "1,5,-13, 2,7,-7, 3,9,-9, 4,11,-11, 13,5,-7, 13,6,-8, 13,7,-9, 13,8,-10, 13,9,-11, 13,10,-12, 13,11,-13, 13,12,-6 }\n}\n}";
                return parseFbxBytes(fbx.getBytes(StandardCharsets.UTF_8));
            } else {
                // JSON Robot
                StringBuilder v = new StringBuilder();
                StringBuilder ix = new StringBuilder();
                float[][] boxes = new float[][] {
                    {0f, 0.62f, 0f, 0.24f, 0.20f, 0.22f},
                    {0f, 0.14f, 0f, 0.34f, 0.28f, 0.20f},
                    {-0.48f, 0.16f, 0f, 0.11f, 0.26f, 0.12f},
                    { 0.48f, 0.16f, 0f, 0.11f, 0.26f, 0.12f},
                    {-0.17f, -0.44f, 0f, 0.12f, 0.30f, 0.14f},
                    { 0.17f, -0.44f, 0f, 0.12f, 0.30f, 0.14f}
                };
                int base = 0;
                int[][] quads = new int[][] {{0,1,2,3},{5,4,7,6},{4,0,3,7},{1,5,6,2},{3,2,6,7},{4,5,1,0}};
                for (int b = 0; b < boxes.length; b++) {
                    float cx = boxes[b][0], cy = boxes[b][1], cz = boxes[b][2];
                    float hx = boxes[b][3], hy = boxes[b][4], hz = boxes[b][5];
                    float[][] pts = new float[][] {
                        {cx-hx,cy-hy,cz+hz},{cx+hx,cy-hy,cz+hz},{cx+hx,cy+hy,cz+hz},{cx-hx,cy+hy,cz+hz},
                        {cx-hx,cy-hy,cz-hz},{cx+hx,cy-hy,cz-hz},{cx+hx,cy+hy,cz-hz},{cx-hx,cy+hy,cz-hz}
                    };
                    for (int p = 0; p < 8; p++) {
                        if (v.length() > 0) v.append(',');
                        v.append(pts[p][0]).append(',').append(pts[p][1]).append(',').append(pts[p][2]);
                    }
                    for (int q = 0; q < 6; q++) {
                        if (ix.length() > 0) ix.append(',');
                        ix.append(base+quads[q][0]).append(',').append(base+quads[q][1]).append(',').append(base+quads[q][2]).append(',')
                          .append(base+quads[q][0]).append(',').append(base+quads[q][2]).append(',').append(base+quads[q][3]);
                    }
                    base += 8;
                }
                return parseJsonText("{\"vertices\":[" + v + "],\"indices\":[" + ix + "]}");
            }
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }
}
