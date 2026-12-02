import {
  AstraForgeEngine,
  MATERIAL_PRESETS,
  MAP_NAMES,
  ASTRASR_MODES,
  NEUTRAL_WATER_MASS_KG,
  serializeSceneToJson
} from '../engine/web/index.js';

const canvas = document.getElementById('glCanvas');
const engine = new AstraForgeEngine(canvas);

// Sync initial Platform Mode UI (Phone vs PC)
function applyPlatformLayout(mode) {
  engine.setPlatformMode(mode);
  document.body.classList.toggle('mobile-mode', mode === 'mobile');
  document.querySelectorAll('#platformSwitch .ver-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.plat === mode);
  });
  document.getElementById('viewportHint').textContent = mode === 'mobile'
    ? 'Телефон: 1 палец — крутить • 2 пальца — зум • 2× тап — импульс • «В центр» — возврат'
    : 'ПК: ЛКМ — крутить объект • ПКМ — обзор камеры • WASD/QE — полёт • Колесо — зум • Пробел — импульс';
  refreshSdkCode();
}
applyPlatformLayout(engine.platformMode);

// Engine Version Switcher (2.1.0 <-> 3.0.0)
function applyEngineVersionUI(ver) {
  engine.setEngineVersion(ver);
  const isV21 = ver === '2.1.0';
  document.body.classList.toggle('v21-mode', isV21);
  document.querySelectorAll('#versionSwitch .ver-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.ver === ver);
  });
  document.getElementById('appTitle').textContent = `AstraForge 3D Unified App — Движок v${ver}`;
  document.getElementById('appSubtitle').textContent = isV21
    ? 'Классическое ядро v2.1.0: LiteRay™ • HyperOpt™ • 8 PBR Материалов • Мегаполис 72×72м'
    : 'Ядро v3.0.0: FluxPhys™ • AstraSR™ (DLSS) • ChronoFrame™ (Кадры) • OBJ/FBX/JSON • 1080p–8K • 3D Звук';
  refreshSdkCode();
}

document.querySelectorAll('#versionSwitch .ver-btn').forEach((btn) => {
  btn.addEventListener('click', () => applyEngineVersionUI(btn.dataset.ver));
});

document.querySelectorAll('#platformSwitch .ver-btn').forEach((btn) => {
  btn.addEventListener('click', () => applyPlatformLayout(btn.dataset.plat));
});

// Desktop PC Keyboard (WASD/QE + Space Impulse + 1..8 Material Hotkeys)
window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  engine.keysDown.add(e.code);
  if (e.code === 'Space') {
    e.preventDefault();
    engine.audio.ensureContext();
    if (!engine.hero.rigidBody.isKinematic) {
      engine.physics.triggerExplosion();
      engine.audio.playImpulseBlast3D(0, 0, 0);
    } else {
      engine.spinVelY += 7.0;
      engine.spinVelX -= 2.5;
    }
  } else if (e.code >= 'Digit1' && e.code <= 'Digit8') {
    const mIdx = Number(e.code.slice(5)) - 1;
    const chip = document.querySelector(`#matGrid .chip[data-mat="${mIdx}"]`);
    if (chip) chip.click();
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
  engine.audio.ensureContext();
  if (!engine.hero.rigidBody.isKinematic) {
    engine.physics.triggerExplosion();
    engine.audio.playImpulseBlast3D(0, 0, 0);
  } else {
    engine.spinVelY += 7.0;
    engine.spinVelX -= 2.5;
  }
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
  engine.touchMode = engine.touchMode === 'object' ? 'camera' : 'object';
  btnTouchMode.textContent = engine.touchMode === 'object' ? 'Курсор: Объект' : 'Курсор: Камера';
});

document.getElementById('btnResetTransform').addEventListener('click', () => {
  engine.resetHeroToCenter();
  engine.camera.yaw = 0.48;
  engine.camera.pitch = 0.34;
  engine.camera.distance = engine.worldMap.currentMap === 0 ? 4.15 : 6.8;
});

const rngScale = document.getElementById('rngScale');
const valScale = document.getElementById('valScale');
rngScale.addEventListener('input', () => {
  const s = Number(rngScale.value) / 100;
  valScale.textContent = s.toFixed(2) + 'x';
  engine.setHeroScale(s);
});

// Material Selector & 1080p-8K Textures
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

function updateTexReadout() {
  const tm = engine.textureManager;
  if (tm.currentPresetId === 0) {
    document.getElementById('texStatusBox').textContent =
      `Текстуры: процедурный PBR шейдер | Макс. GPU лимит: ${tm.maxGpuTexSize}px | Aniso: ${tm.maxAnisotropy}×`;
  } else {
    const srcLabel = tm.customImageName ? `Файл: ${tm.customImageName}` : `GPU PBR Пресет #${tm.currentPresetId}`;
    document.getElementById('texStatusBox').textContent =
      `${srcLabel}\nАктивное GPU разрешение: ${tm.allocatedW}×${tm.allocatedH} (${tm.currentTierId.toUpperCase()})\nПамять мип-пирамиды: ${tm.vramMegabytes} МБ VRAM | Фильтрация: Aniso ${Math.min(16, tm.maxAnisotropy)}×`;
  }
  refreshSdkCode();
}

document.querySelectorAll('#texResGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#texResGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    engine.textureManager.setResolutionTier(btn.dataset.texres);
    updateTexReadout();
  });
});

document.querySelectorAll('#texPresetGrid .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#texPresetGrid .chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    engine.textureManager.setTexturePreset(Number(btn.dataset.texp));
    updateTexReadout();
  });
});

document.getElementById('fileTexInput').addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  document.querySelectorAll('#texPresetGrid .chip').forEach((b) => b.classList.remove('active'));
  engine.textureManager.loadCustomImageFile(file, () => updateTexReadout());
});
updateTexReadout();

// Maps & Background Traffic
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
    engine.setTrafficLoadLevel(Number(btn.dataset.traffic));
  });
});

// Physics & FluxPhys™ Controls
const btnGravity = document.getElementById('btnGravity');
const btnWater = document.getElementById('btnWater');
const btnQuickWater = document.getElementById('btnQuickWater');

function syncGravityUI() {
  btnGravity.classList.toggle('active', engine.physics.gravityEnabled);
  btnGravity.textContent = engine.physics.gravityEnabled ? 'Гравитация: ВКЛ' : 'Гравитация: ВЫКЛ';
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
document.getElementById('btnExplosion').addEventListener('click', () => {
  engine.audio.ensureContext();
  if (!engine.physics.gravityEnabled) {
    engine.setGravity(true);
    syncGravityUI();
  }
  engine.physics.triggerExplosion();
  engine.audio.playImpulseBlast3D(0, 0, 0);
});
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

// AstraSR™ (DLSS), ChronoFrame™ (FrameGen) & Graphics Optimization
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
  const srMode = engine.astraSR.mode;
  const fgMult = engine.chronoFrame.getMultiplier(ver);
  const texTier = engine.textureManager.currentTierId.toUpperCase();
  const modelName = engine.loadedModelInfo ? engine.loadedModelInfo.name : 'hero_mech.fbx';

  if (lang === 'cpp') {
    return `// AstraForge 3D Engine — C++17 SDK (engine/cpp/include/astraforge/AstraForge.hpp)
#include "astraforge/AstraForge.hpp"

int main() {
    af::EngineConfig cfg;
    cfg.version      = "${ver}";                 // Выбор ядра: "2.1.0" или "3.0.0"
    cfg.platform     = af::Platform::${engine.platformMode === 'mobile' ? 'Mobile' : 'DesktopPC'};
    cfg.astraSRMode  = ${srMode};                       // AstraSR™ (аналог DLSS)
    cfg.chronoFrames = ${fgMult};                       // ChronoFrame™ ${fgMult}x генерация кадров
    cfg.textureTier  = af::TexTier::Tex_${texTier};     // Поддержка 1080p / 2K / 4K / 8K

    af::AstraEngine engine(cfg);
    engine.loadMap(${mapIdx});                          // ${MAP_NAMES[mapIdx]} (72x72 м)
    auto model = engine.loadModel("${modelName}"); // .OBJ, .FBX, .JSON + анимации
    engine.audio().enableSpatialHRTF(true);      // Реалистичный 3D-звук EchoWave™
    engine.fluxPhysics().step(1.0f / 60.0f);     // Кастомная лёгкая физика FluxPhys™
    return 0;
}`;
  }
  if (lang === 'c') {
    return `/* AstraForge 3D Engine — ANSI C99 SDK (engine/c/astraforge_c.h) */
#include "astraforge_c.h"

int main(void) {
    af_engine_t* eng = af_engine_create("${ver}", AF_PLATFORM_${engine.platformMode === 'mobile' ? 'MOBILE' : 'PC'});
    af_set_astrasr_dlss(eng, ${srMode});                 /* Аналог DLSS */
    af_set_chrono_framegen(eng, ${fgMult});              /* Генерация кадров ${fgMult}x */
    af_texture_set_tier(eng, "${texTier}");              /* 1080P .. 8K */
    af_model_load(eng, "${modelName}");          /* OBJ / FBX / JSON + Anim */
    af_audio_init_3d(eng, 44100, 1);             /* Реалистичный 3D звук */
    af_flux_physics_step(eng, 0.0166f);          /* Лёгкая физика FluxPhys™ */
    af_engine_destroy(eng);
    return 0;
}`;
  }
  if (lang === 'csharp') {
    return `// AstraForge 3D Engine — C# SDK (.NET 8 / Unity) (engine/csharp/AstraForgeEngine.cs)
using AstraForge;

var engine = new AstraEngine(version: "${ver}", platform: PlatformMode.${engine.platformMode === 'mobile' ? 'Mobile' : 'DesktopPC'});
engine.AstraSR.QualityMode = ${srMode};                  // Аналог DLSS
engine.ChronoFrame.Multiplier = ${fgMult};               // Генерация кадров ${fgMult}x
engine.Textures.SetResolution("${texTier}");             // Текстуры 1080p–8K
engine.LoadMap(${mapIdx});                              // ${MAP_NAMES[mapIdx]}
var hero = engine.LoadModel("${modelName}");     // Поддержка .OBJ, .FBX, .JSON
hero.Animation.Play(mode: ${engine.animController.mode}, speed: ${engine.animController.speed.toFixed(1)}f);
engine.FluxPhysics.Step(1f / 60f);               // Многопараметрическая FluxPhys™`;
  }
  if (lang === 'python') {
    return `# AstraForge 3D Engine — Python 3 SDK (engine/python/astraforge/core.py)
from astraforge import AstraEngine

eng = AstraEngine(version="${ver}", platform="${engine.platformMode}")
eng.enable_astrasr(mode=${srMode})                       # Аналог DLSS
eng.enable_chronoframe(multiplier=${fgMult})             # Генерация кадров ${fgMult}x
eng.set_texture_resolution("${texTier}")                 # 1080P / 2K / 4K / 8K
eng.load_map(${mapIdx})                                  # ${MAP_NAMES[mapIdx]}
mesh = eng.load_model("${modelName}")            # .obj / .fbx / .json + анимации
eng.flux_physics.step(dt=1/60)                   # Лёгкая реалистичная физика FluxPhys™
eng.audio.render_3d_impact_wav("impact_3d.wav", joules=12.5)`;
  }
  if (lang === 'html') {
    return `<!-- AstraForge 3D Engine — HTML5 / WebGL2 Unified SDK -->
<canvas id="viewport" style="width:100vw;height:100vh"></canvas>
<script type="module">
  import { AstraForgeEngine } from './engine/web/index.js';
  const engine = new AstraForgeEngine(document.getElementById('viewport'));
  engine.setEngineVersion('${ver}');             // '2.1.0' или '3.0.0'
  engine.setPlatformMode('${engine.platformMode}');
  engine.astraSR.setMode(${srMode});                     // Аналог DLSS
  engine.chronoFrame.setMode(${engine.chronoFrame.mode});                 // Генерация кадров
  engine.textureManager.setResolutionTier('${engine.textureManager.currentTierId}'); // 1080p..8k
  engine.loadMap(${mapIdx});
</script>`;
  }
  return `// AstraForge 3D Engine — Java SDK (Android OpenGL ES 3.0 & Desktop)
import com.astraforge.engine.core.AstraEngine;
import com.astraforge.engine.sandbox.AstraTestSandboxView;

AstraEngine engine = new AstraEngine();
engine.setEngineVersion("${ver}");               // Выбор версии 2.1.0 или 3.0.0
engine.astraSRTech.setMode(${srMode});                   // AstraSR™ (аналог DLSS)
engine.chronoFrameTech.setMultiplier(${fgMult});         // Генерация кадров ${fgMult}x
engine.textureManager.setResolutionTier("${texTier}");   // Текстуры 1080p..8K
engine.loadMap(${mapIdx});                               // ${MAP_NAMES[mapIdx]}
engine.audioEngine.setSpatialAudioEnabled(true); // Реалистичный 3D-звук EchoWave™`;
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

refreshSdkCode();

// Main Real-Time Engine Loop & Live Telemetry
let lastT = performance.now();
let uiTimer = 0;

function loop(now) {
  const dt = Math.min((now - lastT) / 1000, 0.05);
  lastT = now;

  engine.step(dt);

  uiTimer += dt;
  if (uiTimer >= 0.25) {
    uiTimer = 0;
    const p = engine.profiler;
    const baseFps = Math.round(p.fps);
    const mult = engine.chronoFrame.getMultiplier(engine.engineVersion);
    const genFps = baseFps * mult;

    const fpsEl = document.getElementById('fpsBadge');
    fpsEl.textContent = `${baseFps} FPS (${p.frameMs.toFixed(1)} мс)`;

    const fgEl = document.getElementById('fgBadge');
    if (engine.engineVersion === '3.0.0' && mult > 1) {
      fgEl.textContent = `ChronoFrame™: ${genFps} FPS (${mult}×)`;
      fgEl.style.opacity = '1';
    } else {
      fgEl.textContent = `Кадры: 1× (Натив)`;
      fgEl.style.opacity = '0.65';
    }

    const srCfg = engine.astraSR.getActiveConfig(engine.engineVersion);
    document.getElementById('srBadge').textContent =
      engine.engineVersion === '3.0.0'
        ? `AstraSR: ${Math.round(srCfg.scale * 100)}% (-${Math.round(engine.hyperOpt.savedPixelPct)}% GPU)`
        : `HyperOpt v2.1: -${Math.round(engine.hyperOpt.savedPixelPct)}% GPU`;

    document.getElementById('physBadge').textContent =
      `${engine.physics.fluxPhysEnabled ? 'FluxPhys™' : 'Phys v2.1'}: ${p.physicsMs.toFixed(2)} мс`;

    document.getElementById('texBadge').textContent =
      engine.engineVersion === '3.0.0'
        ? `Текстуры: ${engine.textureManager.currentTierId.toUpperCase()}`
        : `Ядро: v2.1.0`;

    document.getElementById('HierarchyReadout').textContent =
      `Ядро: v${engine.engineVersion} | Платформа: ${engine.platformMode.toUpperCase()} | Карта: ${MAP_NAMES[engine.worldMap.currentMap]}\n` +
      `Физ. движок: ${engine.physics.fluxPhysEnabled ? 'FluxPhys™ (Cd+Magnus+Gyro+Stiction)' : 'Classic v2.1'} (${p.physicsMs.toFixed(2)} мс)\n` +
      `Аэро-сопр.: ${engine.physics.lastAeroDragForceN.toFixed(2)} Н | Магнус: ${engine.physics.lastMagnusForceN.toFixed(2)} Н | Удар: ${engine.physics.lastImpactJoules.toFixed(1)} Дж\n` +
      `Тел: ${engine.getDynamicSpawnCount() + 1} | Трафик: ${engine.trafficManager.actors.length} | Отсечено Frustum: ${engine.hyperOpt.culledObjects}\n` +
      `FBO: ${p.renderW}×${p.renderH} → ${canvas.width}×${canvas.height} | Draw Calls: ${p.drawCalls} | Треуг.: ${p.triangles.toLocaleString('ru-RU')}`;
  }

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
