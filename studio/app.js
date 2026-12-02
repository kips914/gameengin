import {
  AstraForgeEngine,
  MATERIAL_PRESETS,
  serializeSceneToJson
} from '../engine/web/index.js';

const canvas = document.getElementById('glCanvas');
const engine = new AstraForgeEngine(canvas);

// Pointer & Multi-Touch Gestures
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
    if (prevPinchDist > 5 && dist > 5) {
      engine.onZoom(prevPinchDist / dist);
    }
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

// Tabs
document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.tab).classList.add('active');
  });
});

// Shape Selector
document.querySelectorAll('#shapeGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#shapeGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    engine.setHeroShape(Number(btn.dataset.shape));
  });
});

// Object Controls
const btnAutoRotate = document.getElementById('btnAutoRotate');
btnAutoRotate.addEventListener('click', () => {
  engine.autoRotate = !engine.autoRotate;
  btnAutoRotate.classList.toggle('active', engine.autoRotate);
  btnAutoRotate.textContent = engine.autoRotate ? 'Авто-вращение: ВКЛ' : 'Авто-вращение: ВЫКЛ';
});

const btnTouchMode = document.getElementById('btnTouchMode');
btnTouchMode.addEventListener('click', () => {
  engine.touchMode = engine.touchMode === 'object' ? 'camera' : 'object';
  btnTouchMode.textContent = engine.touchMode === 'object' ? 'Режим: Крутить объект' : 'Режим: Орбита камеры';
});

document.getElementById('btnResetTransform').addEventListener('click', () => {
  engine.hero.rotation.identity();
  engine.spinVelX = 0;
  engine.spinVelY = 0;
  engine.camera.yaw = 0.48;
  engine.camera.pitch = 0.34;
  engine.camera.distance = 3.85;
});

const rngScale = document.getElementById('rngScale');
const valScale = document.getElementById('valScale');
rngScale.addEventListener('input', () => {
  const s = Number(rngScale.value) / 100;
  valScale.textContent = s.toFixed(2) + 'x';
  engine.setHeroScale(s);
});

// Material Selector
const rngRough = document.getElementById('rngRough');
const rngMetal = document.getElementById('rngMetal');
const valRough = document.getElementById('valRough');
const valMetal = document.getElementById('valMetal');

document.querySelectorAll('#matGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#matGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const idx = Number(btn.dataset.mat);
    engine.setHeroMaterial(idx);
    const p = MATERIAL_PRESETS[idx];
    rngRough.value = Math.round(p.roughness * 100);
    rngMetal.value = Math.round(p.metallic * 100);
    valRough.textContent = p.roughness.toFixed(2);
    valMetal.textContent = p.metallic.toFixed(2);
  });
});

rngRough.addEventListener('input', () => {
  const r = Math.max(0.015, Number(rngRough.value) / 100);
  engine.hero.material.roughness = r;
  valRough.textContent = r.toFixed(2);
});

rngMetal.addEventListener('input', () => {
  const m = Number(rngMetal.value) / 100;
  engine.hero.material.metallic = m;
  valMetal.textContent = m.toFixed(2);
});

// Graphics & Custom Technologies
const chkLiteRay = document.getElementById('chkLiteRay');
const chkHyperOpt = document.getElementById('chkHyperOpt');
const chkNanoGI = document.getElementById('chkNanoGI');
const chkMicroShadow = document.getElementById('chkMicroShadow');
const chkWireframe = document.getElementById('chkWireframe');
const rngResScale = document.getElementById('rngResScale');
const valResScale = document.getElementById('valResScale');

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

const rngSun = document.getElementById('rngSun');
const valSun = document.getElementById('valSun');
rngSun.addEventListener('input', () => {
  engine.sunAzimuthDeg = Number(rngSun.value);
  valSun.textContent = rngSun.value + '°';
  engine.updateSun();
});

// Physics & Engine Tools
const btnGravity = document.getElementById('btnGravity');
btnGravity.addEventListener('click', () => {
  const next = !engine.physics.gravityEnabled;
  engine.setGravity(next);
  btnGravity.classList.toggle('active', next);
  btnGravity.textContent = next ? 'Гравитация: ВКЛ' : 'Гравитация: ВЫКЛ';
});

document.getElementById('btnSpawnBodies').addEventListener('click', () => {
  engine.spawnDynamicBodies(2);
  btnGravity.classList.add('active');
  btnGravity.textContent = 'Гравитация: ВКЛ';
});

document.getElementById('btnExplosion').addEventListener('click', () => {
  engine.physics.triggerExplosion();
});

const btnSpring = document.getElementById('btnSpring');
btnSpring.addEventListener('click', () => {
  engine.heroSpring.enabled = !engine.heroSpring.enabled;
  if (engine.heroSpring.enabled && !engine.physics.gravityEnabled) {
    engine.setGravity(true);
    btnGravity.classList.add('active');
    btnGravity.textContent = 'Гравитация: ВКЛ';
  }
  btnSpring.classList.toggle('active', engine.heroSpring.enabled);
  btnSpring.textContent = engine.heroSpring.enabled ? 'Пружинный подвес: ВКЛ' : 'Пружинный подвес: ВЫКЛ';
});

const btnWater = document.getElementById('btnWater');
btnWater.addEventListener('click', () => {
  engine.physics.buoyancyEnabled = !engine.physics.buoyancyEnabled;
  engine.physics.wakeAll();
  btnWater.classList.toggle('active', engine.physics.buoyancyEnabled);
  btnWater.textContent = engine.physics.buoyancyEnabled ? 'Плавучесть (Вода): ВКЛ' : 'Плавучесть (Вода): ВЫКЛ';
});

const btnVortex = document.getElementById('btnVortex');
btnVortex.addEventListener('click', () => {
  engine.physics.vortexEnabled = !engine.physics.vortexEnabled;
  engine.physics.wakeAll();
  btnVortex.classList.toggle('active', engine.physics.vortexEnabled);
  btnVortex.textContent = engine.physics.vortexEnabled ? 'Вихревое поле: ВКЛ' : 'Вихревое поле: ВЫКЛ';
});

const btnCloth = document.getElementById('btnCloth');
btnCloth.addEventListener('click', () => {
  engine.physics.cloth.enabled = !engine.physics.cloth.enabled;
  btnCloth.classList.toggle('active', engine.physics.cloth.enabled);
  btnCloth.textContent = engine.physics.cloth.enabled ? 'Ткань (Verlet): ВКЛ' : 'Ткань (Verlet): ВЫКЛ';
});

document.getElementById('btnClearBodies').addEventListener('click', () => {
  engine.clearDynamicBodies();
});

// Phone Frame Simulator & Scene JSON Exporter
const viewportWrap = document.getElementById('viewportWrap');
const btnPhoneFrame = document.getElementById('btnPhoneFrame');
btnPhoneFrame.addEventListener('click', () => {
  const active = viewportWrap.classList.toggle('phone-frame');
  btnPhoneFrame.classList.toggle('active', active);
});

document.getElementById('btnExportJson').addEventListener('click', () => {
  const json = serializeSceneToJson(engine);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'astraforge-scene.json';
  a.click();
  URL.revokeObjectURL(url);
});

// HUD Telemetry Loop
const fpsBadge = document.getElementById('fpsBadge');
const msBadge = document.getElementById('msBadge');
const gpuSaveBadge = document.getElementById('gpuSaveBadge');
const triBadge = document.getElementById('triBadge');
const physBadge = document.getElementById('physBadge');
const readout = document.getElementById('HierarchyReadout');

setInterval(() => {
  const p = engine.profiler;
  fpsBadge.textContent = `${Math.round(p.fps)} FPS`;
  msBadge.textContent = `${p.frameMs.toFixed(1)} мс`;
  const scalePct = Math.round(engine.hyperOpt.getEffectiveScale() * 100);
  gpuSaveBadge.textContent = engine.hyperOpt.enabled
    ? `HyperOpt: -${Math.round(engine.hyperOpt.savedPixelPct)}% GPU (${scalePct}%)`
    : `Рендер: ${scalePct}% (${p.renderW}x${p.renderH})`;
  triBadge.textContent = `${(p.triangles / 1000).toFixed(1)}K треуг. | ${p.drawCalls} DC`;
  physBadge.textContent = `CPU Физ: ${p.physicsMs.toFixed(2)} мс | LiteRay CPU: ${engine.liteRay.lastCpuMs.toFixed(2)} мс`;

  readout.textContent =
    `Объектов в сцене: ${engine.entities.length} (Активных физ. тел: ${engine.physics.activeCount}, Спящих: ${engine.physics.sleepingCount})\n` +
    `Текущий материал: ${engine.hero.material.name} (R=${engine.hero.material.roughness.toFixed(2)}, M=${engine.hero.material.metallic.toFixed(2)})\n` +
    `Внутренний буфер FBO: ${p.renderW}×${p.renderH} (CAS резкость: ${engine.hyperOpt.casSharpness.toFixed(2)})\n` +
    `Прокси-примитивов LiteRay™: ${engine.liteRay.proxyCount}/16`;
}, 250);

// Main 60-120Hz Render Loop
let prevTime = performance.now();
function animate(now) {
  const dt = Math.min(0.1, Math.max(0.001, (now - prevTime) / 1000));
  prevTime = now;
  engine.step(dt);
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
