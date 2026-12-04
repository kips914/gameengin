import { FrameScheduler } from '../engine/web/renderer/frameScheduler.js';
import {
  AstraForgeEngine,
  MATERIAL_PRESETS,
  MAP_NAMES,
  ASTRASR_MODES,
  NEUTRAL_WATER_MASS_KG,
  EXPLOSION_PRESETS,
  AMBIENT_VFX_PRESETS,
  TEXTURE_LIBRARY,
  serializeSceneToJson
} from '../engine/web/index.js';

const canvas = document.getElementById('glCanvas');
const engine = new AstraForgeEngine(canvas);

document.getElementById('btnProfilerJson').addEventListener('click', () => {
  const url=URL.createObjectURL(new Blob([JSON.stringify(engine.profiler.snapshot(),null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='astraforge-profiler.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
let selectedExplosionIndex = 0;

// Sync initial Platform Mode UI (Phone vs PC)
function applyPlatformLayout(mode) {
  engine.setPlatformMode(mode);
  document.body.classList.toggle('mobile-mode', mode === 'mobile');
  document.querySelectorAll('#platformSwitch .ver-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.plat === mode);
  });
  document.getElementById('viewportHint').textContent = mode === 'mobile'
    ? 'Телефон: 1 палец — крутить • 2 пальца — зум • 2× тап / 💥 — Реалистичный Взрыв! • 🪞/💎 — Зеркало/Стекло'
    : 'ПК: ЛКМ — крутить • ПКМ — камера • WASD/QE — полёт • X / Пробел — Реалистичный Взрыв! • 1..9 — Материалы';
  refreshSdkCode();
}

// Engine Version Switcher (2.1.0 <-> 3.0.0)
function applyEngineVersionUI(ver) {
  engine.setEngineVersion(ver);
  const isV21 = ver === '2.1.0';
  document.body.classList.toggle('v21-mode', isV21);
  document.querySelectorAll('#versionSwitch .ver-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.ver === ver);
  });
  document.getElementById('appTitle').textContent = isV21
    ? `AstraForge 3D Unified App — Движок v2.1.0`
    : `AstraForge 3D Unified App — Движок v3.0.0 (HDR + Astra DLSS 2.0)`;
  document.getElementById('appSubtitle').textContent = isV21
    ? 'Классическое ядро v2.1.0: LiteRay™ • HyperOpt™ • Зеркало и Прозрачное Стекло • Мегаполис 72×72м'
    : 'AstraSR™ 2.0 • Зеркало и Прозрачное Стекло • Реалистичные Взрывы • Библиотека AstraVFX™ & AstraTex™ 8K';
  refreshSdkCode();
}

document.querySelectorAll('#versionSwitch .ver-btn').forEach((btn) => {
  btn.addEventListener('click', () => applyEngineVersionUI(btn.dataset.ver));
});

document.querySelectorAll('#platformSwitch .ver-btn').forEach((btn) => {
  btn.addEventListener('click', () => applyPlatformLayout(btn.dataset.plat));
});

// Unified Realistic Explosion Trigger (AstraVFX™ + FluxPhys™ + EchoWave™ + Camera Shake)
function fireSelectedExplosion() {
  engine.audio.ensureContext();
  if (!engine.physics.gravityEnabled && engine.getDynamicSpawnCount() === 0) {
    // Spawn 6 lightweight debris bodies on first blast if none are out yet so shockwave physics is immediately visible!
    engine.spawnDynamicBodies(6);
  } else if (!engine.physics.gravityEnabled) {
    engine.setGravity(true);
  }
  syncGravityUI();
  const preset = engine.triggerRealisticExplosion(selectedExplosionIndex);
  const vfxBox = document.getElementById('vfxStatusBox');
  if (vfxBox && preset) {
    vfxBox.textContent =
      `💥 Детонация: ${preset.name}\n` +
      `Слои: вспышка ядра + огненный шар + ударное кольцо + искры + столб дыма + свет + 3D-акустика!\n` +
      `Активно 3D-частиц в пуле GPU: ${engine.effectsLibrary.activeParticleCount}`;
  }
}

// Desktop PC Keyboard (WASD/QE + E/Space Realistic Explosion + 1..9/0 Material Hotkeys)
window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  engine.keysDown.add(e.code);
  if (e.code === 'KeyX' || e.code === 'Space') {
    e.preventDefault();
    fireSelectedExplosion();
  } else if (e.code >= 'Digit1' && e.code <= 'Digit9') {
    const mIdx = Number(e.code.slice(5)) - 1;
    selectMaterialIndex(mIdx);
  } else if (e.code === 'Digit0') {
    selectMaterialIndex(9);
  }
});
window.addEventListener('keyup', (e) => engine.keysDown.delete(e.code));
window.addEventListener('blur', () => engine.keysDown.clear());

// Pointer, Right-Click PC Orbit & Multi-Touch Gestures
let dragging = false;
let rightMouseOrbit = false;
let prevX = 0;
let prevY = 0;
const activePointers = new Map();
let prevPinchDist = 0;

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  engine.audio.ensureContext();
  canvas.setPointerCapture(e.pointerId);
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (activePointers.size === 1) {
    dragging = true;
    rightMouseOrbit = (e.button === 2);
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
    engine.onPointerDrag(dx, dy, rightMouseOrbit);
  }
});

function endPointer(e) {
  activePointers.delete(e.pointerId);
  if (activePointers.size === 0) {
    dragging = false;
    rightMouseOrbit = false;
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  engine.onZoom(e.deltaY > 0 ? 1.08 : 0.92);
}, { passive: false });

canvas.addEventListener('dblclick', () => {
  fireSelectedExplosion();
});

// Fullscreen button for PC
document.getElementById('btnFullscreen').addEventListener('click', () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.();
  } else {
    document.exitFullscreen?.();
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
    document.querySelectorAll('#sampleModelGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    engine.setHeroShape(Number(btn.dataset.shape));
    document.getElementById('modelStatusBox').textContent = `Примитив: ${btn.textContent} (точная аналитическая 3D-коллизия)`;
    refreshSdkCode();
  });
});

// Built-in Sample OBJ / FBX / JSON Models + Custom File Loader
function updateModelUI(info) {
  document.getElementById('modelStatusBox').textContent =
    `Загружена 3D-модель [${info.format}]: ${info.name}\nВершин: ${info.vertices.toLocaleString('ru-RU')} | Треугольников: ${info.triangles.toLocaleString('ru-RU')} | Клипов: ${info.animClips}`;
  document.querySelectorAll('#animGrid .chip').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.anim) === engine.animController.mode);
  });
  refreshSdkCode();
}

document.querySelectorAll('#sampleModelGrid .chip').forEach((btn) => {
  btn.addEventListener('click', async () => {
    document.querySelectorAll('#shapeGrid .chip').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('#sampleModelGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const info = await engine.loadSampleModel(btn.dataset.sample, btn.textContent.trim());
    updateModelUI(info);
  });
});

document.getElementById('fileModelInput').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  try {
    document.querySelectorAll('#shapeGrid .chip, #sampleModelGrid .chip').forEach((b) => b.classList.remove('active'));
    const info = await engine.loadCustomModelFile(file);
    updateModelUI(info);
  } catch (err) {
    document.getElementById('modelStatusBox').textContent = 'Ошибка чтения модели: ' + err.message;
  }
});

// Drag & Drop .obj / .fbx / .json directly onto viewport!
canvas.addEventListener('dragover', (e) => e.preventDefault());
canvas.addEventListener('drop', async (e) => {
  e.preventDefault();
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  try {
    const info = await engine.loadCustomModelFile(file);
    updateModelUI(info);
  } catch (err) {
    document.getElementById('modelStatusBox').textContent = 'Ошибка Drag&Drop: ' + err.message;
  }
});

// Animation System Controls
document.querySelectorAll('#animGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#animGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    engine.animController.mode = Number(btn.dataset.anim);
    engine.animController.playing = engine.animController.mode > 0;
    refreshSdkCode();
  });
});

const rngAnimSpeed = document.getElementById('rngAnimSpeed');
const valAnimSpeed = document.getElementById('valAnimSpeed');
rngAnimSpeed.addEventListener('input', () => {
  const sp = Number(rngAnimSpeed.value) / 100;
  engine.animController.speed = sp;
  valAnimSpeed.textContent = sp.toFixed(2) + '×';
});

// Return Hero to Center
function returnHeroToCenter() {
  engine.resetHeroToCenter();
}
document.getElementById('btnTopCenter').addEventListener('click', returnHeroToCenter);
document.getElementById('btnQuickCenter').addEventListener('click', returnHeroToCenter);
document.getElementById('btnReturnCenterObj').addEventListener('click', returnHeroToCenter);

const btnAutoRotate = document.getElementById('btnAutoRotate');
btnAutoRotate.addEventListener('click', () => {
  engine.autoRotate = !engine.autoRotate;
  btnAutoRotate.classList.toggle('active', engine.autoRotate);
  btnAutoRotate.textContent = engine.autoRotate ? 'Авто-вращ: ВКЛ' : 'Авто-вращ: ВЫКЛ';
});

const btnTouchMode = document.getElementById('btnTouchMode');
btnTouchMode.addEventListener('click', () => {
  engine.touchDragsObject = !engine.touchDragsObject;
  btnTouchMode.classList.toggle('active', engine.touchDragsObject);
  btnTouchMode.textContent = engine.touchDragsObject ? 'Курсор: Объект' : 'Курсор: Камера';
});

const rngScale = document.getElementById('rngScale');
const valScale = document.getElementById('valScale');
document.getElementById('btnResetTransform').addEventListener('click', () => {
  engine.resetViewAndObject();
  rngScale.value = 100;
  valScale.textContent = '1.00x';
});

rngScale.addEventListener('input', () => {
  const s = Number(rngScale.value) / 100;
  valScale.textContent = s.toFixed(2) + 'x';
  engine.setHeroScale(s);
});

// Optical Materials (Mirror, See-Through Glass, Diamond Prism, PBR) & Sliders
const rngRough = document.getElementById('rngRough');
const rngTrans = document.getElementById('rngTrans');
const rngMetal = document.getElementById('rngMetal');
const valRough = document.getElementById('valRough');
const valTrans = document.getElementById('valTrans');
const valMetal = document.getElementById('valMetal');
const btnQuickMirror = document.getElementById('btnQuickMirror');
const btnQuickGlass = document.getElementById('btnQuickGlass');

function selectMaterialIndex(idx) {
  const clamped = Math.max(0, Math.min(MATERIAL_PRESETS.length - 1, idx));
  document.querySelectorAll('#matGrid .chip').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.mat) === clamped);
  });
  engine.setHeroMaterial(clamped);
  const m = MATERIAL_PRESETS[clamped];
  const trans = m.transmission ?? 0;
  rngRough.value = Math.max(1, Math.round(m.roughness * 100));
  rngTrans.value = Math.round(trans * 100);
  rngMetal.value = Math.round(m.metallic * 100);
  valRough.textContent = m.roughness.toFixed(2);
  valTrans.textContent = trans.toFixed(2);
  valMetal.textContent = m.metallic.toFixed(2);

  btnQuickMirror.classList.toggle('active', clamped === 0);
  btnQuickGlass.classList.toggle('active', clamped >= 1 && clamped <= 3);
  refreshSdkCode();
}

document.querySelectorAll('#matGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => selectMaterialIndex(Number(btn.dataset.mat)));
});

btnQuickMirror.addEventListener('click', () => selectMaterialIndex(0));
btnQuickGlass.addEventListener('click', () => {
  // Toggle between Crystal See-Through Glass (1) and Diamond Prism (2) on repeat click!
  const nextIdx = engine.heroMatIndex === 1 ? 2 : 1;
  selectMaterialIndex(nextIdx);
});

rngRough.addEventListener('input', () => {
  const r = Number(rngRough.value) / 100;
  engine.hero.material.roughness = r;
  valRough.textContent = r.toFixed(2);
});

rngTrans.addEventListener('input', () => {
  const tr = Number(rngTrans.value) / 100;
  engine.hero.material.transmission = tr;
  if (tr > 0.05 && (!engine.hero.material.ior || engine.hero.material.ior < 1.1)) {
    engine.hero.material.ior = 1.52;
  }
  valTrans.textContent = tr.toFixed(2);
});

rngMetal.addEventListener('input', () => {
  const m = Number(rngMetal.value) / 100;
  engine.hero.material.metallic = m;
  valMetal.textContent = m.toFixed(2);
});

// 1080p - 8K Texture Resolution & 12-Surface AstraTex™ Library
function updateTexReadout() {
  const tm = engine.textureManager;
  const presetObj = TEXTURE_LIBRARY[tm.currentPresetId] || TEXTURE_LIBRARY[0];
  document.getElementById('texStatusBox').textContent = tm.currentPresetId === 0
    ? `Библиотека AstraTex™: чистый материал без текстуры (0 МБ доп. VRAM)`
    : `Поверхность AstraTex™: ${presetObj.name}\n` +
      `Формат: ${tm.currentTierId.toUpperCase()} (${tm.allocatedW}×${tm.allocatedH}, Рельеф + Anisotropic 16×)\n` +
      `Память GPU VRAM (с Mip-пирамидой): ~${tm.vramMegabytes.toFixed(1)} МБ`;
  refreshSdkCode();
}

document.querySelectorAll('#texResGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#texResGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    if (engine.textureManager.currentPresetId === 0) {
      engine.textureManager.setTexturePreset(1);
      document.querySelectorAll('#texPresetGrid .chip').forEach((b) => {
        b.classList.toggle('active', b.dataset.texp === '1');
      });
    }
    engine.textureManager.setResolutionTier(btn.dataset.texres);
    updateTexReadout();
  });
});

document.querySelectorAll('#texPresetGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#texPresetGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const pIdx = Number(btn.dataset.texp);
    engine.textureManager.setTexturePreset(pIdx);
    // If glass/mirror was at 100% chrome or 96% clear glass, slightly adapt roughness when a stone/lava texture is applied so surface relief is clearly visible
    if (pIdx > 0 && engine.heroMatIndex === 0 && engine.hero.material.roughness < 0.14) {
      engine.hero.material.roughness = 0.16;
      rngRough.value = 16;
      valRough.textContent = '0.16';
    }
    updateTexReadout();
  });
});

document.getElementById('fileTexInput').addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  engine.textureManager.loadCustomImageFile(file, (w, h, name) => {
    document.querySelectorAll('#texPresetGrid .chip').forEach((b) => b.classList.remove('active'));
    document.getElementById('texStatusBox').textContent =
      `Пользовательская текстура: ${name} (${w}×${h}, Anisotropic 16× + Mipmaps)`;
  });
});

// AstraVFX™ Explosions, Continuous Ambient 3D Particles & Optical Glare Controls
document.getElementById('btnQuickBlast').addEventListener('click', fireSelectedExplosion);
document.getElementById('btnTriggerBlastMain').addEventListener('click', fireSelectedExplosion);

document.querySelectorAll('#expPresetGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#expPresetGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedExplosionIndex = Number(btn.dataset.exp);
    fireSelectedExplosion();
    refreshSdkCode();
  });
});

document.querySelectorAll('#ambientVfxGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#ambientVfxGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const vfxIdx = Number(btn.dataset.vfx);
    const preset = engine.effectsLibrary.setAmbientPreset(vfxIdx);
    document.getElementById('vfxStatusBox').textContent =
      `Атмосферный эффект AstraVFX™: ${preset.name}\n${preset.desc}`;
    refreshSdkCode();
  });
});

document.getElementById('chkHdrBloom').addEventListener('change', (e) => {
  engine.effectsLibrary.bloomEnabled = e.target.checked;
  engine.effectsLibrary.hdrBloomEnabled = e.target.checked;
});
document.getElementById('chkLensFlare').addEventListener('change', (e) => {
  engine.effectsLibrary.lensFlareEnabled = e.target.checked;
});
document.getElementById('chkDispersion').addEventListener('change', (e) => {
  engine.effectsLibrary.chromaticDispersion = e.target.checked;
});
document.getElementById('chkCamShake').addEventListener('change', (e) => {
  engine.effectsLibrary.cameraShakeEnabled = e.target.checked;
});

const rngBloom = document.getElementById('rngBloom');
const valBloom = document.getElementById('valBloom');
rngBloom.addEventListener('input', () => {
  const b = Number(rngBloom.value) / 100;
  engine.effectsLibrary.bloomIntensity = b * 0.38;
  engine.effectsLibrary.flareIntensity = b * 0.32;
  valBloom.textContent = b.toFixed(2) + '×';
});

// Maps & Moving Background Traffic
document.querySelectorAll('#mapGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#mapGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    engine.loadMap(Number(btn.dataset.map));
    refreshSdkCode();
  });
});

document.querySelectorAll('#trafficGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#trafficGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    engine.setTrafficLevel(Number(btn.dataset.traffic));
  });
});

// FluxPhys™ Custom Multi-Parameter Physics, Gravity & Water
const btnGravity = document.getElementById('btnGravity');
const btnWater = document.getElementById('btnWater');
const btnQuickWater = document.getElementById('btnQuickWater');

function syncGravityUI() {
  const g = engine.physics.gravityEnabled;
  btnGravity.classList.toggle('active', g);
  btnGravity.textContent = g ? 'Гравитация: ВКЛ' : 'Гравитация: ВЫКЛ';
}

function setWaterActive(enabled) {
  engine.audio.ensureContext();
  engine.physics.buoyancyEnabled = enabled;
  if (enabled && !engine.physics.gravityEnabled) {
    engine.setGravity(true);
    syncGravityUI();
  }
  engine.physics.wakeAll();
  btnWater.classList.toggle('active', enabled);
  btnWater.textContent = enabled ? '🌊 Вода 3D: ВКЛ' : '🌊 Вода 3D: ВЫКЛ';
  btnQuickWater.classList.toggle('active', enabled);
  btnQuickWater.textContent = enabled ? '🌊 Вода 3D: ВКЛ' : '🌊 Вода 3D: ВЫКЛ';
}

btnGravity.addEventListener('click', () => {
  engine.audio.ensureContext();
  engine.setGravity(!engine.physics.gravityEnabled);
  syncGravityUI();
});
btnWater.addEventListener('click', () => setWaterActive(!engine.physics.buoyancyEnabled));
btnQuickWater.addEventListener('click', () => setWaterActive(!engine.physics.buoyancyEnabled));

document.getElementById('chkFluxWind').addEventListener('change', (e) => {
  engine.physics.windEnabled = e.target.checked;
  engine.physics.wakeAll();
});
document.getElementById('chkFluxMagnus').addEventListener('change', (e) => {
  engine.physics.magnusLiftEnabled = e.target.checked;
});
document.getElementById('chkFluxGyro').addEventListener('change', (e) => {
  engine.physics.gyroPrecessionEnabled = e.target.checked;
});
const rngWind = document.getElementById('rngWind');
const valWind = document.getElementById('valWind');
rngWind.addEventListener('input', () => {
  const w = Number(rngWind.value) / 10;
  engine.physics.windSpeedMps = w;
  valWind.textContent = w.toFixed(1) + ' м/с';
  engine.physics.wakeAll();
});

// Weight (kg)
const rngWeight = document.getElementById('rngWeight');
const valWeight = document.getElementById('valWeight');
const lblWeightState = document.getElementById('lblWeightState');

function applyWeightKg(kg) {
  engine.setHeroWeightKg(kg);
  rngWeight.value = Math.round(kg * 10);
  valWeight.textContent = kg.toFixed(1) + ' кг';
  const sinks = kg > NEUTRAL_WATER_MASS_KG;
  lblWeightState.textContent = sinks ? 'Тонет в воде (> 5.0 кг)' : 'Плавает на воде (≤ 5.0 кг)';
  lblWeightState.style.color = sinks ? '#f87171' : '#34d399';
}

document.querySelectorAll('#weightPresetGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#weightPresetGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    applyWeightKg(Number(btn.dataset.kg));
  });
});
rngWeight.addEventListener('input', () => {
  document.querySelectorAll('#weightPresetGrid .chip').forEach((b) => b.classList.remove('active'));
  applyWeightKg(Number(rngWeight.value) / 10);
});

document.getElementById('btnSpawn5').addEventListener('click', () => {
  engine.audio.ensureContext();
  engine.spawnDynamicBodies(5);
  syncGravityUI();
});
document.getElementById('btnSpawn15').addEventListener('click', () => {
  engine.audio.ensureContext();
  engine.spawnDynamicBodies(15);
  syncGravityUI();
});
document.getElementById('btnExplosion').addEventListener('click', fireSelectedExplosion);
document.getElementById('btnClearBodies').addEventListener('click', () => engine.clearDynamicBodies());

const btnSpring = document.getElementById('btnSpring');
btnSpring.addEventListener('click', () => {
  engine.heroSpring.enabled = !engine.heroSpring.enabled;
  if (engine.heroSpring.enabled && !engine.physics.gravityEnabled) {
    engine.setGravity(true);
    syncGravityUI();
  }
  btnSpring.classList.toggle('active', engine.heroSpring.enabled);
  btnSpring.textContent = engine.heroSpring.enabled ? 'Пружина: ВКЛ' : 'Пружина: ВЫКЛ';
});

const btnVortex = document.getElementById('btnVortex');
btnVortex.addEventListener('click', () => {
  engine.physics.vortexEnabled = !engine.physics.vortexEnabled;
  if (engine.physics.vortexEnabled && !engine.physics.gravityEnabled) {
    engine.setGravity(true);
    syncGravityUI();
  }
  engine.physics.wakeAll();
  btnVortex.classList.toggle('active', engine.physics.vortexEnabled);
  btnVortex.textContent = engine.physics.vortexEnabled ? 'Вихрь: ВКЛ' : 'Вихрь: ВЫКЛ';
});

const btnCloth = document.getElementById('btnCloth');
btnCloth.addEventListener('click', () => {
  engine.physics.cloth.enabled = !engine.physics.cloth.enabled;
  btnCloth.classList.toggle('active', engine.physics.cloth.enabled);
  btnCloth.textContent = engine.physics.cloth.enabled ? 'Мягкая ткань (Verlet): ВКЛ' : 'Мягкая ткань (Verlet): ВЫКЛ';
});

// Astra DLSS 1.5 ⚡ & DLSS 2.0 💎 Dual-Generation Selector + ChronoFrame™
const btnQuickDlssGen = document.getElementById('btnQuickDlssGen');
const dlssModesHeading = document.getElementById('dlssModesHeading');

function applyDlssGenerationUI(gen) {
  engine.astraSR.setGeneration(gen);
  engine.renderer.hasHistory = false;
  const is15 = engine.astraSR.generation === 15;

  document.querySelectorAll('#dlssGenGrid .chip').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.dlssgen) === engine.astraSR.generation);
  });
  if (btnQuickDlssGen) {
    btnQuickDlssGen.textContent = is15 ? '⚡ DLSS 1.5' : '💎 DLSS 2.0';
  }
  if (dlssModesHeading) {
    dlssModesHeading.textContent = is15
      ? 'Режимы Astra DLSS 1.5 ⚡ (Хорошая графика + Максимальный FPS)'
      : 'Режимы Astra DLSS 2.0 💎 (Bicubic 5-Tap + Чистый Perceptual YCoCg TAAU + RCAS 2.0)';
  }
  const modes = engine.astraSR.getActiveModesList();
  document.querySelectorAll('#astraSrGrid .chip').forEach((b) => {
    const idx = Number(b.dataset.sr);
    if (modes[idx]) b.textContent = modes[idx].name;
    b.classList.toggle('active', idx === engine.astraSR.mode);
  });
  refreshSdkCode();
}

document.querySelectorAll('#dlssGenGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => applyDlssGenerationUI(Number(btn.dataset.dlssgen)));
});

if (btnQuickDlssGen) {
  btnQuickDlssGen.addEventListener('click', () => {
    applyDlssGenerationUI(engine.astraSR.generation === 15 ? 20 : 15);
  });
}

document.querySelectorAll('#astraSrGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#astraSrGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    engine.astraSR.setMode(Number(btn.dataset.sr));
    refreshSdkCode();
  });
});

document.querySelectorAll('#chronoGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#chronoGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    engine.chronoFrame.setMode(Number(btn.dataset.fg));
    engine.renderer.hasHistory=false;
    refreshSdkCode();
  });
});

const chkLiteRay = document.getElementById('chkLiteRay');
const chkHyperOpt = document.getElementById('chkHyperOpt');
const chkNanoGI = document.getElementById('chkNanoGI');
const chkWireframe = document.getElementById('chkWireframe');

document.querySelectorAll('#presetGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#presetGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    engine.applyGraphicsPreset(btn.dataset.preset);
    if (btn.dataset.preset === 'ultra') {
      engine.astraSR.setMode(1); // DLAA 2.0 on Ultra!
    }
    chkLiteRay.checked = engine.liteRay.enabled;
    chkHyperOpt.checked = engine.hyperOpt.enabled;
    chkNanoGI.checked = engine.nanoGI.enabled;
    document.querySelectorAll('#astraSrGrid .chip').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.sr) === engine.astraSR.mode);
    });
  });
});

chkLiteRay.addEventListener('change', () => { engine.liteRay.enabled = chkLiteRay.checked; });
chkHyperOpt.addEventListener('change', () => { engine.hyperOpt.setEnabled(chkHyperOpt.checked); });
chkNanoGI.addEventListener('change', () => {
  engine.nanoGI.enabled = chkNanoGI.checked;
  engine.microShadow.enabled = chkNanoGI.checked;
});
chkWireframe.addEventListener('change', () => { engine.renderer.wireframeOverlay = chkWireframe.checked; });

const rngSun = document.getElementById('rngSun');
const valSun = document.getElementById('valSun');
rngSun.addEventListener('input', () => {
  engine.sunAzimuthDeg = Number(rngSun.value);
  valSun.textContent = rngSun.value + '°';
  engine.updateSun();
});

document.getElementById('btnPhoneFrame').addEventListener('click', (e) => {
  const wrap = document.getElementById('viewportWrap');
  wrap.classList.toggle('phone-frame');
  e.currentTarget.classList.toggle('active', wrap.classList.contains('phone-frame'));
});

// EchoWave™ 3D Spatial Audio Controls
const btnAudioMaster = document.getElementById('btnAudioMaster');
const btnQuickSound = document.getElementById('btnQuickSound');
function setSoundMaster(enabled) {
  engine.audio.setEnabled(enabled);
  btnAudioMaster.classList.toggle('active', enabled);
  btnAudioMaster.textContent = enabled ? '🔊 3D Звук: ВКЛ' : '🔇 3D Звук: ВЫКЛ';
  btnQuickSound.classList.toggle('active', enabled);
  btnQuickSound.textContent = enabled ? '🔊 3D Звук: ВКЛ' : '🔇 3D Звук: ВЫКЛ';
}
btnAudioMaster.addEventListener('click', () => setSoundMaster(!engine.audio.enabled));
btnQuickSound.addEventListener('click', () => setSoundMaster(!engine.audio.enabled));

const btnAudioReverb = document.getElementById('btnAudioReverb');
btnAudioReverb.addEventListener('click', () => {
  engine.audio.ensureContext();
  engine.audio.setReverbEnabled(!engine.audio.reverbEnabled);
  btnAudioReverb.classList.toggle('active', engine.audio.reverbEnabled);
  btnAudioReverb.textContent = engine.audio.reverbEnabled ? '🏙️ Эхо / Реверб: ВКЛ' : '🏙️ Эхо / Реверб: ВЫКЛ';
});

const btnAudioAmbient = document.getElementById('btnAudioAmbient');
btnAudioAmbient.addEventListener('click', () => {
  engine.audio.setAmbientEnabled(!engine.audio.ambientEnabled);
  btnAudioAmbient.classList.toggle('active', engine.audio.ambientEnabled);
  btnAudioAmbient.textContent = engine.audio.ambientEnabled ? '🌬️ Шум мира: ВКЛ' : '🌬️ Шум мира: ВЫКЛ';
});

document.getElementById('btnTestSound').addEventListener('click', () => {
  engine.audio.ensureContext();
  engine.audio.playImpact3D({
    x: engine.hero.position.x,
    y: engine.hero.position.y,
    z: engine.hero.position.z,
    joules: 14.0,
    speed: 4.5,
    soundClass: engine.hero.rigidBody ? engine.hero.rigidBody.materialSoundClass : 0,
    isWater: engine.physics.buoyancyEnabled
  });
});

const rngVolume = document.getElementById('rngVolume');
const valVolume = document.getElementById('valVolume');
rngVolume.addEventListener('input', () => {
  const v = Number(rngVolume.value);
  valVolume.textContent = v + '%';
  engine.audio.setMasterVolume(v / 100);
});

document.getElementById('fileAudioInput').addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  engine.audio.loadCustomAudioFile(file, engine.hero.position, (name, dur) => {
    document.getElementById('audioStatusBox').textContent =
      `Воспроизводится 3D-аудио на объекте: ${name} (${dur.toFixed(1)} сек, HRTF + реверб карты)`;
  });
});
document.getElementById('btnStopCustomAudio').addEventListener('click', () => {
  engine.audio.stopCustom3DSound();
});

// Multi-Language SDK Live Code Generator (C++, C, C#, Python, HTML, Java)
let currentSdkLang = 'cpp';
function buildSdkSnippet(lang) {
  const ver = engine.engineVersion;
  const mapIdx = engine.worldMap.currentMap;
  const dlssGen = engine.astraSR.generation === 15 ? 'DLSS_1_5' : 'DLSS_2_0';
  const dlssNum = engine.astraSR.generation;
  const srMode = engine.astraSR.mode;
  const fgMult = engine.chronoFrame.getMultiplier(ver);
  const texTier = engine.textureManager.currentTierId.toUpperCase();
  const texId = TEXTURE_LIBRARY[engine.textureManager.currentPresetId]?.key || 'carbon_kevlar';
  const matId = MATERIAL_PRESETS[engine.heroMatIndex]?.id || 'glass';
  const expId = EXPLOSION_PRESETS[selectedExplosionIndex]?.key || 'thermobaric';
  const vfxId = AMBIENT_VFX_PRESETS[engine.effectsLibrary.ambientPresetIndex]?.key || 'fire_embers';
  const modelName = engine.loadedModelInfo ? engine.loadedModelInfo.name : 'hero_mech.fbx';

  if (lang === 'cpp') {
    return `// AstraForge 3D Engine — C++17 SDK (Astra DLSS 1.5 ⚡ & 2.0 💎 + Lossless Early-Z HDR)
#include "astraforge/AstraForge.hpp"

int main() {
    astraforge::UnifiedEngine engine(astraforge::EngineVersion::V3_0_0);
    engine.setDlssGeneration(astraforge::DlssGeneration::${dlssGen}); // 1.5 = Сильная оптим. | 2.0 = Ультра
    engine.setAstraSR(static_cast<astraforge::AstraSRMode>(${srMode}));
    engine.setChronoFrameMultiplier(${fgMult});         // Параметр совместимости: Android пока без интерполяции
    auto hero = engine.importModel("${modelName}", "");
    engine.triggerRealisticExplosion({0, 1, 0});        // Реалистичный многослойный взрыв!
    engine.step(1.0f / 60.0f);
    return 0;
}`;
  }
  if (lang === 'c') {
    return `/* AstraForge 3D Engine — ANSI C99 SDK (engine/c/astraforge_c.h) */
#include "astraforge_c.h"

int main(void) {
    AfEngine eng;
    af_engine_init(&eng, AF_VERSION_3_0_0, AF_PLATFORM_${engine.platformMode === 'mobile' ? 'MOBILE' : 'PC'});
    af_engine_set_dlss_gen(&eng, AF_${dlssGen});        /* Astra DLSS 1.5 ⚡ или DLSS 2.0 💎 */
    af_engine_set_astra_sr(&eng, (AfAstraSRMode)${srMode});
    af_engine_set_chrono_frame(&eng, ${fgMult});        /* Параметр совместимости, не гарантирует генерацию кадров */
    af_trigger_realistic_explosion(&eng, (AfVec3){0, 1, 0}, 0);
    af_engine_step(&eng, 0.0166f);
    return 0;
}`;
  }
  if (lang === 'csharp') {
    return `// AstraForge 3D Engine — C# SDK (.NET 8 / Unity) (engine/csharp/AstraForgeEngine.cs)
using AstraForge;

var engine = new AstraForgeEngine(EngineVersion.V3_0_0, DeviceProfile.${engine.platformMode === 'mobile' ? 'Mobile' : 'PC'});
engine.DlssVersion = DlssGeneration.${dlssGen};         // Astra DLSS 1.5 ⚡ (Сильная оптим.) / 2.0 💎
engine.SuperResolution = (AstraSRMode)${srMode};
engine.ChronoFrameMultiplier = ${fgMult};               // Параметр совместимости, не гарантирует генерацию кадров
engine.HeroOpticalMaterial = OpticalMaterial.CrystalGlass;
engine.TriggerRealisticExplosion(new Vec3(0, 1, 0));    // Реалистичный взрыв + ударная волна!
engine.Step(1f / 60f);`;
  }
  if (lang === 'python') {
    return `# AstraForge 3D Engine — Python 3 SDK (engine/python/astraforge/core.py)
from astraforge.core import AstraForgeEngine, DlssGeneration, AstraSRMode

eng = AstraForgeEngine()
eng.dlss_gen = DlssGeneration.${dlssGen}                # Astra DLSS 1.5 ⚡ / DLSS 2.0 💎
eng.sr_mode = AstraSRMode(${srMode})
eng.chrono_frame_mult = ${fgMult}
eng.trigger_realistic_explosion(origin=(0.0, 1.1, 0.0))
eng.step(dt=1/60)`;
  }
  if (lang === 'html') {
    return `<!-- AstraForge 3D Engine — HTML5 / WebGL2 R11F_G11F_B10F HDR Unified SDK -->
<canvas id="viewport" style="width:100vw;height:100vh"></canvas>
<script type="module">
  import { AstraForgeEngine } from './engine/web/index.js';
  const engine = new AstraForgeEngine(document.getElementById('viewport'));
  engine.astraSR.setGeneration(${dlssNum});              // 15 = Astra DLSS 1.5 ⚡ | 20 = DLSS 2.0 💎
  engine.astraSR.setMode(${srMode});
  engine.setHeroMaterial(${engine.heroMatIndex});        // ${matId} (зеркало / прозр. стекло)
  engine.textureManager.setResolutionTier('${engine.textureManager.currentTierId}');
  engine.textureManager.setTexturePreset(${engine.textureManager.currentPresetId}); // AstraTex™ POT
  engine.triggerRealisticExplosion('${expId}');          // Многослойный 3D-взрыв + блики!
</script>`;
  }
  return `// AstraForge 3D Engine — Java SDK (Android OpenGL ES 3.0 & Desktop)
import com.astraforge.engine.core.AstraEngine;

AstraEngine engine = new AstraEngine();
engine.setEngineVersion("${ver}");
engine.astraSRTech.setGeneration(${dlssNum});            // 15 = Astra DLSS 1.5 ⚡ | 20 = DLSS 2.0 💎
engine.astraSRTech.setMode(${srMode});
engine.setHeroMaterial(${engine.heroMatIndex});          // Зеркало или прозрачное стекло
engine.textureManager.setResolutionTier("${texTier}");
engine.textureManager.setTexturePreset(${engine.textureManager.currentPresetId}); // AstraTex™
engine.effectsLibrary.setAmbientPreset(${engine.effectsLibrary.ambientPresetIndex});
engine.triggerRealisticExplosion(${selectedExplosionIndex}); // Реалистичный взрыв + 3D-звук!`;
}

function refreshSdkCode() {
  const el = document.getElementById('sdkCodePreview');
  if (el) el.textContent = buildSdkSnippet(currentSdkLang);
}

document.querySelectorAll('#langGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#langGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentSdkLang = btn.dataset.lang;
    refreshSdkCode();
  });
});

document.getElementById('btnCopySdk').addEventListener('click', (e) => {
  navigator.clipboard?.writeText(buildSdkSnippet(currentSdkLang));
  const old = e.currentTarget.textContent;
  e.currentTarget.textContent = '✅ Скопировано!';
  setTimeout(() => { e.currentTarget.textContent = old; }, 1200);
});

document.getElementById('btnExportJson').addEventListener('click', () => {
  const blob = new Blob([serializeSceneToJson(engine)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `astraforge-scene-v${engine.engineVersion}.json`;
  a.click();
});

applyPlatformLayout(engine.platformMode);

// Measured display callbacks and completed full renders (not a multiplied FPS estimate).
const frameScheduler = new FrameScheduler();
let lastT = performance.now();
let viewportSignature = '';
let uiTimer = 0;
document.addEventListener('visibilitychange', () => { frameScheduler.reset(); engine.renderer.hasHistory=false; lastT=performance.now(); });

function loop(now) {
  const dt = Math.min((now - lastT) / 1000, 0.05);
  lastT = now;

  const signature = `${canvas.clientWidth}:${canvas.clientHeight}:${window.devicePixelRatio || 1}`;
  if (viewportSignature && signature!==viewportSignature) { frameScheduler.reset(); engine.renderer.hasHistory=false; }
  viewportSignature=signature;
  frameScheduler.tick(now,engine.chronoFrame.getMultiplier(engine.engineVersion),
    ()=>engine.renderer.canPresentInterpolated(),
    (gameDt,alpha)=>engine.step(gameDt,alpha),
    alpha=>engine.renderer.presentInterpolated(alpha) && alpha<1);

  uiTimer += dt;
  if (uiTimer >= 0.25) {
    uiTimer = 0;
    const p = engine.profiler;
    const mult = engine.chronoFrame.getMultiplier(engine.engineVersion);
    const outFps = Math.round(frameScheduler.outputFps);
    const actualSceneFps = Math.round(frameScheduler.nativeFps);
    const syntheticFps = Math.round(frameScheduler.syntheticFps);

    const fpsEl = document.getElementById('fpsBadge');
    fpsEl.textContent = actualSceneFps ? `${actualSceneFps} рендер FPS (${(1000/frameScheduler.nativeFps).toFixed(1)} мс/кадр)` : 'Рендер: измерение…';

    const fgEl = document.getElementById('fgBadge');
    if (engine.engineVersion === '3.0.0' && mult > 1) {
      fgEl.textContent = `Вывод: ${outFps} FPS · промежут.: ${syntheticFps} FPS`;
      fgEl.style.opacity = '1';
    } else {
      fgEl.textContent = `Вывод: ${outFps} FPS · без интерполяции`;
      fgEl.style.opacity = '0.65';
    }

    const srCfg = engine.astraSR.getActiveConfig(engine.engineVersion);
    const dlssLabel = engine.astraSR.generation === 15 ? 'DLSS 1.5 ⚡' : 'DLSS 2.0 💎';
    document.getElementById('srBadge').textContent =
      engine.engineVersion === '3.0.0'
        ? `${dlssLabel}: ${Math.round(srCfg.scale * 100)}% (-${Math.round(engine.hyperOpt.savedPixelPct)}% GPU)`
        : `HyperOpt v2.1: -${Math.round(engine.hyperOpt.savedPixelPct)}% GPU`;

    const fmt=n=>n===null?'н/д':`${n.toFixed(2)} мс`;
    const snap=p.snapshot().metrics;
    const heap=snap.jsHeapBytes===null?'н/д':`${(snap.jsHeapBytes/1048576).toFixed(1)} МиБ`;
    document.getElementById('ProfilerReadout').textContent=
      `Профайлер · render FPS: ${snap.fps===null?'н/д':snap.fps.toFixed(1)} · работа потока: ${fmt(snap.frameWorkWallMs)} · GPU (с задержкой): ${fmt(snap.gpuRenderMs)} · физика: ${fmt(snap.physicsWallMs)} · JS heap: ${heap}`;
    const physicsLabel = p.hasTimingSamples ? `${p.physicsMs.toFixed(2)} мс` : 'н/д';
    document.getElementById('physBadge').textContent =
      `${engine.physics.fluxPhysEnabled ? 'FluxPhys™' : 'Phys v2.1'}: ${physicsLabel}`;

    document.getElementById('texBadge').textContent =
      engine.engineVersion === '3.0.0'
        ? `AstraTex: ${engine.textureManager.currentTierId.toUpperCase()} | VFX: ${engine.effectsLibrary.activeParticleCount}`
        : `Ядро: v2.1.0`;

    document.getElementById('HierarchyReadout').textContent =
      `Ядро: v${engine.engineVersion} (${engine.renderer.hdrSupported ? 'HDR RGBA16F' : 'RGBA8'}) | Карта: ${MAP_NAMES[engine.worldMap.currentMap]}\n` +
      `Материал: ${MATERIAL_PRESETS[engine.heroMatIndex]?.name} | Прозрачность: ${(engine.hero.material.transmission ?? 0).toFixed(2)}\n` +
      `Физ. движок: ${engine.physics.fluxPhysEnabled ? 'FluxPhys™' : 'Classic v2.1'} (${physicsLabel}) | Удар: ${engine.physics.lastImpactJoules.toFixed(1)} Дж\n` +
      `Тел: ${engine.getDynamicSpawnCount() + 1} | Частиц VFX: ${engine.effectsLibrary.activeParticleCount} | Трафик: ${engine.trafficManager.actors.length}\n` +
      `FBO: ${p.renderW}×${p.renderH} → ${canvas.width}×${canvas.height} | Draw Calls: ${p.drawCalls} | Треуг.: ${p.triangles.toLocaleString('ru-RU')}`;
  }

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
