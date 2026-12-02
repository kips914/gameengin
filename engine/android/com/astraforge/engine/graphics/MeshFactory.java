package com.astraforge.engine.graphics;

import java.util.ArrayList;
import java.util.List;

/**
 * Procedural 3D Mesh Generator with Multi-Tier LOD (Level of Detail) support for HyperOpt™.
 * Generates Beveled Cubes, Spheres, Cylinders, Tori, Capsules, Cones, and Studio Floors.
 */
public final class MeshFactory {
    public static final int MESH_CUBE = 0;
    public static final int MESH_SPHERE = 1;
    public static final int MESH_CYLINDER = 2;
    public static final int MESH_TORUS = 3;
    public static final int MESH_CAPSULE = 4;
    public static final int MESH_CONE = 5;
    public static final int MESH_FLOOR = 6;

    private static final class Builder {
        final List<Float> verts = new ArrayList<Float>();
        final List<Short> tris = new ArrayList<Short>();

        short addVert(float px, float py, float pz, float nx, float ny, float nz, float u, float v) {
            float len = (float) Math.sqrt(nx * nx + ny * ny + nz * nz);
            if (len > 1e-6f) {
                nx /= len;
                ny /= len;
                nz /= len;
            }
            int idx = verts.size() / 8;
            verts.add(px);
            verts.add(py);
            verts.add(pz);
            verts.add(nx);
            verts.add(ny);
            verts.add(nz);
            verts.add(u);
            verts.add(v);
            return (short) idx;
        }

        void addTri(int a, int b, int c) {
            tris.add((short) a);
            tris.add((short) b);
            tris.add((short) c);
        }

        void addQuad(int a, int b, int c, int d) {
            addTri(a, b, c);
            addTri(a, c, d);
        }

        Mesh build() {
            float[] vArr = new float[verts.size()];
            for (int i = 0; i < vArr.length; i++) vArr[i] = verts.get(i);

            short[] iArr = new short[tris.size()];
            for (int i = 0; i < iArr.length; i++) iArr[i] = tris.get(i);

            short[] wArr = new short[(tris.size() / 3) * 6];
            int w = 0;
            for (int i = 0; i < iArr.length; i += 3) {
                short a = iArr[i];
                short b = iArr[i + 1];
                short c = iArr[i + 2];
                wArr[w++] = a; wArr[w++] = b;
                wArr[w++] = b; wArr[w++] = c;
                wArr[w++] = c; wArr[w++] = a;
            }
            return new Mesh(vArr, iArr, wArr);
        }
    }

    /**
     * Chamfered / Beveled PBR Cube: flat mirror faces with subtle rounded bevel edges
     * so reflections on faces are distortion-free while edges catch realistic specular light.
     */
    public static Mesh createBeveledCube(float halfSize, int bevelSegs) {
        Builder b = new Builder();
        int segs = Math.max(2, bevelSegs * 4);
        float bevel = halfSize * 0.085f;
        float inner = halfSize - bevel;

        // 6 faces of subdivided grid projected onto rounded box
        int[][][] axes = new int[][][] {
            {{1,0,0}, {0,1,0}, {0,0,1}},   // +Z
            {{-1,0,0}, {0,1,0}, {0,0,-1}}, // -Z
            {{0,0,-1}, {0,1,0}, {1,0,0}},  // +X
            {{0,0,1}, {0,1,0}, {-1,0,0}},  // -X
            {{1,0,0}, {0,0,-1}, {0,1,0}},  // +Y
            {{1,0,0}, {0,0,1}, {0,-1,0}}   // -Y
        };

        for (int f = 0; f < 6; f++) {
            int[] ux = axes[f][0];
            int[] uy = axes[f][1];
            int[] uz = axes[f][2];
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

                    // Clamp to inner box to find bevel normal and rounded surface point
                    float cx = Math.max(-inner, Math.min(inner, wx));
                    float cy = Math.max(-inner, Math.min(inner, wy));
                    float cz = Math.max(-inner, Math.min(inner, wz));

                    float dx = wx - cx;
                    float dy = wy - cy;
                    float dz = wz - cz;
                    float dLen = (float) Math.sqrt(dx * dx + dy * dy + dz * dz);
                    float nx, ny, nz, px, py, pz;
                    if (dLen > 1e-5f) {
                        nx = dx / dLen;
                        ny = dy / dLen;
                        nz = dz / dLen;
                        px = cx + nx * bevel;
                        py = cy + ny * bevel;
                        pz = cz + nz * bevel;
                    } else {
                        nx = uz[0];
                        ny = uz[1];
                        nz = uz[2];
                        px = cx + nx * bevel;
                        py = cy + ny * bevel;
                        pz = cz + nz * bevel;
                    }
                    b.addVert(px, py, pz, nx, ny, nz, u, v);
                }
            }

            int row = segs + 1;
            for (int iy = 0; iy < segs; iy++) {
                for (int ix = 0; ix < segs; ix++) {
                    int i0 = base + iy * row + ix;
                    int i1 = i0 + 1;
                    int i2 = i0 + row + 1;
                    int i3 = i0 + row;
                    b.addQuad(i0, i1, i2, i3);
                }
            }
        }
        return b.build();
    }

    public static Mesh createSphere(float radius, int slices, int stacks) {
        Builder b = new Builder();
        for (int i = 0; i <= stacks; i++) {
            float v = (float) i / stacks;
            float phi = (float) (v * Math.PI);
            float sinPhi = (float) Math.sin(phi);
            float cosPhi = (float) Math.cos(phi);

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
                int i1 = i0 + row;
                int i2 = i1 + 1;
                int i3 = i0 + 1;
                b.addQuad(i0, i1, i2, i3);
            }
        }
        return b.build();
    }

    public static Mesh createCylinder(float radius, float height, int slices) {
        Builder b = new Builder();
        float halfH = height * 0.5f;

        // Smooth lateral wall
        int wallBase = b.verts.size() / 8;
        for (int iy = 0; iy <= 1; iy++) {
            float y = iy == 0 ? -halfH : halfH;
            for (int j = 0; j <= slices; j++) {
                float u = (float) j / slices;
                float theta = (float) (u * Math.PI * 2.0);
                float nx = (float) Math.cos(theta);
                float nz = (float) Math.sin(theta);
                b.addVert(nx * radius, y, nz * radius, nx, 0f, nz, u, iy);
            }
        }
        int row = slices + 1;
        for (int j = 0; j < slices; j++) {
            int i0 = wallBase + j;
            int i1 = i0 + 1;
            int i2 = i0 + row + 1;
            int i3 = i0 + row;
            b.addQuad(i0, i3, i2, i1);
        }

        // Top cap (+Y)
        short topCenter = b.addVert(0f, halfH, 0f, 0f, 1f, 0f, 0.5f, 0.5f);
        int topRing = b.verts.size() / 8;
        for (int j = 0; j <= slices; j++) {
            float theta = (float) ((double) j / slices * Math.PI * 2.0);
            float cx = (float) Math.cos(theta);
            float cz = (float) Math.sin(theta);
            b.addVert(cx * radius, halfH, cz * radius, 0f, 1f, 0f, cx * 0.5f + 0.5f, cz * 0.5f + 0.5f);
        }
        for (int j = 0; j < slices; j++) {
            b.addTri(topCenter, topRing + j + 1, topRing + j);
        }

        // Bottom cap (-Y)
        short botCenter = b.addVert(0f, -halfH, 0f, 0f, -1f, 0f, 0.5f, 0.5f);
        int botRing = b.verts.size() / 8;
        for (int j = 0; j <= slices; j++) {
            float theta = (float) ((double) j / slices * Math.PI * 2.0);
            float cx = (float) Math.cos(theta);
            float cz = (float) Math.sin(theta);
            b.addVert(cx * radius, -halfH, cz * radius, 0f, -1f, 0f, cx * 0.5f + 0.5f, cz * 0.5f + 0.5f);
        }
        for (int j = 0; j < slices; j++) {
            b.addTri(botCenter, botRing + j, botRing + j + 1);
        }

        return b.build();
    }

    public static Mesh createTorus(float majorR, float minorR, int majorSegs, int minorSegs) {
        Builder b = new Builder();
        for (int i = 0; i <= majorSegs; i++) {
            float u = (float) i / majorSegs;
            float theta = (float) (u * Math.PI * 2.0);
            float cosT = (float) Math.cos(theta);
            float sinT = (float) Math.sin(theta);

            for (int j = 0; j <= minorSegs; j++) {
                float v = (float) j / minorSegs;
                float phi = (float) (v * Math.PI * 2.0);
                float cosP = (float) Math.cos(phi);
                float sinP = (float) Math.sin(phi);

                float r = majorR + minorR * cosP;
                float px = r * cosT;
                float py = minorR * sinP;
                float pz = r * sinT;

                float nx = cosP * cosT;
                float ny = sinP;
                float nz = cosP * sinT;
                b.addVert(px, py, pz, nx, ny, nz, u, v);
            }
        }
        int row = minorSegs + 1;
        for (int i = 0; i < majorSegs; i++) {
            for (int j = 0; j < minorSegs; j++) {
                int i0 = i * row + j;
                int i1 = i0 + 1;
                int i2 = i0 + row + 1;
                int i3 = i0 + row;
                b.addQuad(i0, i3, i2, i1);
            }
        }
        return b.build();
    }

    public static Mesh createCapsule(float radius, float cylHeight, int slices, int hemiStacks) {
        Builder b = new Builder();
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
            float sinP = (float) Math.sin(phi);
            float cosP = (float) Math.cos(phi);
            float v = (float) i / totalRings;

            for (int j = 0; j <= slices; j++) {
                float u = (float) j / slices;
                float theta = (float) (u * Math.PI * 2.0);
                float nx = (float) Math.cos(theta) * sinP;
                float ny = cosP;
                float nz = (float) Math.sin(theta) * sinP;
                b.addVert(nx * radius, ny * radius + yOffset, nz * radius, nx, ny, nz, u, v);
            }
        }
        int row = slices + 1;
        for (int i = 0; i < totalRings; i++) {
            for (int j = 0; j < slices; j++) {
                int i0 = i * row + j;
                int i1 = i0 + row;
                int i2 = i1 + 1;
                int i3 = i0 + 1;
                b.addQuad(i0, i1, i2, i3);
            }
        }
        return b.build();
    }

    public static Mesh createCone(float radius, float height, int slices) {
        Builder b = new Builder();
        float halfH = height * 0.5f;
        float slopeY = radius / height;

        // Lateral cone wall
        int baseIdx = b.verts.size() / 8;
        for (int iy = 0; iy <= 1; iy++) {
            float r = iy == 0 ? radius : 0.001f;
            float y = iy == 0 ? -halfH : halfH;
            for (int j = 0; j <= slices; j++) {
                float u = (float) j / slices;
                float theta = (float) (u * Math.PI * 2.0);
                float cx = (float) Math.cos(theta);
                float cz = (float) Math.sin(theta);
                b.addVert(cx * r, y, cz * r, cx, slopeY, cz, u, iy);
            }
        }
        int row = slices + 1;
        for (int j = 0; j < slices; j++) {
            int i0 = baseIdx + j;
            int i1 = i0 + 1;
            int i2 = i0 + row + 1;
            int i3 = i0 + row;
            b.addQuad(i0, i3, i2, i1);
        }

        // Bottom disc
        short botCenter = b.addVert(0f, -halfH, 0f, 0f, -1f, 0f, 0.5f, 0.5f);
        int botRing = b.verts.size() / 8;
        for (int j = 0; j <= slices; j++) {
            float theta = (float) ((double) j / slices * Math.PI * 2.0);
            float cx = (float) Math.cos(theta);
            float cz = (float) Math.sin(theta);
            b.addVert(cx * radius, -halfH, cz * radius, 0f, -1f, 0f, cx * 0.5f + 0.5f, cz * 0.5f + 0.5f);
        }
        for (int j = 0; j < slices; j++) {
            b.addTri(botCenter, botRing + j, botRing + j + 1);
        }
        return b.build();
    }

    public static Mesh createFloorDisc(float radius, int slices) {
        Builder b = new Builder();
        short center = b.addVert(0f, 0f, 0f, 0f, 1f, 0f, 0.5f, 0.5f);
        int ring = 1;
        for (int j = 0; j <= slices; j++) {
            float theta = (float) ((double) j / slices * Math.PI * 2.0);
            float cx = (float) Math.cos(theta);
            float cz = (float) Math.sin(theta);
            b.addVert(cx * radius, 0f, cz * radius, 0f, 1f, 0f, cx * 0.5f + 0.5f, cz * 0.5f + 0.5f);
        }
        for (int j = 0; j < slices; j++) {
            b.addTri(center, ring + j + 1, ring + j);
        }
        return b.build();
    }
}
