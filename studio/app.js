import {
  AstraForgeEngine,
  MATERIAL_PRESETS,
  MAP_NAMES,
  NEUTRAL_WATER_MASS_KG,
  serializeSceneToJson
} from '../engine/web/index.js';

const canvas = document.getElementById('glCanvas');
let engine;
try {
  engine = new AstraForgeEngine(canvas);
} catch (err) {
  if (window.__showErr) window.__showErr((err && err.stack) || String(err));
  throw err;
}

const SHAPE_GLYPH = ['■', '●', '▮', '◍', '⬭', '▲', '▬'];
const SHAPE_NAME = ['Куб', 'Шар', 'Цилиндр', 'Тор', 'Капсула', 'Конус', 'Пол'];

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ===== Pointer & Multi-Touch Gestures =====
let dragging = false;
let prevX = 0;
let prevY = 0;
const activePointers = new Map();
let prevPinchDist = 0;

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (activePointers.size === 1) {
    dragging = true;
    prevX = e.clientX;
    prevY = e.clientY;
  } else if (activePointers.size === 2) {
    const pts = [...activePointers.values()];
    prevPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!activePointers.has(e.pointerId)) return;
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (activePointers.size === 2) {
    const pts = [...activePointers.values()];
    const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    if (prevPinchDist > 5 && dist > 5) engine.onZoom(prevPinchDist / dist);
    prevPinchDist = dist;
  } else if (dragging && activePointers.size === 1) {
    const dx = e.clientX - prevX;
    const dy = e.clientY - prevY;
    prevX = e.clientX;
    prevY = e.clientY;
    engine.onPointerDrag(dx, dy);
  }
});

function endPointer(e) {
  activePointers.delete(e.pointerId);
  if (activePointers.size === 0) dragging = false;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  engine.onZoom(e.deltaY > 0 ? 1.08 : 0.92);
}, { passive: false });

canvas.addEventListener('dblclick', () => {
  if (!engine.hero.rigidBody.isKinematic) {
    engine.physics.triggerExplosion();
  } else {
    engine.spinVelY += 7.0;
    engine.spinVelX -= 2.5;
  }
});

// ===== Helpers =====
function getSel() { return engine.selected; }

// Quaternion -> Euler [pitch(X), yaw(Y), roll(Z)] matching engine._setQuatFromEuler order.
function quatToEuler(q) {
  const x = q.x, y = q.y, z = q.z, w = q.w;
  const m21 = 2 * (y * z + w * x);
  const m20 = 2 * (x * z - w * y);
  const m22 = 1 - 2 * (x * x + y * y);
  const m01 = 2 * (x * y - w * z);
  const m11 = 1 - 2 * (x * x + z * z);
  const pitch = Math.asin(clamp(m21, -1, 1));
  const yaw = Math.atan2(-m20, m22);
  const roll = Math.atan2(-m01, m11);
  return [pitch, yaw, roll];
}

function download(filename, text) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ===== Hierarchy (Unity-like scene tree) =====
const hierarchyList = $('hierarchyList');
const objCount = $('objCount');

function refreshHierarchy() {
  const list = engine.entities.filter((e) => !e.isDynamicSpawn && (e.editable || e.isFloor));
  objCount.textContent = String(list.length);
  hierarchyList.innerHTML = '';
  for (const e of list) {
    const li = document.createElement('li');
    li.className = 'h-item' + (e === engine.selected ? ' selected' : '') + (e.locked ? ' locked' : '');
    li.dataset.id = String(e.id);
    let tag = '';
    if (e.role === 'hero') tag = 'Герой';
    else if (e.isFloor) tag = 'Пол';
    else if (e.rigidBody && !e.rigidBody.isKinematic) tag = 'Динам.';
    else tag = 'Статика';
    li.innerHTML =
      `<span class="h-icon">${SHAPE_GLYPH[e.meshType] || '■'}</span>` +
      `<span class="h-name">${escapeHtml(e.name)}</span>` +
      `<span class="h-tag">${tag}</span>`;
    li.addEventListener('click', () => selectById(e.id));
    li.addEventListener('contextmenu', (ev) => { ev.preventDefault(); openCtxMenu(ev, e.id); });
    hierarchyList.appendChild(li);
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function selectById(id) {
  engine.selectEntity(id);
  refreshHierarchy();
  syncInspector();
}

// ===== Inspector sync =====
const selName = $('selName');
const inPosX = $('inPosX'), inPosY = $('inPosY'), inPosZ = $('inPosZ');
const inRotX = $('inRotX'), inRotY = $('inRotY'), inRotZ = $('inRotZ');
const inScale = $('inScale');
const rngScale = $('rngScale'), valScale = $('valScale');
const rngRough = $('rngRough'), rngMetal = $('rngMetal');
const valRough = $('valRough'), valMetal = $('valMetal');
const rngWeight = $('rngWeight'), valWeight = $('valWeight'), lblWeightState = $('lblWeightState');
const btnDynamic = $('btnDynamic');

function syncInspector() {
  const sel = getSel();
  if (!sel) return;
  selName.textContent = sel.name;

  document.querySelectorAll('#shapeGrid .chip').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.shape) === sel.meshType);
  });

  const key = sel.material ? sel.material.key : null;
  document.querySelectorAll('#matGrid .chip').forEach((b) => {
    const p = MATERIAL_PRESETS[Number(b.dataset.mat)];
    b.classList.toggle('active', p.key === key);
  });

  const rough = sel.material ? sel.material.roughness : 0;
  const metal = sel.material ? sel.material.metallic : 0;
  rngRough.value = Math.round(rough * 100);
  valRough.textContent = rough.toFixed(2);
  rngMetal.value = Math.round(metal * 100);
  valMetal.textContent = metal.toFixed(2);

  const [rx, ry, rz] = quatToEuler(sel.rotation);
  inPosX.value = sel.position.x.toFixed(2);
  inPosY.value = sel.position.y.toFixed(2);
  inPosZ.value = sel.position.z.toFixed(2);
  inRotX.value = Math.round(rx * 180 / Math.PI);
  inRotY.value = Math.round(ry * 180 / Math.PI);
  inRotZ.value = Math.round(rz * 180 / Math.PI);
  const sc = (sel.scale.x + sel.scale.y + sel.scale.z) / 3;
  inScale.value = sc.toFixed(2);
  rngScale.value = Math.round(clamp(sc, 0.5, 1.65) * 100);
  valScale.textContent = sc.toFixed(2) + 'x';

  const wk = sel.rigidBody ? sel.rigidBody.mass : 0;
  rngWeight.value = Math.round(wk * 10);
  valWeight.textContent = wk.toFixed(1) + ' кг';
  const sinks = wk > NEUTRAL_WATER_MASS_KG;
  lblWeightState.textContent = sinks ? '⚓ ТОНЕТ в воде (> 5.0 кг)!' : '🛟 ПЛАВАЕТ на воде (≤ 5.0 кг)';
  lblWeightState.style.color = sinks ? '#f87171' : '#34d399';

  const dyn = sel.rigidBody ? !sel.rigidBody.isKinematic : false;
  btnDynamic.classList.toggle('active', dyn);
  btnDynamic.textContent = dyn ? '⚙ Физика объекта: ДИНАМИКА' : '⚙ Физика объекта: СТАТИКА';
}

// ===== Tabs =====
document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    $(btn.dataset.tab).classList.add('active');
  });
});

// ===== Shape (selected object) =====
document.querySelectorAll('#shapeGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#shapeGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    engine.setSelectedShape(Number(btn.dataset.shape));
  });
});

// ===== Return to center (selected) =====
function moveSelectedToCenter() {
  const sel = getSel();
  if (sel && sel.role === 'hero') engine.resetHeroToCenter();
  else if (sel) { engine.setSelectedTransform({ position: [0, 0.3, 0] }); syncInspector(); }
}
$('btnQuickCenter').addEventListener('click', moveSelectedToCenter);
$('btnReturnCenterObj').addEventListener('click', moveSelectedToCenter);
$('btnReturnCenterPhy').addEventListener('click', moveSelectedToCenter);

// Auto-rotate + touch mode
const btnAutoRotate = $('btnAutoRotate');
btnAutoRotate.addEventListener('click', () => {
  engine.autoRotate = !engine.autoRotate;
  btnAutoRotate.classList.toggle('active', engine.autoRotate);
  btnAutoRotate.textContent = engine.autoRotate ? 'Авто-вращение: ВКЛ' : 'Авто-вращение: ВЫКЛ';
});

const btnTouchMode = $('btnTouchMode');
const btnQuickGrab = $('btnQuickGrab');
function setTouchMode(mode) {
  engine.touchMode = mode;
  const isObj = mode === 'object';
  btnTouchMode.textContent = isObj ? 'Палец: Объект' : 'Палец: Камера';
  btnTouchMode.classList.toggle('active', isObj);
  btnQuickGrab.textContent = isObj ? '🖐 Режим: Объект' : '🖐 Режим: Камера';
  btnQuickGrab.classList.toggle('active', isObj);
}
btnTouchMode.addEventListener('click', () => setTouchMode(engine.touchMode === 'object' ? 'camera' : 'object'));
btnQuickGrab.addEventListener('click', () => setTouchMode(engine.touchMode === 'object' ? 'camera' : 'object'));

$('btnResetTransform').addEventListener('click', () => {
  const sel = getSel();
  if (sel && sel.role === 'hero') { engine.resetHeroToCenter(); }
  else if (sel) { engine.setSelectedTransform({ rotationEuler: [0, 0, 0] }); }
  engine.camera.yaw = 0.48;
  engine.camera.pitch = 0.34;
  engine.camera.distance = engine.worldMap.currentMap === 0 ? 4.15 : 5.5;
  syncInspector();
});

// Scale slider
rngScale.addEventListener('input', () => {
  const s = Number(rngScale.value) / 100;
  valScale.textContent = s.toFixed(2) + 'x';
  engine.setSelectedScale(s);
  inScale.value = s.toFixed(2);
});

// ===== Material (selected object) =====
document.querySelectorAll('#matGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#matGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const idx = Number(btn.dataset.mat);
    engine.setSelectedMaterial(idx);
    const p = MATERIAL_PRESETS[idx];
    rngRough.value = Math.round(p.roughness * 100);
    rngMetal.value = Math.round(p.metallic * 100);
    valRough.textContent = p.roughness.toFixed(2);
    valMetal.textContent = p.metallic.toFixed(2);
  });
});

rngRough.addEventListener('input', () => {
  const r = Math.max(0.015, Number(rngRough.value) / 100);
  engine.setSelectedMaterialProps(r, null);
  valRough.textContent = r.toFixed(2);
});

rngMetal.addEventListener('input', () => {
  const m = Number(rngMetal.value) / 100;
  engine.setSelectedMaterialProps(null, m);
  valMetal.textContent = m.toFixed(2);
});

// ===== Transform inputs =====
function applyTransformFromInputs() {
  const x = parseFloat(inPosX.value) || 0;
  const y = parseFloat(inPosY.value) || 0;
  const z = parseFloat(inPosZ.value) || 0;
  const rx = (parseFloat(inRotX.value) || 0) * Math.PI / 180;
  const ry = (parseFloat(inRotY.value) || 0) * Math.PI / 180;
  const rz = (parseFloat(inRotZ.value) || 0) * Math.PI / 180;
  const s = parseFloat(inScale.value) || 1;
  engine.setSelectedTransform({ position: [x, y, z], rotationEuler: [rx, ry, rz], scale: s });
  rngScale.value = Math.round(clamp(s, 0.5, 1.65) * 100);
  valScale.textContent = s.toFixed(2) + 'x';
}
[inPosX, inPosY, inPosZ, inRotX, inRotY, inRotZ, inScale].forEach((el) => {
  el.addEventListener('input', applyTransformFromInputs);
});

// ===== Add / Duplicate / Delete / Rename =====
let addShape = 0;
document.querySelectorAll('#addShapeGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#addShapeGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    addShape = Number(btn.dataset.add);
  });
});

$('btnAddObj').addEventListener('click', () => {
  const e = engine.addEntity({
    meshType: addShape,
    position: [(Math.random() - 0.5) * 2.0, 0.5, (Math.random() - 0.5) * 2.0],
    scale: 1.0
  });
  refreshHierarchy();
  syncInspector();
});

$('btnDup').addEventListener('click', () => {
  const sel = getSel();
  if (!sel) return;
  engine.duplicateEntity(sel.id);
  refreshHierarchy();
  syncInspector();
});

$('btnDel').addEventListener('click', () => {
  const sel = getSel();
  if (!sel || sel.locked) return;
  engine.removeEntity(sel.id);
  refreshHierarchy();
  syncInspector();
});

$('btnRename').addEventListener('click', () => {
  const sel = getSel();
  if (!sel) return;
  const name = prompt('Новое имя объекта:', sel.name);
  if (name != null && name.trim() !== '') {
    sel.name = name.trim();
    refreshHierarchy();
    syncInspector();
  }
});

// ===== Context menu =====
const ctxMenu = document.createElement('div');
ctxMenu.className = 'ctx-menu';
ctxMenu.innerHTML =
  '<button data-act="dup">📑 Дублировать</button>' +
  '<button data-act="rename">✏ Переименовать</button>' +
  '<button data-act="del" class="danger">🗑 Удалить</button>';
document.body.appendChild(ctxMenu);
let ctxId = null;

function openCtxMenu(ev, id) {
  const ent = engine.entities.find((e) => e.id === id);
  if (!ent || ent.locked) return;
  ctxId = id;
  ctxMenu.style.left = ev.clientX + 'px';
  ctxMenu.style.top = ev.clientY + 'px';
  ctxMenu.classList.add('open');
}
function closeCtxMenu() { ctxMenu.classList.remove('open'); }
document.addEventListener('click', (e) => { if (!ctxMenu.contains(e.target)) closeCtxMenu(); });

ctxMenu.addEventListener('click', (e) => {
  const act = e.target.dataset.act;
  if (!act || ctxId == null) return;
  if (act === 'dup') engine.duplicateEntity(ctxId);
  else if (act === 'del') engine.removeEntity(ctxId);
  else if (act === 'rename') {
    const ent = engine.entities.find((x) => x.id === ctxId);
    const name = prompt('Новое имя объекта:', ent ? ent.name : '');
    if (name != null && name.trim() !== '') ent.name = name.trim();
  }
  closeCtxMenu();
  refreshHierarchy();
  syncInspector();
});

// Keyboard: Delete to remove selected
document.addEventListener('keydown', (e) => {
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
  if (e.key === 'Delete' || e.key === 'Backspace') {
    const sel = getSel();
    if (sel && !sel.locked) { engine.removeEntity(sel.id); refreshHierarchy(); syncInspector(); }
  }
});

// ===== Map =====
function syncMapUI() {
  const cur = engine.worldMap.currentMap;
  document.querySelectorAll('#mapGrid .chip').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.map) === cur);
  });
}
document.querySelectorAll('#mapGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#mapGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    engine.loadMap(Number(btn.dataset.map));
  });
});

// ===== Graphics & Custom Technologies =====
const chkLiteRay = $('chkLiteRay');
const chkHyperOpt = $('chkHyperOpt');
const chkNanoGI = $('chkNanoGI');
const chkMicroShadow = $('chkMicroShadow');
const chkWireframe = $('chkWireframe');
const rngResScale = $('rngResScale');
const valResScale = $('valResScale');

document.querySelectorAll('#presetGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#presetGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    engine.applyGraphicsPreset(btn.dataset.preset);
    chkLiteRay.checked = engine.liteRay.enabled;
    chkHyperOpt.checked = engine.hyperOpt.enabled;
    chkNanoGI.checked = engine.nanoGI.enabled;
    chkMicroShadow.checked = engine.microShadow.enabled;
    const pct = Math.round(engine.hyperOpt.manualMaxScale * 100);
    rngResScale.value = pct;
    valResScale.textContent = pct + '%';
  });
});

chkLiteRay.addEventListener('change', () => { engine.liteRay.enabled = chkLiteRay.checked; });
chkHyperOpt.addEventListener('change', () => { engine.hyperOpt.setEnabled(chkHyperOpt.checked); });
chkNanoGI.addEventListener('change', () => { engine.nanoGI.enabled = chkNanoGI.checked; });
chkMicroShadow.addEventListener('change', () => { engine.microShadow.enabled = chkMicroShadow.checked; });
chkWireframe.addEventListener('change', () => { engine.renderer.wireframeOverlay = chkWireframe.checked; });

rngResScale.addEventListener('input', () => {
  const pct = Number(rngResScale.value);
  valResScale.textContent = pct + '%';
  engine.hyperOpt.setManualMaxScale(pct / 100);
});

const rngSun = $('rngSun');
const valSun = $('valSun');
rngSun.addEventListener('input', () => {
  engine.sunAzimuthDeg = Number(rngSun.value);
  valSun.textContent = rngSun.value + '°';
  engine.updateSun();
});

// ===== Physics, Weight, Water =====
const btnGravity = $('btnGravity');
const btnWater = $('btnWater');
const btnQuickWater = $('btnQuickWater');

function syncGravityButtons() {
  const g = engine.physics.gravityEnabled;
  btnGravity.classList.toggle('active', g);
  btnGravity.textContent = g ? 'Гравитация: ВКЛ' : 'Гравитация: ВЫКЛ';
}
function syncWaterButtons() {
  const w = engine.physics.buoyancyEnabled;
  btnWater.classList.toggle('active', w);
  btnQuickWater.classList.toggle('active', w);
  btnWater.textContent = w ? '🌊 Вода 3D: ВКЛ' : '🌊 Вода 3D: ВЫКЛ';
  btnQuickWater.textContent = w ? '🌊 Вода 3D: ВКЛ' : '🌊 Вода 3D: ВЫКЛ';
}

btnGravity.addEventListener('click', () => {
  engine.setGravity(!engine.physics.gravityEnabled);
  syncGravityButtons();
});

function toggle3DWater() {
  const next = !engine.physics.buoyancyEnabled;
  if (next && !engine.physics.gravityEnabled) { engine.setGravity(true); syncGravityButtons(); }
  engine.physics.buoyancyEnabled = next;
  engine.physics.wakeAll();
  syncWaterButtons();
}
btnWater.addEventListener('click', toggle3DWater);
btnQuickWater.addEventListener('click', toggle3DWater);

// Dynamic/static toggle for selected object
btnDynamic.addEventListener('click', () => {
  const sel = getSel();
  if (!sel || !sel.rigidBody) return;
  const makeDynamic = sel.rigidBody.isKinematic;
  engine.setEntityDynamic(sel, makeDynamic);
  syncInspector();
});

// Weight (selected object)
function applyWeightKg(kg, syncSlider) {
  const sel = getSel();
  if (sel && sel.role === 'hero') engine.setHeroWeightKg(kg);
  else engine.setSelectedWeightKg(kg);
  valWeight.textContent = kg.toFixed(1) + ' кг';
  const sinks = kg > NEUTRAL_WATER_MASS_KG;
  lblWeightState.textContent = sinks ? '⚓ ТОНЕТ на дно в воде (> 5.0 кг)!' : '🛟 ПЛАВАЕТ на волнах (≤ 5.0 кг)';
  lblWeightState.style.color = sinks ? '#f87171' : '#34d399';
  if (syncSlider) rngWeight.value = Math.round(kg * 10);
}

document.querySelectorAll('#weightPresetGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#weightPresetGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    applyWeightKg(Number(btn.dataset.kg), true);
  });
});

rngWeight.addEventListener('input', () => {
  document.querySelectorAll('#weightPresetGrid .chip').forEach((b) => b.classList.remove('active'));
  applyWeightKg(Number(rngWeight.value) / 10, false);
});

// Mass physics stress-test
$('btnSpawn5').addEventListener('click', () => { engine.spawnDynamicBodies(5); syncGravityButtons(); });
$('btnSpawn15').addEventListener('click', () => { engine.spawnDynamicBodies(15); syncGravityButtons(); });
$('btnExplosion').addEventListener('click', () => { engine.physics.triggerExplosion(); });

const btnSpring = $('btnSpring');
btnSpring.addEventListener('click', () => {
  engine.heroSpring.enabled = !engine.heroSpring.enabled;
  if (engine.heroSpring.enabled && !engine.physics.gravityEnabled) { engine.setGravity(true); syncGravityButtons(); }
  btnSpring.classList.toggle('active', engine.heroSpring.enabled);
  btnSpring.textContent = engine.heroSpring.enabled ? 'Пружина: ВКЛ' : 'Пружина: ВЫКЛ';
});

const btnVortex = $('btnVortex');
btnVortex.addEventListener('click', () => {
  engine.physics.vortexEnabled = !engine.physics.vortexEnabled;
  engine.physics.wakeAll();
  btnVortex.classList.toggle('active', engine.physics.vortexEnabled);
  btnVortex.textContent = engine.physics.vortexEnabled ? 'Вихрь: ВКЛ' : 'Вихрь: ВЫКЛ';
});

const btnCloth = $('btnCloth');
btnCloth.addEventListener('click', () => {
  engine.physics.cloth.enabled = !engine.physics.cloth.enabled;
  btnCloth.classList.toggle('active', engine.physics.cloth.enabled);
  btnCloth.textContent = engine.physics.cloth.enabled ? 'Мягкая ткань (Verlet): ВКЛ' : 'Мягкая ткань (Verlet): ВЫКЛ';
});

$('btnClearBodies').addEventListener('click', () => { engine.clearDynamicBodies(); });

// ===== Level I/O (New / Open / Save / Export) =====
$('btnNewLevel').addEventListener('click', () => {
  if (!confirm('Очистить все объекты уровня и начать заново?')) return;
  engine.clearUserObjects();
  engine.resetHeroToCenter();
  engine.selectEntity(engine.hero.id);
  refreshHierarchy();
  syncInspector();
});

$('btnSave').addEventListener('click', () => {
  const json = serializeSceneToJson(engine);
  download('astraforge-level.json', json);
});
$('btnExportJson').addEventListener('click', () => {
  const json = serializeSceneToJson(engine);
  download('astraforge-scene-v2.json', json);
});

const fileOpen = $('fileOpen');
$('btnOpen').addEventListener('click', () => fileOpen.click());
fileOpen.addEventListener('change', () => {
  const file = fileOpen.files && fileOpen.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      engine.loadSceneFromJson(String(reader.result));
      refreshHierarchy();
      syncInspector();
      syncMapUI();
      syncGravityButtons();
      syncWaterButtons();
    } catch (err) {
      alert('Не удалось загрузить уровень: ' + err.message);
    }
    fileOpen.value = '';
  };
  reader.readAsText(file);
});

// ===== HUD Telemetry Loop =====
const fpsBadge = $('fpsBadge');
const msBadge = $('msBadge');
const mapBadge = $('mapBadge');
const weightBadge = $('weightBadge');
const gpuSaveBadge = $('gpuSaveBadge');
const physBadge = $('physBadge');
const readout = $('HierarchyReadout');

setInterval(() => {
  const p = engine.profiler;
  fpsBadge.textContent = `${Math.round(p.fps)} FPS`;
  msBadge.textContent = `${p.frameMs.toFixed(1)} мс`;
  mapBadge.textContent = `Карта: ${MAP_NAMES[engine.worldMap.currentMap]}`;
  const sinks = engine.currentWeightKg > NEUTRAL_WATER_MASS_KG;
  weightBadge.textContent = `Вес: ${engine.currentWeightKg.toFixed(1)} кг (${sinks ? 'Тонет' : 'Плавает'})`;

  const scalePct = Math.round(engine.hyperOpt.getEffectiveScale() * 100);
  gpuSaveBadge.textContent = engine.hyperOpt.enabled
    ? `HyperOpt: -${Math.round(engine.hyperOpt.savedPixelPct)}% GPU (${scalePct}%)`
    : `Рендер: ${scalePct}% (${p.renderW}x${p.renderH})`;
  physBadge.textContent = `Физ CPU: ${p.physicsMs.toFixed(2)} мс | ${(p.triangles / 1000).toFixed(1)}K тр.`;

  const objs = engine.entities.filter((e) => e.editable && e.role !== 'hero').length;
  const sel = getSel();
  readout.textContent =
    `Объектов в сцене: ${objs + 1} (Герой + ${objs} пользовательских)\n` +
    `Выбран: ${sel ? sel.name : '—'} [${sel ? SHAPE_NAME[sel.meshType] || '?Куб' : '—'}]\n` +
    `Статич. коллайдеров локации: ${engine.physics.staticColliders.length}\n` +
    `Динамич. тел: ${engine.getDynamicSpawnCount()} (Активных: ${engine.physics.activeCount}, Спящих: ${engine.physics.sleepingCount})\n` +
    `Внутренний FBO: ${p.renderW}×${p.renderH} | Draw Calls: ${p.drawCalls} | Прокси LiteRay™: ${engine.liteRay.proxyCount}/12`;
}, 250);

// ===== Init =====
setTouchMode('object');
syncGravityButtons();
syncWaterButtons();
syncMapUI();
refreshHierarchy();
syncInspector();

// Main 60-120Hz Render Loop
let prevTime = performance.now();
let loopStopped = false;
function animate(now) {
  const dt = Math.min(0.1, Math.max(0.001, (now - prevTime) / 1000));
  prevTime = now;
  try {
    engine.step(dt);
  } catch (err) {
    if (!loopStopped) {
      loopStopped = true;
      if (window.__showErr) window.__showErr((err && err.stack) || String(err) + '\n\n(цикл рендера остановлен — исправьте ошибку)');
    }
    return;
  }
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
