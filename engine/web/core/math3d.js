/**
 * AstraForge 3D Mobile Engine — 3D Math Library (Vec3, Quat, Mat4, Ray)
 */

export class Vec3 {
  constructor(x = 0, y = 0, z = 0) {
    this.x = x;
    this.y = y;
    this.z = z;
  }

  set(x, y, z) {
    this.x = x;
    this.y = y;
    this.z = z;
    return this;
  }

  copyFrom(v) {
    this.x = v.x;
    this.y = v.y;
    this.z = v.z;
    return this;
  }

  clone() {
    return new Vec3(this.x, this.y, this.z);
  }

  addScaled(v, s) {
    this.x += v.x * s;
    this.y += v.y * s;
    this.z += v.z * s;
    return this;
  }

  scale(s) {
    this.x *= s;
    this.y *= s;
    this.z *= s;
    return this;
  }

  dot(v) {
    return this.x * v.x + this.y * v.y + this.z * v.z;
  }

  lengthSq() {
    return this.x * this.x + this.y * this.y + this.z * this.z;
  }

  lenSq() {
    return this.x * this.x + this.y * this.y + this.z * this.z;
  }

  length() {
    return Math.hypot(this.x, this.y, this.z);
  }

  normalize() {
    const len = this.length();
    if (len > 1e-6) {
      this.x /= len;
      this.y /= len;
      this.z /= len;
    }
    return this;
  }
}

export class Quat {
  constructor(x = 0, y = 0, z = 0, w = 1) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
  }

  identity() {
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.w = 1;
    return this;
  }

  copyFrom(q) {
    this.x = q.x;
    this.y = q.y;
    this.z = q.z;
    this.w = q.w;
    return this;
  }

  setAxisAngle(ax, ay, az, rad) {
    const len = Math.hypot(ax, ay, az);
    if (len < 1e-6) return this.identity();
    const half = rad * 0.5;
    const s = Math.sin(half) / len;
    this.x = ax * s;
    this.y = ay * s;
    this.z = az * s;
    this.w = Math.cos(half);
    return this.normalize();
  }

  mulLeft(q) {
    const nw = q.w * this.w - q.x * this.x - q.y * this.y - q.z * this.z;
    const nx = q.w * this.x + q.x * this.w + q.y * this.z - q.z * this.y;
    const ny = q.w * this.y - q.x * this.z + q.y * this.w + q.z * this.x;
    const nz = q.w * this.z + q.x * this.y - q.y * this.x + q.z * this.w;
    this.x = nx;
    this.y = ny;
    this.z = nz;
    this.w = nw;
    return this.normalize();
  }

  integrateAngularVelocity(omega, dt) {
    const ox = omega.x * dt * 0.5;
    const oy = omega.y * dt * 0.5;
    const oz = omega.z * dt * 0.5;
    const dx = ox * this.w + oy * this.z - oz * this.y;
    const dy = oy * this.w + oz * this.x - ox * this.z;
    const dz = oz * this.w + ox * this.y - oy * this.x;
    const dw = -ox * this.x - oy * this.y - oz * this.z;
    this.x += dx;
    this.y += dy;
    this.z += dz;
    this.w += dw;
    return this.normalize();
  }

  normalize() {
    const len = Math.hypot(this.x, this.y, this.z, this.w);
    if (len > 1e-6) {
      this.x /= len;
      this.y /= len;
      this.z /= len;
      this.w /= len;
    } else {
      this.identity();
    }
    return this;
  }
}

export class Mat4 {
  constructor() {
    this.m = new Float32Array(16);
    this.identity();
  }

  identity() {
    const m = this.m;
    m.fill(0);
    m[0] = 1;
    m[5] = 1;
    m[10] = 1;
    m[15] = 1;
    return this;
  }

  perspective(fovYDeg, aspect, near, far) {
    const f = 1.0 / Math.tan((fovYDeg * Math.PI) / 360.0);
    const nf = 1.0 / (near - far);
    const m = this.m;
    m.fill(0);
    m[0] = f / aspect;
    m[5] = f;
    m[10] = (far + near) * nf;
    m[11] = -1.0;
    m[14] = 2.0 * far * near * nf;
    return this;
  }

  lookAt(eye, center, up) {
    let zx = eye.x - center.x;
    let zy = eye.y - center.y;
    let zz = eye.z - center.z;
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;

    let xx = up.y * zz - up.z * zy;
    let xy = up.z * zx - up.x * zz;
    let xz = up.x * zy - up.y * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xy /= len; xz /= len;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    const m = this.m;
    m[0] = xx; m[1] = yx; m[2] = zx; m[3] = 0;
    m[4] = xy; m[5] = yy; m[6] = zy; m[7] = 0;
    m[8] = xz; m[9] = yz; m[10] = zz; m[11] = 0;
    m[12] = -(xx * eye.x + xy * eye.y + xz * eye.z);
    m[13] = -(yx * eye.x + yy * eye.y + yz * eye.z);
    m[14] = -(zx * eye.x + zy * eye.y + zz * eye.z);
    m[15] = 1;
    return this;
  }

  setTRS(pos, rot, scale) {
    const xx = rot.x * rot.x, yy = rot.y * rot.y, zz = rot.z * rot.z;
    const xy = rot.x * rot.y, xz = rot.x * rot.z, yz = rot.y * rot.z;
    const wx = rot.w * rot.x, wy = rot.w * rot.y, wz = rot.w * rot.z;
    const m = this.m;
    m[0] = (1 - 2 * (yy + zz)) * scale.x;
    m[1] = 2 * (xy + wz) * scale.x;
    m[2] = 2 * (xz - wy) * scale.x;
    m[3] = 0;

    m[4] = 2 * (xy - wz) * scale.y;
    m[5] = (1 - 2 * (xx + zz)) * scale.y;
    m[6] = 2 * (yz + wx) * scale.y;
    m[7] = 0;

    m[8] = 2 * (xz + wy) * scale.z;
    m[9] = 2 * (yz - wx) * scale.z;
    m[10] = (1 - 2 * (xx + yy)) * scale.z;
    m[11] = 0;

    m[12] = pos.x;
    m[13] = pos.y;
    m[14] = pos.z;
    m[15] = 1;
    return this;
  }

  static multiply(a, b, out) {
    const am = a.m, bm = b.m, rm = out.m;
    const a00 = am[0], a01 = am[1], a02 = am[2], a03 = am[3];
    const a10 = am[4], a11 = am[5], a12 = am[6], a13 = am[7];
    const a20 = am[8], a21 = am[9], a22 = am[10], a23 = am[11];
    const a30 = am[12], a31 = am[13], a32 = am[14], a33 = am[15];

    for (let c = 0; c < 4; c++) {
      const b0 = bm[c * 4], b1 = bm[c * 4 + 1], b2 = bm[c * 4 + 2], b3 = bm[c * 4 + 3];
      rm[c * 4]     = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
      rm[c * 4 + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
      rm[c * 4 + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
      rm[c * 4 + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
    }
    return out;
  }

  invert(out) {
    const a = this.m, inv = out.m;
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
    const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
    const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
    const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

    const b00 = a00 * a11 - a01 * a10;
    const b01 = a00 * a12 - a02 * a10;
    const b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11;
    const b04 = a01 * a13 - a03 * a11;
    const b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30;
    const b07 = a20 * a32 - a22 * a30;
    const b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31;
    const b10 = a21 * a33 - a23 * a31;
    const b11 = a22 * a33 - a23 * a32;

    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!det) return false;
    det = 1.0 / det;

    inv[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
    inv[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    inv[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
    inv[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    inv[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
    inv[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    inv[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
    inv[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    inv[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
    inv[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    inv[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
    inv[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    inv[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
    inv[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    inv[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
    inv[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return true;
  }
}

export class Ray {
  constructor() {
    this.origin = new Vec3();
    this.dir = new Vec3(0, 0, -1);
  }

  setFromScreen(px, py, width, height, invVP) {
    const nx = (2.0 * px) / Math.max(1, width) - 1.0;
    const ny = 1.0 - (2.0 * py) / Math.max(1, height);
    const nearP = unprojectPoint(invVP.m, nx, ny, -1.0);
    const farP = unprojectPoint(invVP.m, nx, ny, 1.0);
    this.origin.set(nearP[0], nearP[1], nearP[2]);
    this.dir.set(farP[0] - nearP[0], farP[1] - nearP[1], farP[2] - nearP[2]).normalize();
    return this;
  }

  intersectSphere(center, radius) {
    const ocx = this.origin.x - center.x;
    const ocy = this.origin.y - center.y;
    const ocz = this.origin.z - center.z;
    const b = ocx * this.dir.x + ocy * this.dir.y + ocz * this.dir.z;
    const c = ocx * ocx + ocy * ocy + ocz * ocz - radius * radius;
    const disc = b * b - c;
    if (disc < 0) return -1;
    const s = Math.sqrt(disc);
    const t0 = -b - s;
    if (t0 > 0.001) return t0;
    const t1 = -b + s;
    return t1 > 0.001 ? t1 : -1;
  }
}

function unprojectPoint(m, x, y, z) {
  const rx = m[0] * x + m[4] * y + m[8] * z + m[12];
  const ry = m[1] * x + m[5] * y + m[9] * z + m[13];
  const rz = m[2] * x + m[6] * y + m[10] * z + m[14];
  const rw = m[3] * x + m[7] * y + m[11] * z + m[15] || 1e-6;
  return [rx / rw, ry / rw, rz / rw];
}
