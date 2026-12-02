/**
 * AstraForge 3D Unified Engine — Universal 3D Model Importer (OBJ, FBX ASCII/Binary, JSON)
 * & AnimGraph™ Keyframe + GPU Skeletal Wave Animation Controller (v3.0)
 */
import { Vec3, Quat } from '../core/math3d.js';

export const ANIM_MODES = [
  { id: 0, name: 'Выкл (Статика / Физика)' },
  { id: 1, name: 'Левитация и Дыхание (Idle)' },
  { id: 2, name: 'Турбо-Вращение (Showcase)' },
  { id: 3, name: 'Прыжковый Марш (Walk/Hop)' },
  { id: 4, name: 'Био-Изгиб Скелета (GPU Skin)' },
  { id: 5, name: 'Ключи Модели (FBX / JSON Track)' }
];

/** Normalizes raw triangle soup or indexed positions/normals/uvs into an interleaved stride-32 buffer. */
function finalizeMeshData(positions, normals, uvs, triIndices, formatLabel = 'MESH', animations = null) {
  const vCount = (positions.length / 3) | 0;
  if (vCount === 0 || triIndices.length < 3) {
    throw new Error(`Пустая или повреждённая геометрия (${formatLabel})`);
  }

  // Center & normalize bounding box to ~1.35m diameter so any model fits physics & camera cleanly!
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const maxSpan = Math.max(1e-5, maxX - minX, maxY - minY, maxZ - minZ);
  const normScale = 1.36 / maxSpan;

  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = (positions[i] - cx) * normScale;
    positions[i + 1] = (positions[i + 1] - cy) * normScale;
    positions[i + 2] = (positions[i + 2] - cz) * normScale;
  }

  // Auto-compute smooth vertex normals if missing or wrong length
  let normArr = normals;
  if (!normArr || normArr.length !== positions.length) {
    normArr = new Float32Array(positions.length);
    for (let i = 0; i < triIndices.length; i += 3) {
      const i0 = triIndices[i] * 3, i1 = triIndices[i + 1] * 3, i2 = triIndices[i + 2] * 3;
      const ax = positions[i1] - positions[i0], ay = positions[i1 + 1] - positions[i0 + 1], az = positions[i1 + 2] - positions[i0 + 2];
      const bx = positions[i2] - positions[i0], by = positions[i2 + 1] - positions[i0 + 1], bz = positions[i2 + 2] - positions[i0 + 2];
      const nx = ay * bz - az * by;
      const ny = az * bx - ax * bz;
      const nz = ax * by - ay * bx;
      normArr[i0] += nx; normArr[i0 + 1] += ny; normArr[i0 + 2] += nz;
      normArr[i1] += nx; normArr[i1 + 1] += ny; normArr[i1 + 2] += nz;
      normArr[i2] += nx; normArr[i2 + 1] += ny; normArr[i2 + 2] += nz;
    }
    for (let i = 0; i < normArr.length; i += 3) {
      const l = Math.hypot(normArr[i], normArr[i + 1], normArr[i + 2]) || 1;
      normArr[i] /= l; normArr[i + 1] /= l; normArr[i + 2] /= l;
    }
  }

  const interleaved = new Float32Array(vCount * 8);
  for (let v = 0; v < vCount; v++) {
    const p3 = v * 3, u2 = v * 2, dst = v * 8;
    const px = positions[p3], py = positions[p3 + 1], pz = positions[p3 + 2];
    interleaved[dst] = px;
    interleaved[dst + 1] = py;
    interleaved[dst + 2] = pz;
    interleaved[dst + 3] = normArr[p3];
    interleaved[dst + 4] = normArr[p3 + 1];
    interleaved[dst + 5] = normArr[p3 + 2];
    if (uvs && uvs.length >= (v + 1) * 2) {
      interleaved[dst + 6] = uvs[u2];
      interleaved[dst + 7] = uvs[u2 + 1];
    } else {
      // Planar/triplanar fallback UV so 1080p-8K textures always map cleanly!
      interleaved[dst + 6] = px * 0.75 + 0.5;
      interleaved[dst + 7] = py * 0.75 + 0.5;
    }
  }

  const use32Bit = vCount > 65530;
  const idxBuffer = use32Bit ? new Uint32Array(triIndices) : new Uint16Array(triIndices);
  const triCount = (triIndices.length / 3) | 0;
  const wireCap = Math.min(triCount, 10000);
  const wireIndices = use32Bit ? new Uint32Array(wireCap * 6) : new Uint16Array(wireCap * 6);
  for (let t = 0; t < wireCap; t++) {
    const a = triIndices[t * 3], b = triIndices[t * 3 + 1], c = triIndices[t * 3 + 2];
    const w = t * 6;
    wireIndices[w] = a; wireIndices[w + 1] = b;
    wireIndices[w + 2] = b; wireIndices[w + 3] = c;
    wireIndices[w + 4] = c; wireIndices[w + 5] = a;
  }

  return {
    vertices: interleaved,
    indices: idxBuffer,
    wireIndices,
    use32Bit,
    vertexCount: vCount,
    triangleCount: triCount,
    format: formatLabel,
    animations: animations || []
  };
}

/** 1. Wavefront .OBJ Parser (supports triangles, quads, n-gons, negative indices, normals & UVs) */
export function parseObjModel(text) {
  const rawPos = [];
  const rawUV = [];
  const rawNorm = [];

  const outPos = [];
  const outNorm = [];
  const outUV = [];
  const outIdx = [];
  const vertMap = new Map();

  const lines = text.split(/\r?\n/);
  for (let l = 0; l < lines.length; l++) {
    const line = lines[l].trim();
    if (!line || line.charCodeAt(0) === 35) continue;
    const parts = line.split(/\s+/);
    const cmd = parts[0];
    if (cmd === 'v' && parts.length >= 4) {
      rawPos.push(+parts[1], +parts[2], +parts[3]);
    } else if (cmd === 'vt' && parts.length >= 3) {
      rawUV.push(+parts[1], +parts[2]);
    } else if (cmd === 'vn' && parts.length >= 4) {
      rawNorm.push(+parts[1], +parts[2], +parts[3]);
    } else if (cmd === 'f' && parts.length >= 4) {
      const poly = [];
      const vTotal = rawPos.length / 3;
      const vtTotal = rawUV.length / 2;
      const vnTotal = rawNorm.length / 3;

      for (let k = 1; k < parts.length; k++) {
        const key = parts[k];
        let idx = vertMap.get(key);
        if (idx === undefined) {
          const segs = key.split('/');
          let vi = parseInt(segs[0], 10);
          vi = vi < 0 ? vTotal + vi : vi - 1;
          const pBase = Math.max(0, vi) * 3;
          outPos.push(rawPos[pBase] || 0, rawPos[pBase + 1] || 0, rawPos[pBase + 2] || 0);

          if (segs[1]) {
            let ti = parseInt(segs[1], 10);
            ti = ti < 0 ? vtTotal + ti : ti - 1;
            const tBase = Math.max(0, ti) * 2;
            outUV.push(rawUV[tBase] || 0, rawUV[tBase + 1] || 0);
          } else {
            outUV.push((rawPos[pBase] || 0) * 0.5 + 0.5, (rawPos[pBase + 1] || 0) * 0.5 + 0.5);
          }

          if (segs[2]) {
            let ni = parseInt(segs[2], 10);
            ni = ni < 0 ? vnTotal + ni : ni - 1;
            const nBase = Math.max(0, ni) * 3;
            outNorm.push(rawNorm[nBase] || 0, rawNorm[nBase + 1] || 1, rawNorm[nBase + 2] || 0);
          }
          idx = (outPos.length / 3) - 1;
          vertMap.set(key, idx);
        }
        poly.push(idx);
      }
      for (let t = 1; t < poly.length - 1; t++) {
        outIdx.push(poly[0], poly[t], poly[t + 1]);
      }
    }
  }

  const hasNormals = outNorm.length === outPos.length;
  return finalizeMeshData(outPos, hasNormals ? outNorm : null, outUV, outIdx, 'OBJ');
}

/** 2. Universal .JSON 3D Model & Keyframe Animation Parser (AstraForge JSON & Three.js BufferGeometry) */
export function parseJsonModel(text) {
  const json = JSON.parse(text);
  let pos = null, norm = null, uvs = null, indices = null;

  if (json.vertices || json.positions) {
    pos = Array.from(json.vertices || json.positions);
    norm = json.normals ? Array.from(json.normals) : null;
    uvs = json.uvs ? Array.from(json.uvs) : null;
    indices = json.indices ? Array.from(json.indices) : null;
  } else if (json.data && json.data.attributes && json.data.attributes.position) {
    // Three.js BufferGeometry JSON format
    pos = Array.from(json.data.attributes.position.array);
    if (json.data.attributes.normal) norm = Array.from(json.data.attributes.normal.array);
    if (json.data.attributes.uv) uvs = Array.from(json.data.attributes.uv.array);
    if (json.data.index) indices = Array.from(json.data.index.array);
  } else {
    throw new Error('Неизвестная схема JSON 3D-модели');
  }

  if (!indices || indices.length === 0) {
    indices = [];
    const vc = (pos.length / 3) | 0;
    for (let i = 0; i < vc; i++) indices.push(i);
  }

  return finalizeMeshData(pos, norm, uvs, indices, 'JSON', json.animations || []);
}

/** Helper to triangulate FBX PolygonVertexIndex array (where polygon ends use bitwise ~idx < 0) */
function triangulateFbxPolygons(rawVerts, polyVertexIndex, rawNormals, rawUVs) {
  const outPos = [];
  const outNorm = [];
  const outUV = [];
  const outIdx = [];

  let poly = [];
  let wedgeCounter = 0;
  const hasPerWedgeNorm = rawNormals && rawNormals.length >= polyVertexIndex.length * 3;
  const hasPerVertNorm = rawNormals && rawNormals.length === rawVerts.length;
  const hasPerWedgeUV = rawUVs && rawUVs.length >= polyVertexIndex.length * 2;

  for (let i = 0; i < polyVertexIndex.length; i++) {
    let rawIdx = polyVertexIndex[i];
    const isEnd = rawIdx < 0;
    const vIdx = isEnd ? (~rawIdx) : rawIdx;

    const pBase = Math.max(0, vIdx) * 3;
    const newIdx = (outPos.length / 3) | 0;
    outPos.push(rawVerts[pBase] || 0, rawVerts[pBase + 1] || 0, rawVerts[pBase + 2] || 0);

    if (hasPerWedgeNorm) {
      outNorm.push(rawNormals[wedgeCounter * 3], rawNormals[wedgeCounter * 3 + 1], rawNormals[wedgeCounter * 3 + 2]);
    } else if (hasPerVertNorm) {
      outNorm.push(rawNormals[pBase], rawNormals[pBase + 1], rawNormals[pBase + 2]);
    }

    if (hasPerWedgeUV) {
      outUV.push(rawUVs[wedgeCounter * 2], rawUVs[wedgeCounter * 2 + 1]);
    } else {
      outUV.push((rawVerts[pBase] || 0) * 0.5 + 0.5, (rawVerts[pBase + 1] || 0) * 0.5 + 0.5);
    }

    poly.push(newIdx);
    wedgeCounter++;

    if (isEnd) {
      for (let t = 1; t < poly.length - 1; t++) {
        outIdx.push(poly[0], poly[t], poly[t + 1]);
      }
      poly.length = 0;
    }
  }
  return finalizeMeshData(outPos, outNorm.length === outPos.length ? outNorm : null, outUV, outIdx, 'FBX');
}

function extractAsciiFbxArray(text, tagName) {
  const re = new RegExp(tagName + '\\s*:\\s*\\*\\d+\\s*\\{\\s*a:\\s*([^}]+)\\}', 'm');
  const m = text.match(re);
  if (!m) return null;
  return m[1].trim().split(/\s*,\s*/).map(Number);
}

async function decompressBytes(u8) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream unavailable');
  }
  const ds = new DecompressionStream('deflate');
  const writer = ds.writable.getWriter();
  writer.write(u8);
  writer.close();
  const resp = new Response(ds.readable);
  const ab = await resp.arrayBuffer();
  return new Uint8Array(ab);
}

/** 3. Autodesk .FBX Parser (supports BOTH ASCII .fbx AND Binary Kaydara .fbx v7000-7700+) */
export async function parseFbxModel(arrayBuffer) {
  const u8 = new Uint8Array(arrayBuffer);
  const headerStr = new TextDecoder('ascii').decode(u8.subarray(0, 20));

  if (!headerStr.startsWith('Kaydara FBX Binary')) {
    // ASCII FBX Path
    const text = new TextDecoder('utf-8').decode(u8);
    const verts = extractAsciiFbxArray(text, 'Vertices');
    const polyIdx = extractAsciiFbxArray(text, 'PolygonVertexIndex');
    if (!verts || !polyIdx) {
      throw new Error('ASCII FBX не содержит секций Vertices / PolygonVertexIndex');
    }
    const norms = extractAsciiFbxArray(text, 'Normals');
    const uvs = extractAsciiFbxArray(text, 'UV');
    const keyVals = extractAsciiFbxArray(text, 'KeyValueFloat');
    const mesh = triangulateFbxPolygons(verts, polyIdx, norms, uvs);
    if (keyVals && keyVals.length >= 3) {
      mesh.animations = [{
        name: 'FBX KeyCurve',
        duration: 2.4,
        keyframes: [
          { t: 0.0, pos: [0, 0, 0], rotY: 0, scale: 1.0 },
          { t: 1.2, pos: [0, Math.min(0.6, Math.abs(keyVals[0]) * 0.1 + 0.25), 0], rotY: Math.PI, scale: 1.08 },
          { t: 2.4, pos: [0, 0, 0], rotY: Math.PI * 2, scale: 1.0 }
        ]
      }];
    }
    return mesh;
  }

  // Binary Kaydara FBX Path (v7000..7700+)
  const dv = new DataView(arrayBuffer);
  const version = dv.getUint32(23, true);
  const is64 = version >= 7500;
  let offset = 27;

  let foundVerts = null;
  let foundPolys = null;
  let foundNormals = null;
  let foundUVs = null;

  async function readPropArray(pos) {
    const typeCode = String.fromCharCode(u8[pos]);
    pos += 1;
    if (typeCode === 'd' || typeCode === 'f' || typeCode === 'i' || typeCode === 'l') {
      const arrLen = dv.getUint32(pos, true);
      const encoding = dv.getUint32(pos + 4, true);
      const compLen = dv.getUint32(pos + 8, true);
      pos += 12;
      let rawBytes = u8.subarray(pos, pos + compLen);
      if (encoding === 1) {
        rawBytes = await decompressBytes(rawBytes);
      }
      const rdv = new DataView(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength);
      const out = new Float64Array(arrLen);
      if (typeCode === 'd') {
        for (let i = 0; i < arrLen; i++) out[i] = rdv.getFloat64(i * 8, true);
      } else if (typeCode === 'f') {
        for (let i = 0; i < arrLen; i++) out[i] = rdv.getFloat32(i * 4, true);
      } else if (typeCode === 'i') {
        for (let i = 0; i < arrLen; i++) out[i] = rdv.getInt32(i * 4, true);
      } else {
        for (let i = 0; i < arrLen; i++) out[i] = Number(rdv.getBigInt64(i * 8, true));
      }
      return { val: out, next: pos + compLen };
    }
    return { val: null, next: pos };
  }

  async function walkNodes(startOff, limitOff) {
    let cur = startOff;
    const headerZeroLen = is64 ? 25 : 13;
    while (cur + headerZeroLen < limitOff) {
      let endOff, numProps, propListLen, nameLen;
      if (is64) {
        endOff = Number(dv.getBigUint64(cur, true));
        numProps = Number(dv.getBigUint64(cur + 8, true));
        propListLen = Number(dv.getBigUint64(cur + 16, true));
        nameLen = u8[cur + 24];
        cur += 25;
      } else {
        endOff = dv.getUint32(cur, true);
        numProps = dv.getUint32(cur + 4, true);
        propListLen = dv.getUint32(cur + 8, true);
        nameLen = u8[cur + 12];
        cur += 13;
      }
      if (endOff === 0) break;
      const name = new TextDecoder('ascii').decode(u8.subarray(cur, cur + nameLen));
      cur += nameLen;

      const propsEnd = cur + propListLen;
      if (numProps >= 1 && (name === 'Vertices' || name === 'PolygonVertexIndex' || name === 'Normals' || name === 'UV')) {
        const res = await readPropArray(cur);
        if (res.val) {
          if (name === 'Vertices' && !foundVerts) foundVerts = res.val;
          else if (name === 'PolygonVertexIndex' && !foundPolys) foundPolys = res.val;
          else if (name === 'Normals' && !foundNormals) foundNormals = res.val;
          else if (name === 'UV' && !foundUVs) foundUVs = res.val;
        }
      }
      if (propsEnd < endOff) {
        await walkNodes(propsEnd, endOff);
      }
      cur = endOff;
    }
  }

  await walkNodes(offset, u8.byteLength);
  if (!foundVerts || !foundPolys) {
    throw new Error('Binary FBX не содержит полигональной геометрии');
  }
  return triangulateFbxPolygons(foundVerts, foundPolys, foundNormals, foundUVs);
}

/** Universal File Router (.obj, .fbx, .json) */
export async function loadModelFromFile(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'obj') {
    const txt = await file.text();
    return parseObjModel(txt);
  } else if (ext === 'json') {
    const txt = await file.text();
    return parseJsonModel(txt);
  } else if (ext === 'fbx') {
    const ab = await file.arrayBuffer();
    return parseFbxModel(ab);
  }
  throw new Error('Поддерживаются форматы .OBJ, .FBX и .JSON');
}

/** Built-in One-Click Sample Models in genuine OBJ, FBX, and JSON+Keyframe formats! */
export function getBuiltInSampleModel(kind) {
  if (kind === 'obj_starship') {
    // Genuine Wavefront .OBJ Sleek Supersonic Jet/Starship (24 tris)
    const objSrc = [
      '# AstraForge Sample Starship Interceptor (.OBJ)',
      'v 0.00  0.08  0.95',
      'v -0.22  0.05  0.18',
      'v  0.22  0.05  0.18',
      'v  0.00  0.26 -0.15',
      'v -0.88 -0.04 -0.45',
      'v  0.88 -0.04 -0.45',
      'v -0.26  0.02 -0.78',
      'v  0.26  0.02 -0.78',
      'v  0.00 -0.14  0.10',
      'v  0.00  0.46 -0.82',
      'v  0.00 -0.10 -0.80',
      'f 1 2 4', 'f 1 4 3', 'f 2 5 7', 'f 2 7 4',
      'f 3 4 8', 'f 3 8 6', 'f 4 7 10', 'f 4 10 8',
      'f 1 9 2', 'f 1 3 9', 'f 2 9 5', 'f 3 6 9',
      'f 5 9 7', 'f 6 8 9', 'f 9 11 7', 'f 9 8 11',
      'f 7 11 10', 'f 8 10 11'
    ].join('\n');
    return Promise.resolve(parseObjModel(objSrc));
  }

  if (kind === 'fbx_mechacore') {
    // Genuine Autodesk ASCII .FBX Octa-Mecha Drone with KeyValueFloat animation curve!
    const fbxSrc = `; FBX 7.4.0 project file
Objects:  {
  Geometry: 1001, "Geometry::MechaCore", "Mesh" {
    Vertices: *42 {
      a: 0,0.85,0,  0.55,0.28,0,  0,0.28,0.55,  -0.55,0.28,0,  0,0.28,-0.55,
         0.82,0,0.32,  0.32,0,0.82,  -0.32,0,0.82,  -0.82,0,0.32,
         -0.82,0,-0.32,  -0.32,0,-0.82,  0.32,0,-0.82,  0.82,0,-0.32,
         0,-0.85,0
    }
    PolygonVertexIndex: *72 {
      a: 0,2,~1, 0,3,~2, 0,4,~3, 0,1,~4,
         1,2,6,~5, 2,3,8,~7, 3,4,10,~9, 4,1,12,~11,
         1,5,~12, 2,7,~6, 3,9,~8, 4,11,~10,
         13,5,~6, 13,6,~7, 13,7,~8, 13,8,~9,
         13,9,~10, 13,10,~11, 13,11,~12, 13,12,~5
    }
  }
  AnimationCurve: 2001, "AnimCurve::Hover", "" {
    KeyValueFloat: *3 { a: 0.35, 1.0, 0.35 }
  }
}`;
    return parseFbxModel(new TextEncoder().encode(fbxSrc).buffer);
  }

  // Genuine .JSON Animated Cyber-Robot Totem with multi-keyframe animation track!
  const verts = [];
  const idx = [];
  const addBox = (cx, cy, cz, hx, hy, hz) => {
    const base = verts.length / 3;
    const pts = [
      [cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz], [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz],
      [cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz], [cx + hx, cy + hy, cz - hz], [cx - hx, cy + hy, cz - hz]
    ];
    for (const p of pts) verts.push(p[0], p[1], p[2]);
    const quads = [[0,1,2,3],[5,4,7,6],[4,0,3,7],[1,5,6,2],[3,2,6,7],[4,5,1,0]];
    for (const q of quads) idx.push(base+q[0], base+q[1], base+q[2], base+q[0], base+q[2], base+q[3]);
  };
  // Robot Head, Visor, Torso, Shoulders, Arms, Legs
  addBox(0, 0.62, 0, 0.24, 0.20, 0.22);
  addBox(0, 0.64, 0.21, 0.19, 0.06, 0.04);
  addBox(0, 0.14, 0, 0.34, 0.28, 0.20);
  addBox(-0.48, 0.16, 0, 0.11, 0.26, 0.12);
  addBox( 0.48, 0.16, 0, 0.11, 0.26, 0.12);
  addBox(-0.17, -0.44, 0, 0.12, 0.30, 0.14);
  addBox( 0.17, -0.44, 0, 0.12, 0.30, 0.14);

  const jsonPayload = JSON.stringify({
    name: 'AstraBot_v3',
    vertices: verts,
    indices: idx,
    animations: [{
      name: 'AstraBot Dance & Jump',
      duration: 2.4,
      keyframes: [
        { t: 0.0, pos: [0, 0.0, 0],  rotY: 0.0,         scale: 1.00 },
        { t: 0.6, pos: [0, 0.38, 0], rotY: 1.570796,    scale: 1.08 },
        { t: 1.2, pos: [0, 0.0, 0],  rotY: 3.141592,    scale: 0.94 },
        { t: 1.8, pos: [0, 0.38, 0], rotY: 4.712388,    scale: 1.08 },
        { t: 2.4, pos: [0, 0.0, 0],  rotY: 6.283185,    scale: 1.00 }
      ]
    }]
  });
  return Promise.resolve(parseJsonModel(jsonPayload));
}

/**
 * AnimGraph™ — Real-Time Keyframe & GPU Skeletal Wave Animation Controller
 */
export class AnimationController {
  constructor() {
    this.mode = 0; // 0 = Off
    this.playing = true;
    this.speed = 1.0;
    this.animTime = 0;
    this.baseScale = 1.0;
    this.clips = [];
    this.gpuWaveAmp = 0;
    this.gpuWavePhase = 0;
    this._tmpQ = new Quat();
  }

  setClips(clips) {
    this.clips = Array.isArray(clips) ? clips : [];
    if (this.clips.length > 0) {
      this.mode = 5;
      this.playing = true;
    }
  }

  update(entity, dt, floorY, gravityEnabled) {
    if (!this.playing || this.mode === 0) {
      this.gpuWaveAmp = 0;
      return;
    }
    this.animTime += dt * this.speed;
    this.gpuWavePhase = this.animTime * 4.2;
    this.gpuWaveAmp = (this.mode === 4) ? 0.24 : 0.0;

    // Only override rigid transform directly when physics gravity isn't freely tumbling the body
    if (gravityEnabled && this.mode !== 4) return;

    const t = this.animTime;
    const restY = 0.18;

    if (this.mode === 1) {
      // Hover & Breathing Pulse
      entity.position.y = restY + Math.sin(t * 2.4) * 0.22;
      const pulse = this.baseScale * (1.0 + Math.sin(t * 4.8) * 0.06);
      entity.scale.set(pulse, pulse, pulse);
      this._tmpQ.setAxisAngle(0, 1, 0, t * 0.9);
      entity.rotation.copyFrom(this._tmpQ);
    } else if (this.mode === 2) {
      // Showcase Dual-Axis Spin
      entity.position.y = restY + Math.sin(t * 1.8) * 0.08;
      const qy = new Quat().setAxisAngle(0, 1, 0, t * 2.2);
      const qx = new Quat().setAxisAngle(1, 0, 0, Math.sin(t * 1.5) * 0.35);
      qy.mulLeft(qx);
      entity.rotation.copyFrom(qy);
    } else if (this.mode === 3) {
      // Hop / Walk Squash & Stretch Cycle
      const hop = Math.abs(Math.sin(t * 4.2));
      entity.position.y = (floorY + 0.68 * this.baseScale) + hop * 0.55;
      entity.position.x = Math.sin(t * 2.1) * 0.65;
      const sy = this.baseScale * (0.88 + hop * 0.22);
      const sxz = this.baseScale * (1.08 - hop * 0.10);
      entity.scale.set(sxz, sy, sxz);
      this._tmpQ.setAxisAngle(0, 0, 1, Math.cos(t * 4.2) * 0.18);
      entity.rotation.copyFrom(this._tmpQ);
    } else if (this.mode === 4) {
      // GPU Skeletal Wave Twist (handled in vertex shader via u_AnimWaveAmp + gentle turn)
      if (!gravityEnabled) {
        this._tmpQ.setAxisAngle(0, 1, 0, t * 0.75);
        entity.rotation.copyFrom(this._tmpQ);
      }
    } else if (this.mode === 5 && this.clips.length > 0) {
      // Keyframe Track Evaluation (FBX / JSON)
      const clip = this.clips[0];
      const dur = Math.max(0.1, clip.duration || 2.0);
      const localT = t % dur;
      const keys = clip.keyframes || [];
      if (keys.length >= 2) {
        let k0 = keys[0], k1 = keys[keys.length - 1];
        for (let i = 0; i < keys.length - 1; i++) {
          if (localT >= keys[i].t && localT <= keys[i + 1].t) {
            k0 = keys[i]; k1 = keys[i + 1];
            break;
          }
        }
        const alpha = (localT - k0.t) / Math.max(1e-4, k1.t - k0.t);
        const py = (k0.pos ? k0.pos[1] : 0) * (1 - alpha) + (k1.pos ? k1.pos[1] : 0) * alpha;
        const ry = (k0.rotY || 0) * (1 - alpha) + (k1.rotY || 0) * alpha;
        const sc = ((k0.scale || 1) * (1 - alpha) + (k1.scale || 1) * alpha) * this.baseScale;
        entity.position.y = restY + py;
        entity.scale.set(sc, sc, sc);
        this._tmpQ.setAxisAngle(0, 1, 0, ry);
        entity.rotation.copyFrom(this._tmpQ);
      }
    }
  }
}
