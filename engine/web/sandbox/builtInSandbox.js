/**
 * AstraForge 3D Mobile Engine — Built-in Web Test Sandbox (v2.0)
 * Allows mounting the complete engine test app into any DOM container with 1 line of code:
 *   import { mountAstraSandbox } from './engine/web/sandbox/builtInSandbox.js';
 *   mountAstraSandbox(document.body);
 */
import { AstraForgeEngine, MAP_NAMES, NEUTRAL_WATER_MASS_KG } from '../index.js';

export function mountAstraSandbox(container) {
  container.style.position = 'relative';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100%;height:100%;display:block;touch-action:none;';
  container.appendChild(canvas);

  const engine = new AstraForgeEngine(canvas);

  const bar = document.createElement('div');
  bar.style.cssText = 'position:absolute;bottom:12px;left:12px;right:12px;display:flex;gap:6px;flex-wrap:wrap;padding:10px;border-radius:14px;background:rgba(13,19,34,0.88);border:1px solid rgba(56,189,248,0.4);font-family:sans-serif;';
  const mkBtn = (txt, fn) => {
    const b = document.createElement('button');
    b.textContent = txt;
    b.style.cssText = 'padding:7px 11px;border-radius:8px;border:1px solid #38bdf8;background:#0e7490;color:#fff;font-size:12px;cursor:pointer;';
    b.onclick = fn;
    bar.appendChild(b);
    return b;
  };

  mkBtn('🎯 В центр', () => engine.resetHeroToCenter());
  MAP_NAMES.forEach((m, idx) => mkBtn(m, () => engine.loadMap(idx)));
  mkBtn('Вода 3D', () => { engine.setGravity(true); engine.physics.buoyancyEnabled = !engine.physics.buoyancyEnabled; });
  mkBtn('Вес 1.5кг (Плавает)', () => engine.setHeroWeightKg(1.5));
  mkBtn('Вес 18кг (Тонет!)', () => engine.setHeroWeightKg(18.0));
  mkBtn('+10 тел', () => engine.spawnDynamicBodies(10));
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
