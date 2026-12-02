package com.astraforge.engine.graphics;

import java.util.ArrayList;
import java.util.List;

/**
 * Procedural 3D Mesh Generator with Multi-Tier LOD, Subdivided Gerstner Water Grid,
 * and Static Architectural Map BatchBuilder (combines entire houses/cities into minimal VBO draw calls!).
 */
public final class MeshFactory {
    public static final int MESH_CUBE = 0;
    public static final int MESH_SPHERE = 1;
    public static final int MESH_CYLINDER = 2;
    public static final int MESH_TORUS = 3;
    public static final int MESH_CAPSULE = 4;
    public static final int MESH_CONE = 5;
    public static final int MESH_FLOOR = 6;
    public static final int MESH_CUSTOM_MODEL = 7;

    /**
     * Reusable Static Geometry Batcher: lets WorldMapManager combine dozens of boxes,
     * pitched roofs, pillars, ramps, and trees into a single fast VAO/VBO draw call!
     */
    public static final class BatchBuilder {
        final List<Float> verts = new ArrayList<Float>();
        final List<Short> tris = new ArrayList<Short>();
        public final boolean buildWireframe;

        public BatchBuilder(boolean buildWireframe) {
            this.buildWireframe = buildWireframe;
        }

        public short addVert(float px, float py, float pz, float nx, float ny, float nz, float u, float v) {
            float len = (float) Math.sqrt(nx * nx + ny * ny + nz * nz);
            if (len > 1e-6f) {
                nx /= len; ny /= len; nz /= len;
            }
            int idx = verts.size() / 8;
            verts.add(px); verts.add(py); verts.add(pz);
            verts.add(nx); verts.add(ny); verts.add(nz);
            verts.add(u); verts.add(v);
            return (short) idx;
        }

        public void addTri(int a, int b, int c) {
            tris.add((short) a);
            tris.add((short) b);
            tris.add((short) c);
        }

        public void addQuad(int a, int b, int c, int d) {
            addTri(a, b, c);
            addTri(a, c, d);
        }

        /** Appends an axis-aligned or tilted architectural 3D box (walls, skyscrapers, ramps, curbs). */
        public void addBox(float cx, float cy, float cz, float hx, float hy, float hz, float tiltZRad, float uvScale) {
            float czCos = (float) Math.cos(tiltZRad);
            float czSin = (float) Math.sin(tiltZRad);

            float[][][] faces = new float[][][] {
                // normal (nx,ny,nz), tangentU, tangentV, halfU, halfV, halfN
                {{0,0,1},  {1,0,0},  {0,1,0},  {hx, hy, hz}},
                {{0,0,-1}, {-1,0,0}, {0,1,0},  {hx, hy, hz}},
                {{1,0,0},  {0,0,-1}, {0,1,0},  {hz, hy, hx}},
                {{-1,0,0}, {0,0,1},  {0,1,0},  {hz, hy, hx}},
                {{0,1,0},  {1,0,0},  {0,0,-1}, {hx, hz, hy}},
                {{0,-1,0}, {1,0,0},  {0,0,1},  {hx, hz, hy}}
            };

            for (int f = 0; f < 6; f++) {
                float[] n = faces[f][0];
                float[] tu = faces[f][1];
                float[] tv = faces[f][2];
                float hu = faces[f][3][0];
                float hv = faces[f][3][1];
                float hn = faces[f][3][2];

                float rnx = n[0] * czCos - n[1] * czSin;
                float rny = n[0] * czSin + n[1] * czCos;
                float rnz = n[2];

                short[] q = new short[4];
                float[][] signs = new float[][] { {-1,-1}, {1,-1}, {1,1}, {-1,1} };
                for (int k = 0; k < 4; k++) {
                    float su = signs[k][0] * hu;
                    float sv = signs[k][1] * hv;
                    float lx = tu[0] * su + tv[0] * sv + n[0] * hn;
                    float ly = tu[1] * su + tv[1] * sv + n[1] * hn;
                    float lz = tu[2] * su + tv[2] * sv + n[2] * hn;

                    float wx = cx + (lx * czCos - ly * czSin);
                    float wy = cy + (lx * czSin + ly * czCos);
                    float wz = cz + lz;

                    float u = (signs[k][0] * 0.5f + 0.5f) * hu * 2f * uvScale;
                    float v = (signs[k][1] * 0.5f + 0.5f) * hv * 2f * uvScale;
                    q[k] = addVert(wx, wy, wz, rnx, rny, rnz, u, v);
                }
                addQuad(q[0], q[1], q[2], q[3]);
            }
        }

        /** Appends a pitched gable house roof prism centered at (cx, baseY, cz). */
        public void addPitchedRoof(float cx, float baseY, float cz, float halfW, float ridgeH, float halfLen) {
            // Ridge runs along Z axis from -halfLen to +halfLen; slopes along +-X
            float slopeLen = (float) Math.sqrt(halfW * halfW + ridgeH * ridgeH);
            float snx = ridgeH / slopeLen;
            float sny = halfW / slopeLen;

            // Left slope (-X)
            short l0 = addVert(cx - halfW, baseY, cz + halfLen, -snx, sny, 0f, 0f, 0f);
            short l1 = addVert(cx - halfW, baseY, cz - halfLen, -snx, sny, 0f, 1f, 0f);
            short l2 = addVert(cx, baseY + ridgeH, cz - halfLen, -snx, sny, 0f, 1f, 1f);
            short l3 = addVert(cx, baseY + ridgeH, cz + halfLen, -snx, sny, 0f, 0f, 1f);
            addQuad(l0, l3, l2, l1);

            // Right slope (+X)
            short r0 = addVert(cx + halfW, baseY, cz - halfLen, snx, sny, 0f, 0f, 0f);
            short r1 = addVert(cx + halfW, baseY, cz + halfLen, snx, sny, 0f, 1f, 0f);
            short r2 = addVert(cx, baseY + ridgeH, cz + halfLen, snx, sny, 0f, 1f, 1f);
            short r3 = addVert(cx, baseY + ridgeH, cz - halfLen, snx, sny, 0f, 0f, 1f);
            addQuad(r0, r3, r2, r1);

            // Front gable (+Z)
            short fg0 = addVert(cx - halfW, baseY, cz + halfLen, 0f, 0f, 1f, 0f, 0f);
            short fg1 = addVert(cx + halfW, baseY, cz + halfLen, 0f, 0f, 1f, 1f, 0f);
            short fg2 = addVert(cx, baseY + ridgeH, cz + halfLen, 0f, 0f, 1f, 0.5f, 1f);
            addTri(fg0, fg1, fg2);

            // Back gable (-Z)
            short bg0 = addVert(cx + halfW, baseY, cz - halfLen, 0f, 0f, -1f, 0f, 0f);
            short bg1 = addVert(cx - halfW, baseY, cz - halfLen, 0f, 0f, -1f, 1f, 0f);
            short bg2 = addVert(cx, baseY + ridgeH, cz - halfLen, 0f, 0f, -1f, 0.5f, 1f);
            addTri(bg0, bg1, bg2);
        }

        /** Appends a stylized 3D cone (for pine trees / towers). */
        public void addConeAt(float cx, float cy, float cz, float radius, float height, int slices) {
            float halfH = height * 0.5f;
            float slopeY = radius / height;
            int baseIdx = verts.size() / 8;
            for (int iy = 0; iy <= 1; iy++) {
                float r = iy == 0 ? radius : 0.002f;
                float y = cy + (iy == 0 ? -halfH : halfH);
                for (int j = 0; j <= slices; j++) {
                    float u = (float) j / slices;
                    float th = (float) (u * Math.PI * 2.0);
                    float cs = (float) Math.cos(th);
                    float sn = (float) Math.sin(th);
                    addVert(cx + cs * r, y, cz + sn * r, cs, slopeY, sn, u, iy);
                }
            }
            int row = slices + 1;
            for (int j = 0; j < slices; j++) {
                int i0 = baseIdx + j;
                addQuad(i0, i0 + row, i0 + row + 1, i0 + 1);
            }
        }

        public boolean isEmpty() {
            return tris.isEmpty();
        }

        public Mesh build() {
            float[] vArr = new float[verts.size()];
            for (int i = 0; i < vArr.length; i++) vArr[i] = verts.get(i);

            short[] iArr = new short[tris.size()];
            for (int i = 0; i < iArr.length; i++) iArr[i] = tris.get(i);

            short[] wArr = null;
            if (buildWireframe) {
                wArr = new short[(tris.size() / 3) * 6];
                int w = 0;
                for (int i = 0; i < iArr.length; i += 3) {
                    short a = iArr[i], b = iArr[i + 1], c = iArr[i + 2];
                    wArr[w++] = a; wArr[w++] = b;
                    wArr[w++] = b; wArr[w++] = c;
                    wArr[w++] = c; wArr[w++] = a;
                }
            }
            return new Mesh(vArr, iArr, wArr);
        }
    }

    public static Mesh createBeveledCube(float halfSize, int bevelSegs) {
        BatchBuilder b = new BatchBuilder(true);
        int segs = Math.max(2, bevelSegs * 4);
        float bevel = halfSize * 0.085f;
        float inner = halfSize - bevel;

        int[][][] axes = new int[][][] {
            {{1,0,0}, {0,1,0}, {0,0,1}},
            {{-1,0,0}, {0,1,0}, {0,0,-1}},
            {{0,0,-1}, {0,1,0}, {1,0,0}},
            {{0,0,1}, {0,1,0}, {-1,0,0}},
            {{1,0,0}, {0,0,-1}, {0,1,0}},
            {{1,0,0}, {0,0,1}, {0,-1,0}}
        };

        for (int f = 0; f < 6; f++) {
            int[] ux = axes[f][0], uy = axes[f][1], uz = axes[f][2];
            int base = b.verts.size() / 8;
            for (int iy = 0; iy <= segs; iy++) {
                float v = (float) iy / segs;
                float sy = (v * 2f - 1f) * halfSize;
                for (int ix = 0; ix <= segs; ix++) {
                    float u = (float) ix / segs;
                    float sx = (u * 2f - 1f) * halfSize;
                    float wx = ux[0] * sx + uy[0] * sy + uz[0] * halfSize;
                    float wy = ux[1] * sx + uy[1] * sy + uz[1] * halfSize;
                    float wz = ux[2] * sx + uy[2] * sy + uz[2] * halfSize;

                    float cx = Math.max(-inner, Math.min(inner, wx));
                    float cy = Math.max(-inner, Math.min(inner, wy));
                    float cz = Math.max(-inner, Math.min(inner, wz));
                    float dx = wx - cx, dy = wy - cy, dz = wz - cz;
                    float dLen = (float) Math.sqrt(dx * dx + dy * dy + dz * dz);
                    float nx = uz[0], ny = uz[1], nz = uz[2];
                    if (dLen > 1e-5f) {
                        nx = dx / dLen; ny = dy / dLen; nz = dz / dLen;
                    }
                    b.addVert(cx + nx * bevel, cy + ny * bevel, cz + nz * bevel, nx, ny, nz, u, v);
                }
            }
            int row = segs + 1;
            for (int iy = 0; iy < segs; iy++) {
                for (int ix = 0; ix < segs; ix++) {
                    int i0 = base + iy * row + ix;
                    b.addQuad(i0, i0 + 1, i0 + row + 1, i0 + row);
                }
            }
        }
        return b.build();
    }

    public static Mesh createSphere(float radius, int slices, int stacks) {
        BatchBuilder b = new BatchBuilder(true);
        for (int i = 0; i <= stacks; i++) {
            float v = (float) i / stacks;
            float phi = (float) (v * Math.PI);
            float sinPhi = (float) Math.sin(phi), cosPhi = (float) Math.cos(phi);
            for (int j = 0; j <= slices; j++) {
                float u = (float) j / slices;
                float theta = (float) (u * Math.PI * 2.0);
                float nx = (float) Math.cos(theta) * sinPhi;
                float ny = cosPhi;
                float nz = (float) Math.sin(theta) * sinPhi;
                b.addVert(nx * radius, ny * radius, nz * radius, nx, ny, nz, u, v);
            }
        }
        int row = slices + 1;
        for (int i = 0; i < stacks; i++) {
            for (int j = 0; j < slices; j++) {
                int i0 = i * row + j;
                b.addQuad(i0, i0 + row, i0 + row + 1, i0 + 1);
            }
        }
        return b.build();
    }

    public static Mesh createCylinder(float radius, float height, int slices) {
        BatchBuilder b = new BatchBuilder(true);
        float halfH = height * 0.5f;
        int wallBase = b.verts.size() / 8;
        for (int iy = 0; iy <= 1; iy++) {
            float y = iy == 0 ? -halfH : halfH;
            for (int j = 0; j <= slices; j++) {
                float u = (float) j / slices;
                float theta = (float) (u * Math.PI * 2.0);
                float nx = (float) Math.cos(theta), nz = (float) Math.sin(theta);
                b.addVert(nx * radius, y, nz * radius, nx, 0f, nz, u, iy);
            }
        }
        int row = slices + 1;
        for (int j = 0; j < slices; j++) {
            int i0 = wallBase + j;
            b.addQuad(i0, i0 + row, i0 + row + 1, i0 + 1);
        }
        short topCenter = b.addVert(0f, halfH, 0f, 0f, 1f, 0f, 0.5f, 0.5f);
        int topRing = b.verts.size() / 8;
        for (int j = 0; j <= slices; j++) {
            float theta = (float) ((double) j / slices * Math.PI * 2.0);
            float cx = (float) Math.cos(theta), cz = (float) Math.sin(theta);
            b.addVert(cx * radius, halfH, cz * radius, 0f, 1f, 0f, cx * 0.5f + 0.5f, cz * 0.5f + 0.5f);
        }
        for (int j = 0; j < slices; j++) b.addTri(topCenter, topRing + j + 1, topRing + j);

        short botCenter = b.addVert(0f, -halfH, 0f, 0f, -1f, 0f, 0.5f, 0.5f);
        int botRing = b.verts.size() / 8;
        for (int j = 0; j <= slices; j++) {
            float theta = (float) ((double) j / slices * Math.PI * 2.0);
            float cx = (float) Math.cos(theta), cz = (float) Math.sin(theta);
            b.addVert(cx * radius, -halfH, cz * radius, 0f, -1f, 0f, cx * 0.5f + 0.5f, cz * 0.5f + 0.5f);
        }
        for (int j = 0; j < slices; j++) b.addTri(botCenter, botRing + j, botRing + j + 1);
        return b.build();
    }

    public static Mesh createTorus(float majorR, float minorR, int majorSegs, int minorSegs) {
        BatchBuilder b = new BatchBuilder(true);
        for (int i = 0; i <= majorSegs; i++) {
            float u = (float) i / majorSegs;
            float theta = (float) (u * Math.PI * 2.0);
            float cosT = (float) Math.cos(theta), sinT = (float) Math.sin(theta);
            for (int j = 0; j <= minorSegs; j++) {
                float v = (float) j / minorSegs;
                float phi = (float) (v * Math.PI * 2.0);
                float cosP = (float) Math.cos(phi), sinP = (float) Math.sin(phi);
                float r = majorR + minorR * cosP;
                b.addVert(r * cosT, minorR * sinP, r * sinT, cosP * cosT, sinP, cosP * sinT, u, v);
            }
        }
        int row = minorSegs + 1;
        for (int i = 0; i < majorSegs; i++) {
            for (int j = 0; j < minorSegs; j++) {
                int i0 = i * row + j;
                b.addQuad(i0, i0 + row, i0 + row + 1, i0 + 1);
            }
        }
        return b.build();
    }

    public static Mesh createCapsule(float radius, float cylHeight, int slices, int hemiStacks) {
        BatchBuilder b = new BatchBuilder(true);
        float halfCyl = cylHeight * 0.5f;
        int totalRings = hemiStacks * 2 + 1;
        for (int i = 0; i <= totalRings; i++) {
            float phi;
            float yOffset;
            if (i <= hemiStacks) {
                phi = (float) ((double) i / hemiStacks * (Math.PI * 0.5));
                yOffset = halfCyl;
            } else {
                phi = (float) ((Math.PI * 0.5) + (double) (i - hemiStacks - 1) / hemiStacks * (Math.PI * 0.5));
                yOffset = -halfCyl;
            }
            float sinP = (float) Math.sin(phi), cosP = (float) Math.cos(phi);
            float v = (float) i / totalRings;
            for (int j = 0; j <= slices; j++) {
                float u = (float) j / slices;
                float theta = (float) (u * Math.PI * 2.0);
                float nx = (float) Math.cos(theta) * sinP, ny = cosP, nz = (float) Math.sin(theta) * sinP;
                b.addVert(nx * radius, ny * radius + yOffset, nz * radius, nx, ny, nz, u, v);
            }
        }
        int row = slices + 1;
        for (int i = 0; i < totalRings; i++) {
            for (int j = 0; j < slices; j++) {
                int i0 = i * row + j;
                b.addQuad(i0, i0 + row, i0 + row + 1, i0 + 1);
            }
        }
        return b.build();
    }

    public static Mesh createCone(float radius, float height, int slices) {
        BatchBuilder b = new BatchBuilder(true);
        float halfH = height * 0.5f;
        float slopeY = radius / height;
        int baseIdx = b.verts.size() / 8;
        for (int iy = 0; iy <= 1; iy++) {
            float r = iy == 0 ? radius : 0.001f;
            float y = iy == 0 ? -halfH : halfH;
            for (int j = 0; j <= slices; j++) {
                float u = (float) j / slices;
                float theta = (float) (u * Math.PI * 2.0);
                float cx = (float) Math.cos(theta), cz = (float) Math.sin(theta);
                b.addVert(cx * r, y, cz * r, cx, slopeY, cz, u, iy);
            }
        }
        int row = slices + 1;
        for (int j = 0; j < slices; j++) {
            int i0 = baseIdx + j;
            b.addQuad(i0, i0 + row, i0 + row + 1, i0 + 1);
        }
        short botCenter = b.addVert(0f, -halfH, 0f, 0f, -1f, 0f, 0.5f, 0.5f);
        int botRing = b.verts.size() / 8;
        for (int j = 0; j <= slices; j++) {
            float theta = (float) ((double) j / slices * Math.PI * 2.0);
            float cx = (float) Math.cos(theta), cz = (float) Math.sin(theta);
            b.addVert(cx * radius, -halfH, cz * radius, 0f, -1f, 0f, cx * 0.5f + 0.5f, cz * 0.5f + 0.5f);
        }
        for (int j = 0; j < slices; j++) b.addTri(botCenter, botRing + j, botRing + j + 1);
        return b.build();
    }

    public static Mesh createFloorDisc(float radius, int slices) {
        BatchBuilder b = new BatchBuilder(false);
        short center = b.addVert(0f, 0f, 0f, 0f, 1f, 0f, 0.5f, 0.5f);
        int ring = 1;
        for (int j = 0; j <= slices; j++) {
            float theta = (float) ((double) j / slices * Math.PI * 2.0);
            float cx = (float) Math.cos(theta), cz = (float) Math.sin(theta);
            b.addVert(cx * radius, 0f, cz * radius, 0f, 1f, 0f, cx * 0.5f + 0.5f, cz * 0.5f + 0.5f);
        }
        for (int j = 0; j < slices; j++) b.addTri(center, ring + j + 1, ring + j);
        return b.build();
    }

    /**
     * Subdivided 3D Grid Mesh for Gerstner Wave Water surface (displaced smoothly in WATER_VERT).
     */
    public static Mesh createWaterGrid(float halfExtent, int divisions) {
        BatchBuilder b = new BatchBuilder(false);
        for (int iz = 0; iz <= divisions; iz++) {
            float v = (float) iz / divisions;
            float z = (v * 2f - 1f) * halfExtent;
            for (int ix = 0; ix <= divisions; ix++) {
                float u = (float) ix / divisions;
                float x = (u * 2f - 1f) * halfExtent;
                b.addVert(x, 0f, z, 0f, 1f, 0f, u, v);
            }
        }
        int row = divisions + 1;
        for (int iz = 0; iz < divisions; iz++) {
            for (int ix = 0; ix < divisions; ix++) {
                int i0 = iz * row + ix;
                b.addQuad(i0, i0 + row, i0 + row + 1, i0 + 1);
            }
        }
        return b.build();
    }
}
