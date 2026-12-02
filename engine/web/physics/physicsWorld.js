/**
 * AstraForge 3D Mobile Engine — 3D Physics World
 * Rigid Body Dynamics, Sequential Impulse Collisions, Coulomb Friction,
 * Hooke Spring Joints, Verlet Soft-Body Cloth, Archimedes Fluid Buoyancy, and Sleep Islands.
 */
import { Vec3, Quat } from '../core/math3d.js';

export class RigidBody {
  constructor(id, shapeType = 0, mass = 1.0, scale = 1.0) {
    this.id = id;
    this.shapeType = shapeType;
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

    this.restitution = 0.64;
    this.dynamicFriction = 0.34;
    this.linearDamping = 0.04;
    this.angularDamping = 0.08;
    this.dragCoefficient = 0.47;
    this.buoyancyFactor = 1.0;

    this.configureMass(mass, scale);
  }

  configureMass(mass, scale) {
    this.mass = Math.max(0, mass);
    this.boundingRadius = (this.shapeType === 0 ? 0.68 : 0.58) * scale;
    if (this.isStatic || this.isKinematic || this.mass <= 1e-5) {
      this.invMass = 0;
      this.invInertia = new Vec3(0, 0, 0);
      return;
    }
    this.invMass = 1.0 / this.mass;
    const r = this.boundingRadius;
    const I = 0.42 * this.mass * r * r;
    const invI = I > 1e-5 ? 1.0 / I : 1.0;
    this.invInertia = new Vec3(invI, invI, invI);
  }

  setKinematic(kin) {
    this.isKinematic = kin;
    if (kin) {
      this.invMass = 0;
      this.linearVelocity.set(0, 0, 0);
      this.angularVelocity.set(0, 0, 0);
    } else {
      this.configureMass(Math.max(0.6, this.mass), this.boundingRadius / 0.58);
    }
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
  constructor(bodyA, anchorPos = new Vec3(0, 1.65, 0), restLength = 1.35, stiffness = 42.0, damping = 4.5) {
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

export class PhysicsWorld {
  constructor() {
    this.bodies = [];
    this.joints = [];
    this.cloth = new SoftBodyCloth();

    this.gravity = new Vec3(0, -9.81, 0);
    this.gravityEnabled = false;
    this.buoyancyEnabled = false;
    this.vortexEnabled = false;
    this.waterLevelY = -0.55;
    this.floorY = -1.15;
    this.arenaBounds = 3.2;
    this.subSteps = 3;
    this.sleepOptimizationEnabled = true;

    this.lastStepMs = 0;
    this.activeCount = 0;
    this.sleepingCount = 0;
  }

  wakeAll() {
    for (const b of this.bodies) b.wakeUp();
  }

  triggerExplosion(epicenter = new Vec3(0, -0.9, 0), force = 9.5, radius = 5.5) {
    for (const b of this.bodies) {
      if (b.invMass <= 0) continue;
      let dx = b.position.x - epicenter.x;
      let dy = b.position.y - epicenter.y + 0.45;
      let dz = b.position.z - epicenter.z;
      let dist = Math.hypot(dx, dy, dz);
      if (dist < 0.05) { dx = 0.2; dy = 1.0; dz = -0.15; dist = 1.03; }
      if (dist < radius) {
        const atten = (1.0 - (dist / radius) * 0.7) * force / dist;
        b.applyImpulse(new Vec3(dx * atten, dy * atten, dz * atten));
        b.angularVelocity.addScaled(new Vec3(3.4, -4.8, 2.9), 1.0);
      }
    }
  }

  step(dt, timeSec) {
    const t0 = performance.now();
    const clamped = Math.min(dt, 0.033);
    const steps = Math.max(1, this.subSteps);
    const h = clamped / steps;

    for (let s = 0; s < steps; s++) {
      for (const j of this.joints) j.solve(h);

      for (const b of this.bodies) {
        if (b.invMass <= 0 || (this.sleepOptimizationEnabled && b.isSleeping)) continue;

        if (this.gravityEnabled) {
          b.linearVelocity.addScaled(this.gravity, h);
        }

        if (this.vortexEnabled) {
          const rx = -b.position.x;
          const rz = -b.position.z;
          const dist = Math.hypot(rx, rz);
          if (dist > 0.08 && dist < 4.5) {
            const fall = (1.0 - dist / 4.5) * 9.5;
            const tx = -rz / dist, tz = rx / dist;
            b.linearVelocity.x += (tx * fall + (rx / dist) * fall * 0.35) * b.invMass * h;
            b.linearVelocity.z += (tz * fall + (rz / dist) * fall * 0.35) * b.invMass * h;
          }
        }

        if (this.buoyancyEnabled) {
          const bottom = b.position.y - b.boundingRadius;
          if (bottom < this.waterLevelY) {
            const sub = Math.min(1.0, (this.waterLevelY - bottom) / (2.0 * b.boundingRadius));
            b.linearVelocity.y += 9.81 * 2.6 * sub * b.buoyancyFactor * h;
            const wd = Math.max(0, 1.0 - 2.8 * sub * h);
            b.linearVelocity.scale(wd);
            b.angularVelocity.scale(wd);
          }
        }

        // Quadratic aerodynamic drag
        const v2 = b.linearVelocity.lengthSq();
        if (v2 > 0.01) {
          const v = Math.sqrt(v2);
          const drag = 0.04 * b.dragCoefficient * v2 * b.invMass;
          b.linearVelocity.addScaled(b.linearVelocity, (-drag / v) * h);
        }

        b.linearVelocity.addScaled(b.forceAccum, b.invMass * h);
        b.linearVelocity.scale(Math.max(0, 1.0 - b.linearDamping * h));
        b.angularVelocity.scale(Math.max(0, 1.0 - b.angularDamping * h));

        b.position.addScaled(b.linearVelocity, h);
        b.rotation.integrateAngularVelocity(b.angularVelocity, h);

        this._solveBounds(b);
      }

      for (let i = 0; i < this.bodies.length; i++) {
        for (let j = i + 1; j < this.bodies.length; j++) {
          this._solvePair(this.bodies[i], this.bodies[j]);
        }
      }
    }

    this.activeCount = 0;
    this.sleepingCount = 0;
    for (const b of this.bodies) {
      b.forceAccum.set(0, 0, 0);
      if (b.invMass <= 0) continue;
      if (this.sleepOptimizationEnabled && this.gravityEnabled && !this.buoyancyEnabled && !this.vortexEnabled) {
        const ke = b.linearVelocity.lengthSq() + b.angularVelocity.lengthSq();
        if (ke < 0.0025 && Math.abs(b.position.y - b.boundingRadius - this.floorY) < 0.05) {
          b.sleepTimer += clamped;
          if (b.sleepTimer > 0.75) {
            b.isSleeping = true;
            b.linearVelocity.set(0, 0, 0);
            b.angularVelocity.set(0, 0, 0);
          }
        } else {
          b.sleepTimer = 0;
          b.isSleeping = false;
        }
      } else {
        b.isSleeping = false;
      }
      if (b.isSleeping) this.sleepingCount++;
      else this.activeCount++;
    }

    this.cloth.step(clamped, timeSec);
    this.lastStepMs = performance.now() - t0;
  }

  _solveBounds(b) {
    const minY = this.floorY + b.boundingRadius;
    if (b.position.y < minY) {
      b.position.y = minY;
      if (b.linearVelocity.y < 0) {
        const bounce = Math.abs(b.linearVelocity.y) > 0.35 ? b.restitution : 0;
        b.linearVelocity.y = -b.linearVelocity.y * bounce;
        const keep = Math.max(0, 1.0 - b.dynamicFriction * 0.14);
        b.linearVelocity.x *= keep;
        b.linearVelocity.z *= keep;
        b.angularVelocity.x = b.linearVelocity.z / Math.max(0.15, b.boundingRadius);
        b.angularVelocity.z = -b.linearVelocity.x / Math.max(0.15, b.boundingRadius);
      }
    }
    const maxC = this.arenaBounds - b.boundingRadius;
    if (b.position.x < -maxC) { b.position.x = -maxC; b.linearVelocity.x = Math.abs(b.linearVelocity.x) * b.restitution; }
    if (b.position.x > maxC)  { b.position.x = maxC;  b.linearVelocity.x = -Math.abs(b.linearVelocity.x) * b.restitution; }
    if (b.position.z < -maxC) { b.position.z = -maxC; b.linearVelocity.z = Math.abs(b.linearVelocity.z) * b.restitution; }
    if (b.position.z > maxC)  { b.position.z = maxC;  b.linearVelocity.z = -Math.abs(b.linearVelocity.z) * b.restitution; }
  }

  _solvePair(a, b) {
    if (a.invMass <= 0 && b.invMass <= 0) return;
    if (this.sleepOptimizationEnabled && a.isSleeping && b.isSleeping) return;
    let nx = b.position.x - a.position.x;
    let ny = b.position.y - a.position.y;
    let nz = b.position.z - a.position.z;
    const minD = a.boundingRadius + b.boundingRadius;
    const d2 = nx * nx + ny * ny + nz * nz;
    if (d2 >= minD * minD) return;

    a.wakeUp();
    b.wakeUp();
    const d = Math.sqrt(d2) || 1e-4;
    nx /= d; ny /= d; nz /= d;

    const invSum = a.invMass + b.invMass;
    const corr = (Math.max(0, minD - d - 0.004) / invSum) * 0.78;
    a.position.x -= nx * corr * a.invMass;
    a.position.y -= ny * corr * a.invMass;
    a.position.z -= nz * corr * a.invMass;
    b.position.x += nx * corr * b.invMass;
    b.position.y += ny * corr * b.invMass;
    b.position.z += nz * corr * b.invMass;

    const rvx = b.linearVelocity.x - a.linearVelocity.x;
    const rvy = b.linearVelocity.y - a.linearVelocity.y;
    const rvz = b.linearVelocity.z - a.linearVelocity.z;
    const vn = rvx * nx + rvy * ny + rvz * nz;
    if (vn > 0) return;

    const e = Math.min(a.restitution, b.restitution);
    const j = (-(1 + e) * vn) / invSum;
    a.linearVelocity.x -= nx * j * a.invMass;
    a.linearVelocity.y -= ny * j * a.invMass;
    a.linearVelocity.z -= nz * j * a.invMass;
    b.linearVelocity.x += nx * j * b.invMass;
    b.linearVelocity.y += ny * j * b.invMass;
    b.linearVelocity.z += nz * j * b.invMass;
  }
}
