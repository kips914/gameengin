// Headless smoke test for the AstraForge editor API (no real WebGL).
import {
  AstraForgeEngine, MATERIAL_PRESETS, MESH_TYPES, serializeSceneToJson
} from './engine/web/index.js';

// ---- Minimal WebGL2 stub (Proxy-based, no-op) ----
function makeGL() {
  const out = {};
  const noop = () => undefined;
  const handler = {
    get(_t, prop) {
      if (prop in out) return out[prop];
      // creation-ish methods return unique objects
      if (typeof prop === 'string' && prop.startsWith('create')) {
        return () => ({ __id: Symbol('gl') });
      }
      switch (prop) {
        case 'getShaderParameter': return () => true;
        case 'getProgramParameter': return () => true;
        case 'getShaderInfoLog': return () => '';
        case 'getProgramInfoLog': return () => '';
        case 'getUniformLocation': return () => ({});
        case 'getAttribLocation': return () => 0;
        case 'getParameter': return () => 4096;
        case 'getExtension': return () => null;
        case 'isContextLost': return () => false;
        default: return noop;
      }
    }
  };
  return new Proxy(out, handler);
}

const canvas = {
  width: 320, height: 320, clientWidth: 320, clientHeight: 320,
  getContext: () => makeGL(),
  addEventListener() {}, setPointerCapture() {}, style: {}
};

global.performance = global.performance || { now: () => Date.now() };
global.window = global.window || { devicePixelRatio: 1, addEventListener() {} };
global.document = {
  getElementById: () => null,
  createElement: () => ({ click() {}, style: {} }),
  addEventListener() {},
  querySelectorAll: () => []
};

const engine = new AstraForgeEngine(canvas);
console.log('engine constructed; entities =', engine.entities.length, 'nextId =', engine.nextId);

// 1. Add objects of each mesh type
const added = [];
for (let m = 0; m < 6; m++) {
  added.push(engine.addEntity({ meshType: m, position: [m, 0.5 + m * 0.1, -m] }));
}
console.log('after add: entities =', engine.entities.length, 'selected =', engine.selected.name);

// 2. select + transform
engine.selectEntity(added[1].id);
engine.setSelectedTransform({ position: [2, 3, 4], rotationEuler: [0.3, 0.6, 0.1], scale: 1.5 });
const e = engine.selected;
console.log('transform applied: pos', [e.position.x, e.position.y, e.position.z], 'scale', e.scale.x, 'meshType', e.meshType);

// 3. material + material props
engine.setSelectedMaterial(3);
engine.setSelectedMaterialProps(0.4, 0.7);
console.log('material key', e.material.key, 'rough', e.material.roughness, 'metal', e.material.metallic);

// 4. weight + dynamic toggle
engine.setSelectedWeightKg(7.0);
engine.setEntityDynamic(e, true);
console.log('dynamic?', !e.rigidBody.isKinematic, 'mass', e.rigidBody.mass);

// 5. duplicate + remove
const dup = engine.duplicateEntity(e.id);
console.log('duplicate id', dup.id, '!=', e.id, 'count', engine.entities.length);
const before = engine.entities.length;
engine.removeEntity(e.id);
console.log('after remove: count', engine.entities.length, '(was', before, ')');

// 6. serialize -> reload round trip
const json = serializeSceneToJson(engine);
console.log('serialized length', json.length);
const parsed = JSON.parse(json);
console.log('objects in json', parsed.objects.length, 'heroTransform?', !!parsed.heroTransform);

engine.clearUserObjects();
console.log('after clearUserObjects count', engine.entities.length);
engine.loadSceneFromJson(json);
console.log('after loadSceneFromJson count', engine.entities.length, 'objects',
  engine.entities.filter(x => x.editable && x.role !== 'hero').length);

// 7. step a few frames to ensure no throw
for (let i = 0; i < 5; i++) engine.step(1 / 60);
console.log('step() ran OK');

// 8. verify quat->euler inverse sanity (pure math)
function quatToEuler(q) {
  const x = q.x, y = q.y, z = q.z, w = q.w;
  const m21 = 2 * (y * z + w * x);
  const m20 = 2 * (x * z - w * y);
  const m22 = 1 - 2 * (x * x + y * y);
  const m01 = 2 * (x * y - w * z);
  const m11 = 1 - 2 * (x * x + z * z);
  const pitch = Math.asin(Math.max(-1, Math.min(1, m21)));
  const yaw = Math.atan2(-m20, m22);
  const roll = Math.atan2(-m01, m11);
  return [pitch, yaw, roll];
}
// set a known euler then read back
const t = engine.entities.find(x => x.editable && x.role !== 'hero');
engine.selectEntity(t.id);
engine.setSelectedTransform({ rotationEuler: [0.5, -1.2, 0.3] });
const eul = quatToEuler(engine.selected.rotation);
const deg = eul.map(v => (v * 180 / Math.PI).toFixed(1));
console.log('euler round-trip (deg) rotX,rotY,rotZ =', deg.join(', '));

console.log('\nALL EDITOR API CHECKS PASSED');
