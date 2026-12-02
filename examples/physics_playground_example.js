/**
 * Пример использования движка AstraForge 3D (WebGL2 / Гибридный мобильный SDK):
 * Создание сцены с зеркальным шаром, физикой гравитации, плавучестью и кастомным плагином.
 */
import { AstraForgeEngine, MESH_TYPES } from '../engine/web/index.js';

export function startCustomDemo(canvasElement) {
  const engine = new AstraForgeEngine(canvasElement);

  // 1. Выбираем зеркальный шар с минимальной трассировкой лучей LiteRay™
  engine.setHeroShape(MESH_TYPES.SPHERE);
  engine.setHeroMaterial(0); // 0 = Зеркало (Chrome Mirror)

  // 2. Включаем физику гравитации, воду (закон Архимеда) и спавним динамические тела
  engine.setGravity(true);
  engine.physics.buoyancyEnabled = true;
  engine.spawnDynamicBodies(4);

  // 3. Регистрируем собственную кастомную технологию через API CustomTechRegistry
  engine.registerCustomTech({
    id: 'dynamic-sun-cycle',
    name: 'DynamicDayCycle™',
    enabled: true,
    onUpdate(eng, dt) {
      if (!this.enabled) return;
      eng.sunAzimuthDeg = (eng.sunAzimuthDeg + dt * 12.0) % 360;
      eng.updateSun();
    },
    onApplyUniforms() {}
  });

  return engine;
}
