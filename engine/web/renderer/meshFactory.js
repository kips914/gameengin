/**
 * AstraForge 3D Mobile Engine — Procedural 3D Mesh Factory with Multi-Tier LOD + Wavefront .OBJ Importer
 */

export const MESH_TYPES = {
  CUBE: 0,
  SPHERE: 1,
  CYLINDER: 2,
  TORUS: 3,
  CAPSULE: 4,
  CONE: 5,
  FLOOR: 6
};

class MeshBuilder {
  constructor() {
    this.verts = [];
    this.tris = [];
  }

  addVert(px, py, pz, nx, ny, nz, u, v) {
    const len = Math.hypot(nx, ny, nz) || 1;
    const idx = this.verts.length / 8;
    this.verts.push(px, py, pz, nx / len, ny / len, nz / len, u, v);
    return idx;
  }

  addTri(a, b, c) {
    this.tris.push(a, b, c);
  }

  addQuad(a, b, c, d) {
    this.tris.push(a, b, c, a, c, d);
  }

  toData() {
    const wire = [];
    for (let i = 0; i < this.tris.length; i += 3) {
      const a = this.tris[i], b = this.tris[i + 1], c = this.tris[i + 2];
      wire.push(a, b, b, c, c, a);
    }
    return {
      vertices: new Float32Array(this.verts),
      indices: new Uint16Array(this.tris),
      wireIndices: new Uint16Array(wire),
      triangleCount: this.tris.length / 3
    };
  }
}

export function createBeveledCubeData(halfSize = 0.62, bevelTier = 3) {
  const b = new MeshBuilder();
  const segs = Math.max(2, bevelTier * 4);
  const bevel = halfSize * 0.085;
  const inner = halfSize - bevel;
  const axes = [
    [[1,0,0], [0,1,0], [0,0,1]],
    [[-1,0,0], [0,1,0], [0,0,-1]],
    [[0,0,-1], [0,1,0], [1,0,0]],
    [[0,0,1], [0,1,0], [-1,0,0]],
    [[1,0,0], [0,0,-1], [0,1,0]],
    [[1,0,0], [0,0,1], [0,-1,0]]
  ];

  for (let f = 0; f < 6; f++) {
    const [ux, uy, uz] = axes[f];
    const base = b.verts.length / 8;
    for (let iy = 0; iy <= segs; iy++) {
      const v = iy / segs;
      const sy = (v * 2 - 1) * halfSize;
      for (let ix = 0; ix <= segs; ix++) {
        const u = ix / segs;
        const sx = (u * 2 - 1) * halfSize;
        const wx = ux[0] * sx + uy[0] * sy + uz[0] * halfSize;
        const wy = ux[1] * sx + uy[1] * sy + uz[1] * halfSize;
        const wz = ux[2] * sx + uy[2] * sy + uz[2] * halfSize;
        const cx = Math.max(-inner, Math.min(inner, wx));
        const cy = Math.max(-inner, Math.min(inner, wy));
        const cz = Math.max(-inner, Math.min(inner, wz));
        const dx = wx - cx, dy = wy - cy, dz = wz - cz;
        const dLen = Math.hypot(dx, dy, dz);
        let nx = uz[0], ny = uz[1], nz = uz[2];
        if (dLen > 1e-5) { nx = dx / dLen; ny = dy / dLen; nz = dz / dLen; }
        b.addVert(cx + nx * bevel, cy + ny * bevel, cz + nz * bevel, nx, ny, nz, u, v);
      }
    }
    const row = segs + 1;
    for (let iy = 0; iy < segs; iy++) {
      for (let ix = 0; ix < segs; ix++) {
        const i0 = base + iy * row + ix;
        b.addQuad(i0, i0 + 1, i0 + row + 1, i0 + row);
      }
    }
  }
  return b.toData();
}

export function createSphereData(radius = 0.68, slices = 48, stacks = 32) {
  const b = new MeshBuilder();
  for (let i = 0; i <= stacks; i++) {
    const v = i / stacks;
    const phi = v * Math.PI;
    const sp = Math.sin(phi), cp = Math.cos(phi);
    for (let j = 0; j <= slices; j++) {
      const u = j / slices;
      const th = u * Math.PI * 2;
      const nx = Math.cos(th) * sp, ny = cp, nz = Math.sin(th) * sp;
      b.addVert(nx * radius, ny * radius, nz * radius, nx, ny, nz, u, v);
    }
  }
  const row = slices + 1;
  for (let i = 0; i < stacks; i++) {
    for (let j = 0; j < slices; j++) {
      const i0 = i * row + j;
      b.addQuad(i0, i0 + row, i0 + row + 1, i0 + 1);
    }
  }
  return b.toData();
}

export function createCylinderData(radius = 0.56, height = 1.24, slices = 44) {
  const b = new MeshBuilder();
  const h = height * 0.5;
  const wallBase = b.verts.length / 8;
  for (let iy = 0; iy <= 1; iy++) {
    const y = iy === 0 ? -h : h;
    for (let j = 0; j <= slices; j++) {
      const u = j / slices;
      const th = u * Math.PI * 2;
      const nx = Math.cos(th), nz = Math.sin(th);
      b.addVert(nx * radius, y, nz * radius, nx, 0, nz, u, iy);
    }
  }
  const row = slices + 1;
  for (let j = 0; j < slices; j++) {
    const i0 = wallBase + j;
    b.addQuad(i0, i0 + row, i0 + row + 1, i0 + 1);
  }
  const topC = b.addVert(0, h, 0, 0, 1, 0, 0.5, 0.5);
  const topR = b.verts.length / 8;
  for (let j = 0; j <= slices; j++) {
    const th = (j / slices) * Math.PI * 2;
    const cx = Math.cos(th), cz = Math.sin(th);
    b.addVert(cx * radius, h, cz * radius, 0, 1, 0, cx * 0.5 + 0.5, cz * 0.5 + 0.5);
  }
  for (let j = 0; j < slices; j++) b.addTri(topC, topR + j + 1, topR + j);

  const botC = b.addVert(0, -h, 0, 0, -1, 0, 0.5, 0.5);
  const botR = b.verts.length / 8;
  for (let j = 0; j <= slices; j++) {
    const th = (j / slices) * Math.PI * 2;
    const cx = Math.cos(th), cz = Math.sin(th);
    b.addVert(cx * radius, -h, cz * radius, 0, -1, 0, cx * 0.5 + 0.5, cz * 0.5 + 0.5);
  }
  for (let j = 0; j < slices; j++) b.addTri(botC, botR + j, botR + j + 1);
  return b.toData();
}

export function createTorusData(majorR = 0.54, minorR = 0.22, majorSegs = 48, minorSegs = 26) {
  const b = new MeshBuilder();
  for (let i = 0; i <= majorSegs; i++) {
    const u = i / majorSegs;
    const th = u * Math.PI * 2;
    const ct = Math.cos(th), st = Math.sin(th);
    for (let j = 0; j <= minorSegs; j++) {
      const v = j / minorSegs;
      const ph = v * Math.PI * 2;
      const cp = Math.cos(ph), sp = Math.sin(ph);
      const r = majorR + minorR * cp;
      b.addVert(r * ct, minorR * sp, r * st, cp * ct, sp, cp * st, u, v);
    }
  }
  const row = minorSegs + 1;
  for (let i = 0; i < majorSegs; i++) {
    for (let j = 0; j < minorSegs; j++) {
      const i0 = i * row + j;
      b.addQuad(i0, i0 + row, i0 + row + 1, i0 + 1);
    }
  }
  return b.toData();
}

export function createCapsuleData(radius = 0.45, cylHeight = 0.68, slices = 40, hemiStacks = 12) {
  const b = new MeshBuilder();
  const halfCyl = cylHeight * 0.5;
  const rings = hemiStacks * 2 + 1;
  for (let i = 0; i <= rings; i++) {
    const phi = i <= hemiStacks
      ? (i / hemiStacks) * (Math.PI * 0.5)
      : Math.PI * 0.5 + ((i - hemiStacks - 1) / hemiStacks) * (Math.PI * 0.5);
    const yOff = i <= hemiStacks ? halfCyl : -halfCyl;
    const sp = Math.sin(phi), cp = Math.cos(phi);
    const v = i / rings;
    for (let j = 0; j <= slices; j++) {
      const u = j / slices;
      const th = u * Math.PI * 2;
      const nx = Math.cos(th) * sp, ny = cp, nz = Math.sin(th) * sp;
      b.addVert(nx * radius, ny * radius + yOff, nz * radius, nx, ny, nz, u, v);
    }
  }
  const row = slices + 1;
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < slices; j++) {
      const i0 = i * row + j;
      b.addQuad(i0, i0 + row, i0 + row + 1, i0 + 1);
    }
  }
  return b.toData();
}

export function createConeData(radius = 0.64, height = 1.30, slices = 44) {
  const b = new MeshBuilder();
  const h = height * 0.5;
  const slope = radius / height;
  const base = b.verts.length / 8;
  for (let iy = 0; iy <= 1; iy++) {
    const r = iy === 0 ? radius : 0.001;
    const y = iy === 0 ? -h : h;
    for (let j = 0; j <= slices; j++) {
      const u = j / slices;
      const th = u * Math.PI * 2;
      const cx = Math.cos(th), cz = Math.sin(th);
      b.addVert(cx * r, y, cz * r, cx, slope, cz, u, iy);
    }
  }
  const row = slices + 1;
  for (let j = 0; j < slices; j++) {
    const i0 = base + j;
    b.addQuad(i0, i0 + row, i0 + row + 1, i0 + 1);
  }
  const botC = b.addVert(0, -h, 0, 0, -1, 0, 0.5, 0.5);
  const botR = b.verts.length / 8;
  for (let j = 0; j <= slices; j++) {
    const th = (j / slices) * Math.PI * 2;
    const cx = Math.cos(th), cz = Math.sin(th);
    b.addVert(cx * radius, -h, cz * radius, 0, -1, 0, cx * 0.5 + 0.5, cz * 0.5 + 0.5);
  }
  for (let j = 0; j < slices; j++) b.addTri(botC, botR + j, botR + j + 1);
  return b.toData();
}

export function createFloorDiscData(radius = 12.5, slices = 48) {
  const b = new MeshBuilder();
  const c = b.addVert(0, 0, 0, 0, 1, 0, 0.5, 0.5);
  for (let j = 0; j <= slices; j++) {
    const th = (j / slices) * Math.PI * 2;
    const cx = Math.cos(th), cz = Math.sin(th);
    b.addVert(cx * radius, 0, cz * radius, 0, 1, 0, cx * 0.5 + 0.5, cz * 0.5 + 0.5);
  }
  for (let j = 0; j < slices; j++) b.addTri(c, 1 + j + 1, 1 + j);
  return b.toData();
}

export function createWaterGridData(halfExtent = 9.2, gridDivs = 46) {
  const b = new MeshBuilder();
  for (let iz = 0; iz <= gridDivs; iz++) {
    const vz = iz / gridDivs;
    const z = (vz * 2.0 - 1.0) * halfExtent;
    for (let ix = 0; ix <= gridDivs; ix++) {
      const ux = ix / gridDivs;
      const x = (ux * 2.0 - 1.0) * halfExtent;
      b.addVert(x, 0, z, 0, 1, 0, ux, vz);
    }
  }
  const row = gridDivs + 1;
  for (let iz = 0; iz < gridDivs; iz++) {
    for (let ix = 0; ix < gridDivs; ix++) {
      const i0 = iz * row + ix;
      b.addQuad(i0, i0 + row, i0 + row + 1, i0 + 1);
    }
  }
  return b.toData();
}

/**
 * Static Map Batch Builder — merges dozens of houses, skyscrapers, roofs, trees & ramps
 * into a single WebGL2 VAO for ultra-fast rendering.
 */
export class StaticBatchBuilder {
  constructor() {
    this.b = new MeshBuilder();
  }

  isEmpty() {
    return this.b.tris.length === 0;
  }

  addBox(cx, cy, cz, hx, hy, hz, tiltXRad = 0) {
    const c = Math.cos(tiltXRad);
    const s = Math.sin(tiltXRad);
    const faces = [
      [[0,0,1], [1,0,0], [0,1,0], hx, hy, hz],
      [[0,0,-1], [-1,0,0], [0,1,0], hx, hy, hz],
      [[1,0,0], [0,0,-1], [0,1,0], hz, hy, hx],
      [[-1,0,0], [0,0,1], [0,1,0], hz, hy, hx],
      [[0,1,0], [1,0,0], [0,0,-1], hx, hz, hy],
      [[0,-1,0], [1,0,0], [0,0,1], hx, hz, hy]
    ];
    for (let f = 0; f < 6; f++) {
      const [fn, fu, fv, su, sv, sn] = faces[f];
      const rny = fn[1] * c - fn[2] * s;
      const rnz = fn[1] * s + fn[2] * c;
      const corners = [[-1,-1], [1,-1], [1,1], [-1,1]];
      const idx = [];
      for (let k = 0; k < 4; k++) {
        const cu = corners[k][0] * su;
        const cv = corners[k][1] * sv;
        const lx = fn[0] * sn + fu[0] * cu + fv[0] * cv;
        const ly = fn[1] * sn + fu[1] * cu + fv[1] * cv;
        const lz = fn[2] * sn + fu[2] * cu + fv[2] * cv;
        const wy = cy + (ly * c - lz * s);
        const wz = cz + (ly * s + lz * c);
        idx.push(this.b.addVert(cx + lx, wy, wz, fn[0], rny, rnz, k === 1 || k === 2 ? su : 0, k >= 2 ? sv : 0));
      }
      this.b.addQuad(idx[0], idx[1], idx[2], idx[3]);
    }
  }

  addPitchedRoof(cx, baseY, cz, hx, roofH, hz) {
    const ridgeY = baseY + roofH;
    const ny = hx, nx = roofH;
    const i0 = this.b.addVert(cx - hx, baseY, cz + hz, -nx, ny, 0, 0, 0);
    const i1 = this.b.addVert(cx - hx, baseY, cz - hz, -nx, ny, 0, 1, 0);
    const i2 = this.b.addVert(cx, ridgeY, cz - hz, -nx, ny, 0, 1, 1);
    const i3 = this.b.addVert(cx, ridgeY, cz + hz, -nx, ny, 0, 0, 1);
    this.b.addQuad(i0, i1, i2, i3);

    const j0 = this.b.addVert(cx + hx, baseY, cz - hz, nx, ny, 0, 0, 0);
    const j1 = this.b.addVert(cx + hx, baseY, cz + hz, nx, ny, 0, 1, 0);
    const j2 = this.b.addVert(cx, ridgeY, cz + hz, nx, ny, 0, 1, 1);
    const j3 = this.b.addVert(cx, ridgeY, cz - hz, nx, ny, 0, 0, 1);
    this.b.addQuad(j0, j1, j2, j3);

    const gf0 = this.b.addVert(cx - hx, baseY, cz + hz, 0, 0, 1, 0, 0);
    const gf1 = this.b.addVert(cx + hx, baseY, cz + hz, 0, 0, 1, 1, 0);
    const gf2 = this.b.addVert(cx, ridgeY, cz + hz, 0, 0, 1, 0.5, 1);
    this.b.addTri(gf0, gf1, gf2);

    const gb0 = this.b.addVert(cx + hx, baseY, cz - hz, 0, 0, -1, 0, 0);
    const gb1 = this.b.addVert(cx - hx, baseY, cz - hz, 0, 0, -1, 1, 0);
    const gb2 = this.b.addVert(cx, ridgeY, cz - hz, 0, 0, -1, 0.5, 1);
    this.b.addTri(gb0, gb1, gb2);
  }

  addCone(cx, baseY, cz, radius, height, slices = 10) {
    const slope = radius / Math.max(0.05, height);
    const apex = this.b.addVert(cx, baseY + height, cz, 0, 1, 0, 0.5, 1);
    const ring = this.b.verts.length / 8;
    for (let j = 0; j <= slices; j++) {
      const th = (j / slices) * Math.PI * 2;
      const cos = Math.cos(th), sin = Math.sin(th);
      this.b.addVert(cx + cos * radius, baseY, cz + sin * radius, cos, slope, sin, j / slices, 0);
    }
    for (let j = 0; j < slices; j++) {
      this.b.addTri(ring + j, apex, ring + j + 1);
    }
  }

  toData() {
    return this.b.toData();
  }
}
