/**
 * AstraForge 3D Unified Engine — Built-in Embeddable Sandbox (v2.1.0 ⇄ v3.0.0+)
 * Mounts the Unified Engine into any DOM element or selector with 1 line of code:
 *   import { mountAstraSandbox } from './engine/web/index.js';
 *   mountAstraSandbox('#viewport');
 */
import { AstraForgeEngine, MAP_NAMES, NEUTRAL_WATER_MASS_KG } from '../index.js';

export function mountAstraSandbox(containerOrSelector) {
  const container = typeof containerOrSelector === 'string'
    ? document.querySelector(containerOrSelector)
    : containerOrSelector;
  container.style.position = 'relative';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100%;height:100%;display:block;touch-action:none;';
  container.appendChild(canvas);

  const engine = new AstraForgeEngine(canvas);

  const bar = document.createElement('div');
  bar.style.cssText = 'position:absolute;bottom:12px;left:12px;right:12px;display:flex;gap:6px;flex-wrap:nowrap;overflow-x:auto;padding:9px 10px;border-radius:14px;background:rgba(13,19,34,0.92);border:1px solid rgba(56,189,248,0.45);font-family:sans-serif;';
  const mkBtn = (txt, fn) => {
    const b = document.createElement('button');
    b.textContent = txt;
    b.style.cssText = 'padding:7px 11px;border-radius:8px;border:1px solid #38bdf8;background:#0e7490;color:#fff;font-size:12px;cursor:pointer;white-space:nowrap;flex-shrink:0;';
    b.onclick = () => { engine.audio.ensureContext(); fn(b); };
    bar.appendChild(b);
    return b;
  };

  let expIdx = 0;
  mkBtn('⚡ DLSS 1.5', (b) => {
    const nextGen = engine.astraSR.generation === 15 ? 20 : 15;
    engine.astraSR.setGeneration(nextGen);
    b.textContent = nextGen === 15 ? '⚡ DLSS 1.5' : '💎 DLSS 2.0';
  });
  mkBtn('Ядро: v3.0.0', (b) => {
    const next = engine.engineVersion === '3.0.0' ? '2.1.0' : '3.0.0';
    engine.setEngineVersion(next);
    b.textContent = `Ядро: v${next}`;
  });
  mkBtn('🎯 В центр', () => engine.resetHeroToCenter());
  mkBtn('🪞 Зеркало', () => engine.setHeroMaterial(0));
  mkBtn('💎 Стекло (Прозр.)', () => engine.setHeroMaterial(1));
  mkBtn('💥 Взрыв!', () => {
    engine.triggerRealisticExplosion(expIdx % 4);
    expIdx++;
  });
  MAP_NAMES.forEach((m, idx) => mkBtn(m, () => engine.loadMap(idx)));
  mkBtn('🌋 8K Лава', () => { engine.textureManager.setResolutionTier('8k'); engine.textureManager.setTexturePreset(6); });
  mkBtn('Вода 3D', () => { engine.setGravity(true); engine.physics.buoyancyEnabled = !engine.physics.buoyancyEnabled; });
  mkBtn('+10 тел FluxPhys™', () => engine.spawnDynamicBodies(10));
  container.appendChild(bar);

  let prev = performance.now();
  const loop = (now) => {
    const dt = Math.min(0.1, Math.max(0.001, (now - prev) / 1000));
    prev = now;
    engine.step(dt);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  return { engine, NEUTRAL_WATER_MASS_KG };
}
