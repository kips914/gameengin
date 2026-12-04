/**
 * AstraForge 3D Mobile Engine — Shape-Accurate, Spatial-Hashed 3D Physics World (v2.0)
 *  - Exact Convex Directional Support for all 6 shapes (Cube, Sphere, Cylinder, Torus, Capsule, Cone)
 *  - StaticBoxCollider (axis-aligned & tilted ramps/roofs) for Houses, City & Parkour Maps
 *  - Zero-Allocation 16x16 Spatial Hash Grid (O(N) multi-body optimization!)
 *  - Physical Weight (kg) vs Displaced Water Mass (Archimedes Sinking & Floating on 3D Gerstner Waves)
 */
import { Vec3, Quat } from '../core/math3d.js';

export const NEUTRAL_WATER_MASS_KG = 5.0;

export class StaticBoxCollider {
  constructor(cx, cy, cz, hx, hy, hz, tiltXRad = 0, restitution = 0.45, friction = 0.48) {
    this.cx = cx; this.cy = cy; this.cz = cz;
    this.hx = hx; this.hy = hy; this.hz = hz;
    this.cosX = Math.cos(tiltXRad);
    this.sinX = Math.sin(tiltXRad);
    this.restitution = restitution;
    this.friction = friction;

    const ey = Math.abs(hy * this.cosX) + Math.abs(hz * this.sinX);
    const ez = Math.abs(hy * this.sinX) + Math.abs(hz * this.cosX);
    this.minX = cx - hx; this.maxX = cx + hx;
    this.minY = cy - ey; this.maxY = cy + ey;
    this.minZ = cz - ez; this.maxZ = cz + ez;
  }

  closestPointAndNormal(px, py, pz, outClosest, outNormal) {
    const dx = px - this.cx, dy = py - this.cy, dz = pz - this.cz;
    const lx = dx;
    const ly = dy * this.cosX + dz * this.sinX;
    const lz = -dy * this.sinX + dz * this.cosX;

    const qx = Math.max(-this.hx, Math.min(this.hx, lx));
    const qy = Math.max(-this.hy, Math.min(this.hy, ly));
    const qz = Math.max(-this.hz, Math.min(this.hz, lz));

    const rx = lx - qx, ry = ly - qy, rz = lz - qz;
    const d2 = rx * rx + ry * ry + rz * rz;
    if (d2 > 1e-9) {
      const d = Math.sqrt(d2);
      const lnx = rx / d, lny = ry / d, lnz = rz / d;
      outNormal.set(lnx, lny * this.cosX - lnz * this.sinX, lny * this.sinX + lnz * this.cosX);
      outClosest.set(this.cx + qx, this.cy + (qy * this.cosX - qz * this.sinX), this.cz + (qy * this.sinX + qz * this.cosX));
      return d;
    }

    const pxPen = this.hx - Math.abs(lx);
    const pyPen = this.hy - Math.abs(ly);
    const pzPen = this.hz - Math.abs(lz);
    let lnx = 0, lny = 0, lnz = 0, sqx = lx, sqy = ly, sqz = lz, pen;
    if (pyPen <= pxPen && pyPen <= pzPen) {
      lny = ly >= 0 ? 1 : -1; sqy = lny * this.hy; pen = pyPen;
    } else if (pxPen <= pzPen) {
      lnx = lx >= 0 ? 1 : -1; sqx = lnx * this.hx; pen = pxPen;
    } else {
      lnz = lz >= 0 ? 1 : -1; sqz = lnz * this.hz; pen = pzPen;
    }
    outNormal.set(lnx, lny * this.cosX - lnz * this.sinX, lny * this.sinX + lnz * this.cosX);
    outClosest.set(this.cx + sqx, this.cy + (sqy * this.cosX - sqz * this.sinX), this.cz + (sqy * this.sinX + sqz * this.cosX));
    return -pen;
  }
}

export class RigidBody {
  constructor(id, shapeType = 0, massKg = 2.5, scale = 1.0) {
    this.id = id;
    this.shapeType = shapeType;
    this.scale = scale;
    this.isKinematic = false;
    this.isStatic = false;
    this.isSleeping = false;
    this.sleepTimer = 0;

    this.position = new Vec3();
    this.rotation = new Quat();
    this.linearVelocity = new Vec3();
    this.angularVelocity = new Vec3();
    this.forceAccum = new Vec3();
    this.torqueAccum = new Vec3();

    this.restitution = 0.54;
    this.staticFriction = 0.62;
    this.dynamicFriction = 0.42;
    this.rollingResistance = 0.028;
    this.dragCoefficient = 0.47;
    this.crossSectionArea = 1.0;
    this.magnusLiftFactor = 0.18;
    this.surfaceHardness = 0.85;
    this.materialSoundClass = 0; // 0=metal, 1=glass, 2=stone, 3=ceramic/matte
    this.wasSubmerged = false;
    this.linearDamping = 0.04;
    this.angularDamping = 0.12;

    this.axisX = new Vec3(1, 0, 0);
    this.axisY = new Vec3(0, 1, 0);
    this.axisZ = new Vec3(0, 0, 1);

    this.halfExtents = new Vec3(0.62, 0.62, 0.62);
    this.primRadius = 0.68;
    this.primHalfHeight = 0.62;
    this.torusTubeRadius = 0.22;
    this.boundingRadius = 0.75;
    this.displacedWaterMassKg = NEUTRAL_WATER_MASS_KG;

    this.aabbMinX = 0; this.aabbMaxX = 0;
    this.aabbMinY = 0; this.aabbMaxY = 0;
    this.aabbMinZ = 0; this.aabbMaxZ = 0;

    this.configureShapeAndMass(shapeType, massKg, scale);
  }

  configureShapeAndMass(shapeType, massKg, scale = 1.0) {
    this.shapeType = shapeType;
    this.scale = Math.max(0.15, scale);
    this.mass = Math.max(0.05, massKg);
    const s = this.scale;

    if (shapeType === 0) { // CUBE
      this.halfExtents.set(0.62 * s, 0.62 * s, 0.62 * s);
      this.primRadius = 0.62 * s; this.primHalfHeight = 0.62 * s;
      this.boundingRadius = 1.074 * s;
      this.displacedWaterMassKg = NEUTRAL_WATER_MASS_KG * s * s * s;
      this.dragCoefficient = 1.05;
      this.crossSectionArea = (1.24 * s) * (1.24 * s);
      this.rollingResistance = 0.065;
    } else if (shapeType === 1) { // SPHERE
      this.primRadius = 0.68 * s; this.primHalfHeight = 0.68 * s;
      this.boundingRadius = 0.68 * s;
      this.displacedWaterMassKg = NEUTRAL_WATER_MASS_KG * 0.92 * s * s * s;
      this.dragCoefficient = 0.47;
      this.crossSectionArea = Math.PI * (0.68 * s) * (0.68 * s);
      this.rollingResistance = 0.014;
    } else if (shapeType === 2) { // CYLINDER
      this.primRadius = 0.56 * s; this.primHalfHeight = 0.62 * s;
      this.boundingRadius = Math.hypot(this.primRadius, this.primHalfHeight);
      this.displacedWaterMassKg = NEUTRAL_WATER_MASS_KG * 0.88 * s * s * s;
      this.dragCoefficient = 0.82;
      this.crossSectionArea = (1.12 * s) * (1.24 * s);
      this.rollingResistance = 0.024;
    } else if (shapeType === 3) { // TORUS
      this.primRadius = 0.54 * s; this.torusTubeRadius = 0.22 * s; this.primHalfHeight = 0.22 * s;
      this.boundingRadius = (0.54 + 0.22) * s;
      this.displacedWaterMassKg = NEUTRAL_WATER_MASS_KG * 0.55 * s * s * s;
      this.dragCoefficient = 0.76;
      this.crossSectionArea = Math.PI * (0.76 * s) * (0.44 * s);
      this.rollingResistance = 0.032;
    } else if (shapeType === 4) { // CAPSULE
      this.primRadius = 0.45 * s; this.primHalfHeight = 0.34 * s;
      this.boundingRadius = (0.45 + 0.34) * s;
      this.displacedWaterMassKg = NEUTRAL_WATER_MASS_KG * 0.78 * s * s * s;
      this.dragCoefficient = 0.42;
      this.crossSectionArea = Math.PI * (0.45 * s) * (0.45 * s);
      this.rollingResistance = 0.018;
    } else { // CONE or Custom Imported Mesh
      this.primRadius = 0.64 * s; this.primHalfHeight = 0.65 * s;
      this.boundingRadius = Math.hypot(this.primRadius, this.primHalfHeight);
      this.displacedWaterMassKg = NEUTRAL_WATER_MASS_KG * 0.62 * s * s * s;
      this.dragCoefficient = 0.50;
      this.crossSectionArea = 0.5 * (1.28 * s) * (1.30 * s);
      this.rollingResistance = 0.030;
    }

    if (this.isStatic || this.isKinematic || this.mass <= 1e-5) {
      this.invMass = 0;
      this.inertia = new Vec3(0, 0, 0);
      this.invInertia = new Vec3(0, 0, 0);
    } else {
      this.invMass = 1.0 / this.mass;
      // Anisotropic Principal Inertia Tensor (Ix, Iy, Iz) for FluxPhys™ Gyroscopic Stability
      const m = this.mass;
      let ix, iy, iz;
      if (shapeType === 1) {
        ix = iy = iz = 0.4 * m * this.primRadius * this.primRadius;
      } else if (shapeType === 0) {
        const w2 = (this.halfExtents.x * 2) ** 2;
        const h2 = (this.halfExtents.y * 2) ** 2;
        const d2 = (this.halfExtents.z * 2) ** 2;
        ix = (m / 12) * (h2 + d2);
        iy = (m / 12) * (w2 + d2);
        iz = (m / 12) * (w2 + h2);
      } else if (shapeType === 2 || shapeType === 5) {
        const r2 = this.primRadius * this.primRadius;
        const hFull2 = (this.primHalfHeight * 2) ** 2;
        iy = 0.5 * m * r2;
        ix = iz = (m / 12) * (3 * r2 + hFull2);
      } else {
        const r = Math.max(0.2, this.boundingRadius * 0.72);
        ix = iy = iz = 0.42 * m * r * r;
      }
      this.inertia = new Vec3(Math.max(1e-4, ix), Math.max(1e-4, iy), Math.max(1e-4, iz));
      this.invInertia = new Vec3(1.0 / this.inertia.x, 1.0 / this.inertia.y, 1.0 / this.inertia.z);
    }
    this.updateAxesAndAABB();
  }

  /** A conservative sphere proxy for an imported, normalized mesh (not a mesh collider). */
  setSphereRadius(radius) {
    if (this.shapeType !== 1 || !Number.isFinite(radius) || radius <= 0) throw new Error('Invalid sphere collider radius');
    this.primRadius = this.primHalfHeight = this.boundingRadius = radius;
    this.crossSectionArea = Math.PI * radius * radius;
    // Keep the existing water convention but scale it with the collider volume.
    this.displacedWaterMassKg = NEUTRAL_WATER_MASS_KG * 0.92 * (radius / 0.68) ** 3;
    if (this.invMass > 0) {
      const inertia = Math.max(1e-4, 0.4 * this.mass * radius * radius);
      this.inertia.set(inertia,inertia,inertia);
      this.invInertia.set(1/inertia,1/inertia,1/inertia);
    }
    this.updateAxesAndAABB();
  }

  configureMass(mass, scale) {
    this.configureShapeAndMass(this.shapeType, mass, scale);
  }

  setWeightKg(weightKg) {
    this.configureShapeAndMass(this.shapeType, weightKg, this.scale);
    this.wakeUp();
  }

  setKinematic(kin) {
    this.isKinematic = kin;
    if (kin) {
      this.invMass = 0;
      this.invInertia.set(0, 0, 0);
      this.linearVelocity.set(0, 0, 0);
      this.angularVelocity.set(0, 0, 0);
    } else {
      this.configureShapeAndMass(this.shapeType, this.mass, this.scale);
    }
  }

  resetMotionAt(x, y, z) {
    this.position.set(x, y, z);
    this.rotation.identity();
    this.linearVelocity.set(0, 0, 0);
    this.angularVelocity.set(0, 0, 0);
    this.forceAccum.set(0, 0, 0);
    this.torqueAccum.set(0, 0, 0);
    this.wakeUp();
    this.updateAxesAndAABB();
  }

  updateAxesAndAABB() {
    const x = this.rotation.x, y = this.rotation.y, z = this.rotation.z, w = this.rotation.w;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;

    this.axisX.set(1 - (yy + zz), xy + wz, xz - wy);
    this.axisY.set(xy - wz, 1 - (xx + zz), yz + wx);
    this.axisZ.set(xz + wy, yz - wx, 1 - (xx + yy));

    const ex = this.supportExtentAlong(1, 0, 0);
    const ey = this.supportExtentAlong(0, 1, 0);
    const ez = this.supportExtentAlong(0, 0, 1);

    this.aabbMinX = this.position.x - ex; this.aabbMaxX = this.position.x + ex;
    this.aabbMinY = this.position.y - ey; this.aabbMaxY = this.position.y + ey;
    this.aabbMinZ = this.position.z - ez; this.aabbMaxZ = this.position.z + ez;
  }

  supportExtentAlong(dx, dy, dz) {
    if (this.shapeType === 1) return this.primRadius;
    const lx = dx * this.axisX.x + dy * this.axisX.y + dz * this.axisX.z;
    const ly = dx * this.axisY.x + dy * this.axisY.y + dz * this.axisY.z;
    const lz = dx * this.axisZ.x + dy * this.axisZ.y + dz * this.axisZ.z;

    if (this.shapeType === 0) {
      return Math.abs(lx) * this.halfExtents.x + Math.abs(ly) * this.halfExtents.y + Math.abs(lz) * this.halfExtents.z;
    } else if (this.shapeType === 2) {
      return Math.abs(ly) * this.primHalfHeight + Math.hypot(lx, lz) * this.primRadius;
    } else if (this.shapeType === 3) {
      return Math.hypot(lx, lz) * this.primRadius + this.torusTubeRadius;
    } else if (this.shapeType === 4) {
      return Math.abs(ly) * this.primHalfHeight + this.primRadius;
    } else {
      const radial = Math.hypot(lx, lz);
      return Math.max(ly * this.primHalfHeight, -ly * this.primHalfHeight + radial * this.primRadius);
    }
  }

  computeContactOffset(dx, dy, dz, outOffset) {
    if (this.shapeType === 1) {
      outOffset.set(dx * this.primRadius, dy * this.primRadius, dz * this.primRadius);
      return;
    }
    const lx = dx * this.axisX.x + dy * this.axisX.y + dz * this.axisX.z;
    const ly = dx * this.axisY.x + dy * this.axisY.y + dz * this.axisY.z;
    const lz = dx * this.axisZ.x + dy * this.axisZ.y + dz * this.axisZ.z;

    let sx = 0, sy = 0, sz = 0;
    const dzEps = 0.22;
    if (this.shapeType === 0) {
      sx = Math.abs(lx) > dzEps ? (lx > 0 ? this.halfExtents.x : -this.halfExtents.x) : lx * this.halfExtents.x;
      sy = Math.abs(ly) > dzEps ? (ly > 0 ? this.halfExtents.y : -this.halfExtents.y) : ly * this.halfExtents.y;
      sz = Math.abs(lz) > dzEps ? (lz > 0 ? this.halfExtents.z : -this.halfExtents.z) : lz * this.halfExtents.z;
    } else if (this.shapeType === 2) {
      sy = Math.abs(ly) > dzEps ? (ly > 0 ? this.primHalfHeight : -this.primHalfHeight) : ly * this.primHalfHeight;
      const rLen = Math.hypot(lx, lz);
      if (rLen > 0.20) { sx = (lx / rLen) * this.primRadius; sz = (lz / rLen) * this.primRadius; }
    } else if (this.shapeType === 3) {
      const rLen = Math.hypot(lx, lz);
      if (rLen > 0.16) { sx = (lx / rLen) * this.primRadius; sz = (lz / rLen) * this.primRadius; }
      sx += lx * this.torusTubeRadius; sy += ly * this.torusTubeRadius; sz += lz * this.torusTubeRadius;
    } else if (this.shapeType === 4) {
      sy = Math.abs(ly) > 0.16 ? (ly > 0 ? this.primHalfHeight : -this.primHalfHeight) : 0;
      sx = lx * this.primRadius; sy += ly * this.primRadius; sz = lz * this.primRadius;
    } else {
      const rLen = Math.hypot(lx, lz);
      if (ly * this.primHalfHeight >= -ly * this.primHalfHeight + rLen * this.primRadius) {
        sy = this.primHalfHeight;
      } else {
        sy = -this.primHalfHeight;
        if (rLen > 0.20) { sx = (lx / rLen) * this.primRadius; sz = (lz / rLen) * this.primRadius; }
      }
    }
    outOffset.set(
      this.axisX.x * sx + this.axisY.x * sy + this.axisZ.x * sz,
      this.axisX.y * sx + this.axisY.y * sy + this.axisZ.y * sz,
      this.axisX.z * sx + this.axisY.z * sy + this.axisZ.z * sz
    );
  }

  wakeUp() {
    this.isSleeping = false;
    this.sleepTimer = 0;
  }

  applyForce(f) {
    if (this.invMass <= 0) return;
    this.wakeUp();
    this.forceAccum.addScaled(f, 1.0);
  }

  applyImpulse(imp) {
    if (this.invMass <= 0) return;
    this.wakeUp();
    this.linearVelocity.addScaled(imp, this.invMass);
  }
}

export class SpringJoint {
  constructor(bodyA, anchorPos = new Vec3(0, 1.75, 0), restLength = 1.35, stiffness = 44.0, damping = 4.8) {
    this.bodyA = bodyA;
    this.anchorPos = anchorPos;
    this.restLength = restLength;
    this.stiffness = stiffness;
    this.damping = damping;
    this.enabled = false;
  }

  solve(dt) {
    if (!this.enabled || !this.bodyA || this.bodyA.invMass <= 0) return;
    const dx = this.bodyA.position.x - this.anchorPos.x;
    const dy = this.bodyA.position.y - this.anchorPos.y;
    const dz = this.bodyA.position.z - this.anchorPos.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 1e-5) return;

    const nx = dx / dist, ny = dy / dist, nz = dz / dist;
    const vAlong = this.bodyA.linearVelocity.x * nx + this.bodyA.linearVelocity.y * ny + this.bodyA.linearVelocity.z * nz;
    const fMag = -this.stiffness * (dist - this.restLength) - this.damping * vAlong;

    this.bodyA.wakeUp();
    this.bodyA.forceAccum.x += nx * fMag;
    this.bodyA.forceAccum.y += ny * fMag;
    this.bodyA.forceAccum.z += nz * fMag;
    this.bodyA.angularVelocity.x += nz * fMag * 0.002 * dt;
    this.bodyA.angularVelocity.z -= nx * fMag * 0.002 * dt;
  }
}

export class SoftBodyCloth {
  constructor(cols = 11, rows = 8, spacing = 0.19) {
    this.cols = cols;
    this.rows = rows;
    this.spacing = spacing;
    this.enabled = false;
    const n = cols * rows;
    this.pos = new Float32Array(n * 3);
    this.prev = new Float32Array(n * 3);
    this.pinned = new Uint8Array(n);
    this.reset(new Vec3(-1.8, 1.45, -0.9));
  }

  reset(origin) {
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const i = r * this.cols + c;
        const x = origin.x + (c - (this.cols - 1) * 0.5) * this.spacing;
        const y = origin.y - r * this.spacing;
        const z = origin.z;
        this.pos[i * 3] = this.prev[i * 3] = x;
        this.pos[i * 3 + 1] = this.prev[i * 3 + 1] = y;
        this.pos[i * 3 + 2] = this.prev[i * 3 + 2] = z;
        this.pinned[i] = (r === 0 && (c === 0 || c === this.cols - 1 || c === (this.cols >> 1))) ? 1 : 0;
      }
    }
  }

  step(dt, timeSec) {
    if (!this.enabled) return;
    const dt2 = dt * dt;
    const n = this.cols * this.rows;
    const gust = Math.sin(timeSec * 3.1) * 0.7 + 1.1;

    for (let i = 0; i < n; i++) {
      if (this.pinned[i]) continue;
      const b = i * 3;
      const vx = (this.pos[b] - this.prev[b]) * 0.985;
      const vy = (this.pos[b + 1] - this.prev[b + 1]) * 0.985;
      const vz = (this.pos[b + 2] - this.prev[b + 2]) * 0.985;
      this.prev[b] = this.pos[b];
      this.prev[b + 1] = this.pos[b + 1];
      this.prev[b + 2] = this.pos[b + 2];
      this.pos[b] += vx + 1.8 * gust * dt2;
      this.pos[b + 1] += vy - 9.81 * dt2;
      this.pos[b + 2] += vz + 1.1 * gust * dt2;
    }

    for (let iter = 0; iter < 4; iter++) {
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          const i = r * this.cols + c;
          if (c + 1 < this.cols) this._constrain(i, i + 1, this.spacing);
          if (r + 1 < this.rows) this._constrain(i, i + this.cols, this.spacing);
        }
      }
    }
  }

  _constrain(iA, iB, rest) {
    const a = iA * 3, b = iB * 3;
    const dx = this.pos[b] - this.pos[a];
    const dy = this.pos[b + 1] - this.pos[a + 1];
    const dz = this.pos[b + 2] - this.pos[a + 2];
    const d = Math.hypot(dx, dy, dz);
    if (d < 1e-6) return;
    const diff = (d - rest) / d;
    const pA = this.pinned[iA], pB = this.pinned[iB];
    if (pA && pB) return;
    if (pA) {
      this.pos[b] -= dx * diff; this.pos[b + 1] -= dy * diff; this.pos[b + 2] -= dz * diff;
    } else if (pB) {
      this.pos[a] += dx * diff; this.pos[a + 1] += dy * diff; this.pos[a + 2] += dz * diff;
    } else {
      const h = 0.5 * diff;
      this.pos[a] += dx * h; this.pos[a + 1] += dy * h; this.pos[a + 2] += dz * h;
      this.pos[b] -= dx * h; this.pos[b + 1] -= dy * h; this.pos[b + 2] -= dz * h;
    }
  }
}

const GRID_DIM = 16;
const GRID_CELLS = GRID_DIM * GRID_DIM;
const CELL_SIZE = 1.25;
const GRID_HALF = (GRID_DIM * CELL_SIZE) * 0.5;

// I^-1 in the body's rotated principal-axis frame, used by contact impulses.
function inverseInertiaVector(b, x, y, z, out) {
  const ax=b.axisX, ay=b.axisY, az=b.axisZ, ii=b.invInertia;
  const lx=(x*ax.x+y*ax.y+z*ax.z)*ii.x;
  const ly=(x*ay.x+y*ay.y+z*ay.z)*ii.y;
  const lz=(x*az.x+y*az.y+z*az.z)*ii.z;
  out.set(ax.x*lx+ay.x*ly+az.x*lz,ax.y*lx+ay.y*ly+az.y*lz,ax.z*lx+ay.z*ly+az.z*lz);
}
function contactAngularDenominator(b,r,x,y,z,tmp) {
  const tx=r.y*z-r.z*y, ty=r.z*x-r.x*z, tz=r.x*y-r.y*x;
  inverseInertiaVector(b,tx,ty,tz,tmp);
  return tx*tmp.x+ty*tmp.y+tz*tmp.z;
}
function contactRelativeVelocity(a,b,ra,rb,out) {
  out.set(b.linearVelocity.x+(b.angularVelocity.y*rb.z-b.angularVelocity.z*rb.y)-a.linearVelocity.x-(a.angularVelocity.y*ra.z-a.angularVelocity.z*ra.y),
    b.linearVelocity.y+(b.angularVelocity.z*rb.x-b.angularVelocity.x*rb.z)-a.linearVelocity.y-(a.angularVelocity.z*ra.x-a.angularVelocity.x*ra.z),
    b.linearVelocity.z+(b.angularVelocity.x*rb.y-b.angularVelocity.y*rb.x)-a.linearVelocity.z-(a.angularVelocity.x*ra.y-a.angularVelocity.y*ra.x));
}
function applyContactImpulse(b,r,x,y,z,sign,tmp) {
  b.linearVelocity.x+=x*sign*b.invMass; b.linearVelocity.y+=y*sign*b.invMass; b.linearVelocity.z+=z*sign*b.invMass;
  inverseInertiaVector(b,(r.y*z-r.z*y)*sign,(r.z*x-r.x*z)*sign,(r.x*y-r.y*x)*sign,tmp);
  b.angularVelocity.x+=tmp.x; b.angularVelocity.y+=tmp.y; b.angularVelocity.z+=tmp.z;
}

export class PhysicsWorld {
  constructor() {
    this.bodies = [];
    this.staticColliders = [];
    this.joints = [];
    this.cloth = new SoftBodyCloth();

    this.gravity = new Vec3(0, -9.81, 0);
    this.gravityEnabled = false;
    this.buoyancyEnabled = false;
    this.vortexEnabled = false;
    this.waterLevelY = -0.32;
    this.floorY = -1.15;
    this.arenaBounds = 7.5;
    this.subSteps = 2;
    this.sleepOptimizationEnabled = true;

    this.lastStepMs = 0;
    this.activeCount = 0;
    this.sleepingCount = 0;

    // === FluxPhys™ v3.0 Custom Multi-Parameter Lightweight Realism Engine ===
    this.fluxPhysEnabled = true; // Active in v3.0.0; toggled off in v2.1.0 Classic mode
    this.airDensity = 1.225;     // kg/m^3 standard sea-level atmosphere
    this.windEnabled = false;
    this.windSpeedMps = 6.5;
    this.magnusLiftEnabled = true;
    this.gyroPrecessionEnabled = true;
    this.lastAeroDragForceN = 0;
    this.lastMagnusForceN = 0;
    this.lastImpactJoules = 0;
    this.impactEvents = [];      // Drained each frame by EchoWave™ 3D Spatial Audio!
    this._maxImpactEventsPerStep = 6;

    this._cellHeads = new Int32Array(GRID_CELLS);
    this._nodeBodyIdx = new Int32Array(1024);
    this._nodeNext = new Int32Array(1024);
    this._pairStamp = new Int32Array(64 * 64);
    this._frameForces = new Float64Array(0);
    this._stampId = 1;
    this.fixedStepEnabled = false;
    this.fixedStep = 1 / 60;
    this.maxFixedSteps = 6;
    this._accumulator = 0;

    this._tmpClosest = new Vec3();
    this._tmpNormal = new Vec3();
    this._tmpR1 = new Vec3();
    this._tmpR2 = new Vec3();
    this._tmpContactInertia = new Vec3();
    this._tmpContactVelocity = new Vec3();
    this._tmpSpinQ = new Quat();
  }

  sampleWaveHeight(x, z, timeSec) {
    const w1 = Math.sin(x * 1.85 + z * 1.35 + timeSec * 2.25) * 0.042;
    const w2 = Math.cos(-x * 1.25 + z * 2.20 - timeSec * 1.80) * 0.032;
    const rad = Math.hypot(x, z);
    const w3 = Math.sin(rad * 4.20 - timeSec * 3.40) * 0.020 * Math.exp(-rad * 0.22);
    return this.waterLevelY + w1 + w2 + w3;
  }

  wakeAll() {
    for (const b of this.bodies) b.wakeUp();
  }

  triggerExplosion(epicenter = new Vec3(0, -0.8, 0), force = 9.2, radius = 6.8) {
    for (const b of this.bodies) {
      if (b.invMass <= 0) continue;
      let dx = b.position.x - epicenter.x;
      let dy = b.position.y - epicenter.y + 0.45;
      let dz = b.position.z - epicenter.z;
      let dist = Math.hypot(dx, dy, dz);
      if (dist < 0.05) { dx = 0.2; dy = 1.0; dz = -0.15; dist = 1.03; }
      if (dist < radius) {
        const atten = ((1.0 - (dist / radius) * 0.7) * force * Math.max(0.8, b.mass * 0.45)) / dist;
        b.applyImpulse(new Vec3(dx * atten, dy * atten, dz * atten));
        b.angularVelocity.addScaled(new Vec3(3.2, -4.4, 2.7), 1.0);
      }
    }
  }

  triggerExplosionImpulse(origin, radius = 8.5, impulse = 11.5) {
    const ox = Array.isArray(origin) ? origin[0] : (origin?.x ?? 0);
    const oy = Array.isArray(origin) ? origin[1] : (origin?.y ?? -0.8);
    const oz = Array.isArray(origin) ? origin[2] : (origin?.z ?? 0);
    this.triggerExplosion(new Vec3(ox, oy, oz), impulse, radius);
  }

  _emitImpactEvent(x, y, z, joules, speed, soundClass, isWater = false) {
    this.lastImpactJoules = Math.max(this.lastImpactJoules * 0.85, joules);
    if (this.impactEvents.length >= this._maxImpactEventsPerStep) return;
    if (joules < 0.08 && !isWater) return;
    this.impactEvents.push({ x, y, z, joules, speed, soundClass, isWater });
  }

  /** Bounded fixed-timestep integration; avoids a render-rate dependent simulation. */
  advance(dt, timeSec) {
    if (!Number.isFinite(dt) || dt <= 0) return 0;
    const h = this.fixedStep;
    if (!Number.isFinite(h) || h <= 0 || h > 0.033) throw new Error('Invalid fixed physics timestep (must be at most 0.033 seconds)');
    const maxSteps = Math.max(1, Math.min(32, this.maxFixedSteps | 0));
    this._accumulator = Math.min(this._accumulator + dt, h * maxSteps);
    const events = []; let elapsedMs = 0, steps = 0;
    while (this._accumulator + 1e-10 >= h && steps < maxSteps) {
      this._accumulator -= h;
      this.step(h, timeSec - this._accumulator);
      events.push(...this.impactEvents); elapsedMs += this.lastStepMs; steps++;
    }
    this.impactEvents = events.slice(0, this._maxImpactEventsPerStep);
    this.lastStepMs = elapsedMs;
    return steps;
  }

  resetAccumulator() { this._accumulator = 0; }

  step(dt, timeSec) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const t0 = performance.now();
    this.impactEvents.length = 0;
    this.lastAeroDragForceN = 0;
    this.lastMagnusForceN = 0;
    const clamped = Math.min(dt, 0.033);
    const bodyCount = this.bodies.length;
    // FluxPhys™ uses analytical closed-form integration, needing fewer substeps while preserving high fidelity!
    const steps = bodyCount > 32 ? 1 : (this.fluxPhysEnabled ? 2 : Math.max(1, this.subSteps));
    const h = clamped / steps;

    // Dynamic turbulent wind vector when wind field is enabled
    const gust = 0.78 + 0.28 * Math.sin(timeSec * 2.1) + 0.14 * Math.cos(timeSec * 5.3);
    const windVx = this.windEnabled ? this.windSpeedMps * gust : 0;
    const windVy = this.windEnabled ? 0.35 * Math.sin(timeSec * 3.4) : 0;
    const windVz = this.windEnabled ? this.windSpeedMps * 0.42 * Math.cos(timeSec * 1.6) : 0;

    // External forces persist across internal substeps; spring and buoyancy forces are recomputed.
    if (this._frameForces.length < bodyCount * 6) this._frameForces = new Float64Array(bodyCount * 6);
    for (let i=0; i<bodyCount; i++) {
      const b=this.bodies[i], k=i*6;
      this._frameForces[k]=b.forceAccum.x; this._frameForces[k+1]=b.forceAccum.y; this._frameForces[k+2]=b.forceAccum.z;
      this._frameForces[k+3]=b.torqueAccum.x; this._frameForces[k+4]=b.torqueAccum.y; this._frameForces[k+5]=b.torqueAccum.z;
    }
    for (let s = 0; s < steps; s++) {
      for (let i=0;i<bodyCount;i++) {
        const b=this.bodies[i], k=i*6;
        b.forceAccum.set(this._frameForces[k],this._frameForces[k+1],this._frameForces[k+2]);
        b.torqueAccum.set(this._frameForces[k+3],this._frameForces[k+4],this._frameForces[k+5]);
      }
      for (const j of this.joints) j.solve(h);

      for (let i = 0; i < bodyCount; i++) {
        const b = this.bodies[i];
        if (b.isStatic || b.isKinematic) {
          b.updateAxesAndAABB();
          continue;
        }
        if (this.sleepOptimizationEnabled && b.isSleeping && !this.windEnabled) continue;

        if (this.gravityEnabled) {
          b.linearVelocity.addScaled(this.gravity, h);
        }

        if (this.vortexEnabled) {
          const rx = -b.position.x, rz = -b.position.z;
          const dist = Math.hypot(rx, rz);
          if (dist > 0.05 && dist < 7.0) {
            const tx = -rz / dist, tz = rx / dist;
            b.linearVelocity.x += (tx * 7.2 + (rx / dist) * 2.2) * h;
            b.linearVelocity.z += (tz * 7.2 + (rz / dist) * 2.2) * h;
          }
        }

        // === FluxPhys™ Multi-Parameter Aerodynamics, Magnus Lift & Gyroscopic Precession ===
        if (this.fluxPhysEnabled && this.airDensity > 0) {
          const rvx = b.linearVelocity.x - windVx;
          const rvy = b.linearVelocity.y - windVy;
          const rvz = b.linearVelocity.z - windVz;
          const relSpeed = Math.hypot(rvx, rvy, rvz);

          if (relSpeed > 0.02) {
            // 1. Closed-form analytical quadratic aerodynamic drag (unconditionally stable in O(1)!)
            const kDrag = 0.5 * this.airDensity * b.dragCoefficient * b.crossSectionArea;
            const dragForceN = kDrag * relSpeed * relSpeed;
            if (i === 0 || dragForceN > this.lastAeroDragForceN) this.lastAeroDragForceN = dragForceN;
            const decay = Math.exp(-(kDrag * relSpeed * b.invMass) * h);
            b.linearVelocity.x = windVx + rvx * decay;
            b.linearVelocity.y = windVy + rvy * decay;
            b.linearVelocity.z = windVz + rvz * decay;

            // 2. Magnus Spin-Curve Lift Force: F_m = S * (omega x v_rel)
            if (this.magnusLiftEnabled) {
              const wx = b.angularVelocity.x, wy = b.angularVelocity.y, wz = b.angularVelocity.z;
              const cx = wy * rvz - wz * rvy;
              const cy = wz * rvx - wx * rvz;
              const cz = wx * rvy - wy * rvx;
              const sMag = 0.5 * this.airDensity * b.magnusLiftFactor * b.crossSectionArea * b.primRadius;
              const magForceN = sMag * Math.hypot(cx, cy, cz);
              if (magForceN > this.lastMagnusForceN) this.lastMagnusForceN = magForceN;
              const scaleM = sMag * b.invMass * h;
              b.linearVelocity.x += cx * scaleM;
              b.linearVelocity.y += cy * scaleM;
              b.linearVelocity.z += cz * scaleM;
            }
          }

          // 3. Anisotropic Gyroscopic Precession Torque: tau = -omega x (I * omega)
          if (this.gyroPrecessionEnabled && b.inertia) {
            const wx = b.angularVelocity.x, wy = b.angularVelocity.y, wz = b.angularVelocity.z;
            const Lx = b.inertia.x * wx, Ly = b.inertia.y * wy, Lz = b.inertia.z * wz;
            const gx = -(wy * Lz - wz * Ly);
            const gy = -(wz * Lx - wx * Lz);
            const gz = -(wx * Ly - wy * Lx);
            b.angularVelocity.x += gx * b.invInertia.x * h;
            b.angularVelocity.y += gy * b.invInertia.y * h;
            b.angularVelocity.z += gz * b.invInertia.z * h;
          }
        }

        // Realistic Archimedes Buoyancy & Sinking (mass vs displacedWaterMassKg!)
        if (this.buoyancyEnabled) {
          const surfaceY = this.sampleWaveHeight(b.position.x, b.position.z, timeSec);
          const bottomExt = b.supportExtentAlong(0, -1, 0);
          const topExt = b.supportExtentAlong(0, 1, 0);
          const totalH = Math.max(0.15, bottomExt + topExt);
          const bottomY = b.position.y - bottomExt;

          if (bottomY < surfaceY) {
            const subFrac = Math.max(0, Math.min(1, (surfaceY - bottomY) / totalH));
            if (!b.wasSubmerged && s === 0 && b.linearVelocity.y < -0.65) {
              const splashJ = 0.5 * b.mass * b.linearVelocity.y * b.linearVelocity.y;
              this._emitImpactEvent(b.position.x, surfaceY, b.position.z, splashJ, Math.abs(b.linearVelocity.y), b.materialSoundClass, true);
            }
            b.wasSubmerged = true;
            const buoyantForceY = b.displacedWaterMassKg * 9.81 * subFrac;
            b.forceAccum.y += buoyantForceY;

            // FluxPhys™ Hydrodynamic Added-Mass + Viscous Drag
            const dragMul = this.fluxPhysEnabled ? (1.0 + 0.35 * Math.hypot(b.linearVelocity.x, b.linearVelocity.y, b.linearVelocity.z)) : 1.0;
            const waterLinDrag = Math.max(0.68, 1.0 - 2.6 * dragMul * subFrac * h);
            const waterAngDrag = Math.max(0.66, 1.0 - 3.4 * subFrac * h);
            b.linearVelocity.x *= waterLinDrag;
            b.linearVelocity.y *= Math.max(0.68, 1.0 - 3.2 * dragMul * subFrac * h);
            b.linearVelocity.z *= waterLinDrag;
            b.angularVelocity.x *= waterAngDrag;
            b.angularVelocity.y *= waterAngDrag;
            b.angularVelocity.z *= waterAngDrag;

            if (b.mass <= b.displacedWaterMassKg && subFrac > 0.15) {
              b.forceAccum.x += Math.cos(b.position.z * 1.4 + timeSec * 1.9) * 0.45 * b.displacedWaterMassKg * subFrac;
              b.forceAccum.z += Math.sin(b.position.x * 1.4 - timeSec * 1.6) * 0.45 * b.displacedWaterMassKg * subFrac;
            }
          } else {
            b.wasSubmerged = false;
          }
        } else {
          b.wasSubmerged = false;
        }

        b.linearVelocity.addScaled(b.forceAccum, b.invMass * h);
        b.angularVelocity.x += b.torqueAccum.x * b.invInertia.x * h;
        b.angularVelocity.y += b.torqueAccum.y * b.invInertia.y * h;
        b.angularVelocity.z += b.torqueAccum.z * b.invInertia.z * h;

        const linDamp = Math.max(0, 1.0 - b.linearDamping * h);
        const angDamp = Math.max(0, 1.0 - b.angularDamping * h);
        b.linearVelocity.x *= linDamp; b.linearVelocity.y *= linDamp; b.linearVelocity.z *= linDamp;
        b.angularVelocity.x *= angDamp; b.angularVelocity.y *= angDamp; b.angularVelocity.z *= angDamp;

        b.position.addScaled(b.linearVelocity, h);

        const wx = b.angularVelocity.x, wy = b.angularVelocity.y, wz = b.angularVelocity.z;
        const wMag = Math.hypot(wx, wy, wz);
        if (wMag > 1e-5) {
          this._tmpSpinQ.setAxisAngle(wx / wMag, wy / wMag, wz / wMag, wMag * h);
          b.rotation.mulLeft(this._tmpSpinQ);
        }

        b.forceAccum.set(0, 0, 0);
        b.torqueAccum.set(0, 0, 0);
        b.updateAxesAndAABB();

        this._solveFloorAndWalls(b, h);
        this._solveStaticColliders(b, h);
      }

      this._solveDynamicGridBroadphase(bodyCount);
    }

    // Static and sleeping bodies also must not carry a stale force into the next frame.
    for (const b of this.bodies) { b.forceAccum.set(0,0,0); b.torqueAccum.set(0,0,0); }
    this.cloth.step(clamped, timeSec);

    this.activeCount = 0;
    this.sleepingCount = 0;
    for (const b of this.bodies) {
      if (b.isStatic || b.isKinematic) continue;
      const v2 = b.linearVelocity.lenSq();
      const w2 = b.angularVelocity.lenSq();
      if (this.sleepOptimizationEnabled && !this.vortexEnabled && !this.buoyancyEnabled && v2 < 0.0022 && w2 < 0.008) {
        b.sleepTimer += clamped;
        if (b.sleepTimer > 0.65) {
          b.isSleeping = true;
          b.linearVelocity.set(0, 0, 0);
          b.angularVelocity.set(0, 0, 0);
        }
      } else {
        b.sleepTimer = 0;
        b.isSleeping = false;
      }
      if (b.isSleeping) this.sleepingCount++;
      else this.activeCount++;
    }

    this.lastStepMs = performance.now() - t0;
  }

  _solveFloorAndWalls(b, dt) {
    const extDown = b.supportExtentAlong(0, -1, 0);
    const minBottom = b.position.y - extDown;
    if (minBottom < this.floorY) {
      b.position.y += (this.floorY - minBottom);
      b.computeContactOffset(0, -1, 0, this._tmpR1);
      this._applySurfaceImpulse(b, 0, 1, 0, this._tmpR1, b.restitution, b.dynamicFriction, dt);
      b.updateAxesAndAABB();
    }

    const bound = this.arenaBounds;
    let correctedWall = false;
    const extPosX = b.supportExtentAlong(1, 0, 0);
    if (b.position.x + extPosX > bound) {
      b.position.x = bound - extPosX; correctedWall = true;
      if (b.linearVelocity.x > 0) b.linearVelocity.x = -b.linearVelocity.x * b.restitution;
    }
    const extNegX = b.supportExtentAlong(-1, 0, 0);
    if (b.position.x - extNegX < -bound) {
      b.position.x = -bound + extNegX; correctedWall = true;
      if (b.linearVelocity.x < 0) b.linearVelocity.x = -b.linearVelocity.x * b.restitution;
    }
    const extPosZ = b.supportExtentAlong(0, 0, 1);
    if (b.position.z + extPosZ > bound) {
      b.position.z = bound - extPosZ; correctedWall = true;
      if (b.linearVelocity.z > 0) b.linearVelocity.z = -b.linearVelocity.z * b.restitution;
    }
    const extNegZ = b.supportExtentAlong(0, 0, -1);
    if (b.position.z - extNegZ < -bound) {
      b.position.z = -bound + extNegZ; correctedWall = true;
      if (b.linearVelocity.z < 0) b.linearVelocity.z = -b.linearVelocity.z * b.restitution;
    }
    // Wall correction must be reflected in broadphase bounds in the same substep.
    if (correctedWall) b.updateAxesAndAABB();
  }

  _solveStaticColliders(b, dt) {
    const scCount = this.staticColliders.length;
    for (let i = 0; i < scCount; i++) {
      const sc = this.staticColliders[i];
      if (b.aabbMaxX < sc.minX || b.aabbMinX > sc.maxX ||
          b.aabbMaxY < sc.minY || b.aabbMinY > sc.maxY ||
          b.aabbMaxZ < sc.minZ || b.aabbMinZ > sc.maxZ) continue;

      const signedDist = sc.closestPointAndNormal(b.position.x, b.position.y, b.position.z, this._tmpClosest, this._tmpNormal);
      const nx = this._tmpNormal.x, ny = this._tmpNormal.y, nz = this._tmpNormal.z;
      const supportR = b.supportExtentAlong(-nx, -ny, -nz);
      const pen = supportR - signedDist;
      if (pen > 0) {
        b.position.x += nx * pen;
        b.position.y += ny * pen;
        b.position.z += nz * pen;
        b.computeContactOffset(-nx, -ny, -nz, this._tmpR1);
        this._applySurfaceImpulse(
          b, nx, ny, nz, this._tmpR1,
          Math.min(b.restitution, sc.restitution),
          Math.max(b.dynamicFriction, sc.friction),
          dt
        );
        b.updateAxesAndAABB();
      }
    }
  }

  _applySurfaceImpulse(b, nx, ny, nz, r, rest, fric, dt) {
    const vcx = b.linearVelocity.x + (b.angularVelocity.y * r.z - b.angularVelocity.z * r.y);
    const vcy = b.linearVelocity.y + (b.angularVelocity.z * r.x - b.angularVelocity.x * r.z);
    const vcz = b.linearVelocity.z + (b.angularVelocity.x * r.y - b.angularVelocity.y * r.x);

    const vn = vcx * nx + vcy * ny + vcz * nz;
    if (vn >= 0) return;

    const rxnX = r.y * nz - r.z * ny;
    const rxnY = r.z * nx - r.x * nz;
    const rxnZ = r.x * ny - r.y * nx;
    const angTerm = rxnX * rxnX * b.invInertia.x + rxnY * rxnY * b.invInertia.y + rxnZ * rxnZ * b.invInertia.z;
    const effMass = b.invMass + angTerm;
    if (effMass <= 1e-6) return;

    const impactSpeed = -vn;
    // FluxPhys™ Viscoelastic Velocity-Dependent Restitution + Acoustic Impact Energy (Joules)
    let bounce = impactSpeed > 0.72 ? rest : 0;
    if (this.fluxPhysEnabled && bounce > 0) {
      bounce *= Math.pow(1.0 + 0.10 * Math.max(0, impactSpeed - 2.8), -0.32) * (0.75 + 0.25 * b.surfaceHardness);
    }
    const jn = -(1.0 + bounce) * vn / effMass;

    if (impactSpeed > 0.85) {
      const impactJ = 0.5 * (1.0 / effMass) * impactSpeed * impactSpeed;
      this._emitImpactEvent(
        b.position.x + r.x, b.position.y + r.y, b.position.z + r.z,
        impactJ, impactSpeed, b.materialSoundClass, false
      );
    }

    b.linearVelocity.x += nx * jn * b.invMass;
    b.linearVelocity.y += ny * jn * b.invMass;
    b.linearVelocity.z += nz * jn * b.invMass;

    b.angularVelocity.x += rxnX * jn * b.invInertia.x * 0.55;
    b.angularVelocity.y += rxnY * jn * b.invInertia.y * 0.55;
    b.angularVelocity.z += rxnZ * jn * b.invInertia.z * 0.55;

    // Coulomb Dual Static/Dynamic Friction + Rolling Resistance
    let tx = vcx - nx * vn, ty = vcy - ny * vn, tz = vcz - nz * vn;
    const tLen = Math.hypot(tx, ty, tz);
    if (tLen > 1e-4) {
      tx /= tLen; ty /= tLen; tz /= tLen;
      let jt = -tLen / effMass;
      if (this.fluxPhysEnabled) {
        const staticLimit = jn * Math.max(fric * 1.32, b.staticFriction);
        const dynLimit = jn * fric;
        if (Math.abs(jt) > staticLimit) {
          jt = jt > 0 ? dynLimit : -dynLimit;
        }
      } else {
        const maxF = jn * fric;
        jt = Math.max(-maxF, Math.min(maxF, jt));
      }
      b.linearVelocity.x += tx * jt * b.invMass;
      b.linearVelocity.y += ty * jt * b.invMass;
      b.linearVelocity.z += tz * jt * b.invMass;

      const rxtX = r.y * tz - r.z * ty;
      const rxtY = r.z * tx - r.x * tz;
      const rxtZ = r.x * ty - r.y * tx;
      b.angularVelocity.x += rxtX * jt * b.invInertia.x * 0.65;
      b.angularVelocity.y += rxtY * jt * b.invInertia.y * 0.65;
      b.angularVelocity.z += rxtZ * jt * b.invInertia.z * 0.65;
    }

    // FluxPhys™ Physical Rolling Resistance on contact surfaces
    if (this.fluxPhysEnabled && ny > 0.65) {
      const rollDecay = Math.max(0.88, 1.0 - b.rollingResistance * 12.0 * dt);
      b.angularVelocity.x *= rollDecay;
      b.angularVelocity.y *= rollDecay;
      b.angularVelocity.z *= rollDecay;
    }

    // Flat-face settling assist for Cube, Cylinder, Cone, Torus
    if (ny > 0.85 && Math.abs(vn) < 1.2) {
      if (b.shapeType === 0) {
        let bestAx = b.axisY, bestDot = Math.abs(b.axisY.y);
        let sign = b.axisY.y >= 0 ? 1 : -1;
        if (Math.abs(b.axisX.y) > bestDot) { bestDot = Math.abs(b.axisX.y); bestAx = b.axisX; sign = b.axisX.y >= 0 ? 1 : -1; }
        if (Math.abs(b.axisZ.y) > bestDot) { bestDot = Math.abs(b.axisZ.y); bestAx = b.axisZ; sign = b.axisZ.y >= 0 ? 1 : -1; }
        if (bestDot > 0.84 && bestDot < 0.9999) {
          b.angularVelocity.x += (-bestAx.z * sign) * 9.0 * dt;
          b.angularVelocity.z += (bestAx.x * sign) * 9.0 * dt;
        }
      } else if (b.shapeType === 2 || b.shapeType === 3) {
        const ay = b.axisY.y;
        if (Math.abs(ay) > 0.84 && Math.abs(ay) < 0.9999) {
          const sign = ay >= 0 ? 1 : -1;
          b.angularVelocity.x += (-b.axisY.z * sign) * 8.5 * dt;
          b.angularVelocity.z += (b.axisY.x * sign) * 8.5 * dt;
        }
      } else if (b.shapeType === 5 && b.axisY.y > 0.80 && b.axisY.y < 0.9999) {
        b.angularVelocity.x += (-b.axisY.z) * 8.5 * dt;
        b.angularVelocity.z += (b.axisY.x) * 8.5 * dt;
      }
      b.angularVelocity.x *= 0.93;
      b.angularVelocity.y *= 0.93;
      b.angularVelocity.z *= 0.93;
    }
  }

  _solveDynamicGridBroadphase(n) {
    if (n <= 1) return;
    this._cellHeads.fill(-1);
    let nodePtr = 0;

    for (let i = 0; i < n; i++) {
      const b = this.bodies[i];
      const minCX = Math.max(0, Math.min(GRID_DIM - 1, ((b.aabbMinX + GRID_HALF) / CELL_SIZE) | 0));
      const maxCX = Math.max(0, Math.min(GRID_DIM - 1, ((b.aabbMaxX + GRID_HALF) / CELL_SIZE) | 0));
      const minCZ = Math.max(0, Math.min(GRID_DIM - 1, ((b.aabbMinZ + GRID_HALF) / CELL_SIZE) | 0));
      const maxCZ = Math.max(0, Math.min(GRID_DIM - 1, ((b.aabbMaxZ + GRID_HALF) / CELL_SIZE) | 0));

      for (let cz = minCZ; cz <= maxCZ; cz++) {
        const rowOff = cz * GRID_DIM;
        for (let cx = minCX; cx <= maxCX; cx++) {
          if (nodePtr >= this._nodeBodyIdx.length) {
            const bodies = new Int32Array(this._nodeBodyIdx.length * 2);
            const next = new Int32Array(this._nodeNext.length * 2);
            bodies.set(this._nodeBodyIdx); next.set(this._nodeNext);
            this._nodeBodyIdx = bodies; this._nodeNext = next;
          }
          const cell = rowOff + cx;
          this._nodeBodyIdx[nodePtr] = i;
          this._nodeNext[nodePtr] = this._cellHeads[cell];
          this._cellHeads[cell] = nodePtr++;
        }
      }
    }

    this._stampId++;
    if (this._stampId > 100000000) {
      this._pairStamp.fill(0);
      this._stampId = 1;
    }
    if (this._pairStamp.length < n * n) this._pairStamp = new Int32Array(n * n);

    for (let cell = 0; cell < GRID_CELLS; cell++) {
      for (let pA = this._cellHeads[cell]; pA !== -1; pA = this._nodeNext[pA]) {
        const i = this._nodeBodyIdx[pA];
        const a = this.bodies[i];
        for (let pB = this._nodeNext[pA]; pB !== -1; pB = this._nodeNext[pB]) {
          const j = this._nodeBodyIdx[pB];
          const lo = Math.min(i, j), hi = Math.max(i, j);
          const pKey = lo * n + hi;
          if (this._pairStamp[pKey] === this._stampId) continue;
          this._pairStamp[pKey] = this._stampId;
          const b = this.bodies[j];
          if ((a.invMass <= 0 && b.invMass <= 0) ||
              (this.sleepOptimizationEnabled && a.isSleeping && b.isSleeping)) continue;
          if (a.aabbMaxX < b.aabbMinX || a.aabbMinX > b.aabbMaxX ||
              a.aabbMaxY < b.aabbMinY || a.aabbMinY > b.aabbMaxY ||
              a.aabbMaxZ < b.aabbMinZ || a.aabbMinZ > b.aabbMaxZ) continue;
          this._solveShapePair(a, b);
        }
      }
    }
  }

  _solveShapePair(a, b) {
    let nx = b.position.x - a.position.x;
    let ny = b.position.y - a.position.y;
    let nz = b.position.z - a.position.z;
    let dist = Math.hypot(nx, ny, nz);
    if (dist < 1e-4) { nx = 0; ny = 1; nz = 0; dist = 1e-4; }
    else { nx /= dist; ny /= dist; nz /= dist; }

    if (a.shapeType === 0) {
      const lx = nx * a.axisX.x + ny * a.axisX.y + nz * a.axisX.z;
      const ly = nx * a.axisY.x + ny * a.axisY.y + nz * a.axisY.z;
      const lz = nx * a.axisZ.x + ny * a.axisZ.y + nz * a.axisZ.z;
      const ax = Math.abs(lx), ay = Math.abs(ly), az = Math.abs(lz);
      if (ax > ay && ax > az && ax > 0.72) {
        const s = lx >= 0 ? 1 : -1;
        nx = a.axisX.x * s; ny = a.axisX.y * s; nz = a.axisX.z * s;
      } else if (ay > ax && ay > az && ay > 0.72) {
        const s = ly >= 0 ? 1 : -1;
        nx = a.axisY.x * s; ny = a.axisY.y * s; nz = a.axisY.z * s;
      } else if (az > 0.72) {
        const s = lz >= 0 ? 1 : -1;
        nx = a.axisZ.x * s; ny = a.axisZ.y * s; nz = a.axisZ.z * s;
      }
    }

    const projDist = (b.position.x - a.position.x) * nx + (b.position.y - a.position.y) * ny + (b.position.z - a.position.z) * nz;
    const ra = a.supportExtentAlong(nx, ny, nz);
    const rb = b.supportExtentAlong(-nx, -ny, -nz);
    const pen = (ra + rb) - projDist;
    if (pen <= 0) return;

    // Do not reset sleep timers on every resting contact. Wake a sleeper only
    // for an active dynamic contact or a substantial new overlap.
    if (a.isSleeping && ((b.invMass > 0 && !b.isSleeping) || pen > 0.02)) a.wakeUp();
    if (b.isSleeping && ((a.invMass > 0 && !a.isSleeping) || pen > 0.02)) b.wakeUp();
    if ((a.isSleeping || a.invMass <= 0) && (b.isSleeping || b.invMass <= 0) && pen <= 0.02) return;
    const totalInvMass = a.invMass + b.invMass;
    if (totalInvMass <= 0) return;

    const corr = (Math.max(pen - 0.003, 0) / totalInvMass) * 0.82;
    a.position.x -= nx * corr * a.invMass;
    a.position.y -= ny * corr * a.invMass;
    a.position.z -= nz * corr * a.invMass;
    b.position.x += nx * corr * b.invMass;
    b.position.y += ny * corr * b.invMass;
    b.position.z += nz * corr * b.invMass;

    a.computeContactOffset(nx, ny, nz, this._tmpR1);
    b.computeContactOffset(-nx, -ny, -nz, this._tmpR2);

    // Positional correction changes bounds even if the bodies are separating.
    a.updateAxesAndAABB(); b.updateAxesAndAABB();
    const contactA=this._tmpR1, contactB=this._tmpR2, tmp=this._tmpContactInertia;
    const relative=this._tmpContactVelocity;
    contactRelativeVelocity(a,b,contactA,contactB,relative);
    let rvx=relative.x,rvy=relative.y,rvz=relative.z;
    const velAlongN=rvx*nx+rvy*ny+rvz*nz;
    if (velAlongN > 0) return;
    const denom=totalInvMass+contactAngularDenominator(a,contactA,nx,ny,nz,tmp)+contactAngularDenominator(b,contactB,nx,ny,nz,tmp);
    if (denom < 1e-9) return;
    const e = -velAlongN > 0.65 ? Math.min(a.restitution,b.restitution) : 0;
    const jImp=-(1+e)*velAlongN/denom;
    if (-velAlongN > 0.90) {
      const pairJ=0.5*(1.0/totalInvMass)*velAlongN*velAlongN;
      this._emitImpactEvent((a.position.x+b.position.x)*0.5,(a.position.y+b.position.y)*0.5,(a.position.z+b.position.z)*0.5,pairJ,-velAlongN,a.materialSoundClass,false);
    }
    const ix=nx*jImp, iy=ny*jImp, iz=nz*jImp;
    applyContactImpulse(a,contactA,ix,iy,iz,-1,tmp);applyContactImpulse(b,contactB,ix,iy,iz,1,tmp);
    contactRelativeVelocity(a,b,contactA,contactB,relative);
    rvx=relative.x;rvy=relative.y;rvz=relative.z;
    const normalSpeed=rvx*nx+rvy*ny+rvz*nz;
    let tx=rvx-normalSpeed*nx, ty=rvy-normalSpeed*ny, tz=rvz-normalSpeed*nz;
    const tangentLength=Math.hypot(tx,ty,tz);
    if(tangentLength>1e-7) {
      tx/=tangentLength;ty/=tangentLength;tz/=tangentLength;
      const tangentDenom=totalInvMass+contactAngularDenominator(a,contactA,tx,ty,tz,tmp)+contactAngularDenominator(b,contactB,tx,ty,tz,tmp);
      if(tangentDenom>1e-9) {
        const mu=Math.sqrt(Math.max(0,a.dynamicFriction)*Math.max(0,b.dynamicFriction));
        const jt=Math.max(-mu*jImp,Math.min(mu*jImp,-tangentLength/tangentDenom));
        applyContactImpulse(a,contactA,tx*jt,ty*jt,tz*jt,-1,tmp);applyContactImpulse(b,contactB,tx*jt,ty*jt,tz*jt,1,tmp);
      }
    }

    a.updateAxesAndAABB();
    b.updateAxesAndAABB();
  }
}
