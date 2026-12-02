/**
 * Пример использования AstraForge 3D Mobile Engine v2.0 (Карты, 3D-Вода, Вес/Потопление, Массовая физика)
 */
import { AstraForgeEngine, MESH_TYPES, MAP_TYPES } from '../engine/web/index.js';

export function startPhysicsWaterCityDemo(canvasElement) {
  const engine = new AstraForgeEngine(canvasElement);

  // 1. Загружаем игровую 3D-карту с домами и деревьями (или MAP_TYPES.CITY для города!)
  engine.loadMap(MAP_TYPES.VILLAGE);

  // 2. Выбираем форму Тора с зеркальным материалом
  engine.setHeroShape(MESH_TYPES.TORUS);
  engine.setHeroMaterial(0); // Зеркало LiteRay™

  // 3. Включаем гравитацию и реалистичную 3D-воду с волнами Герстнера
  engine.setGravity(true);
  engine.physics.buoyancyEnabled = true;

  // 4. Задаём тяжёлый вес (16 кг > 5 кг вытесненной воды -> объект реалистично утонет на дно!)
  engine.setHeroWeightKg(16.0);

  // 5. Спавним 20 динамических объектов всех 6 форм одновременно (Spatial Hash Grid O(N) без лагов!)
  engine.spawnDynamicBodies(20);

  // В любой момент можно вернуть главный объект в середину сцены:
  // engine.resetHeroToCenter();

  let prev = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;
    engine.step(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return engine;
}
