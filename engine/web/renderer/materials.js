/**
 * AstraForge 3D Unified Engine — Photorealistic PBR, Optical Glass & Mirror Material Library (v3.1)
 *  - Mirror: 100% crisp chrome reflection of Floor/Water/Sky Clouds/Buildings/Explosions/Objects
 *  - Crystal Glass / Diamond / Emerald Glass: True See-Through Screen-Space Refraction + Chromatic Dispersion!
 *  - Non-mirror materials (Brushed Gold, Satin Ruby, Marble, Matte Ceramic, Carbon-Neon, Hologram)
 *    preserve energy-conserving roughness & procedural micro-normals.
 */

export const PATTERNS = {
  SOLID: 0,
  CHECKER_FLOOR: 1,
  MARBLE: 2,
  BRUSHED_METAL: 3,
  IRIDESCENT: 4,
  CARBON_GRID: 5,
  GRASS_PATH: 6,
  CITY_ROAD: 7,
  BUILDING_WINDOWS: 8,
  CYBER_WINDOWS: 9,
  MATTE_CERAMIC: 10
};

export const MATERIAL_PRESETS = [
  {
    key: 'mirror',
    name: 'Зеркало (Хром)',
    albedo: [0.98, 0.99, 1.00],
    metallic: 1.0,
    roughness: 0.012,
    transmission: 0.0,
    ior: 1.5,
    clearcoat: 0.55,
    emissive: [0, 0, 0],
    patternType: PATTERNS.SOLID
  },
  {
    key: 'glass',
    name: 'Стекло (Прозр.)',
    albedo: [0.88, 0.97, 1.00],
    metallic: 0.0,
    roughness: 0.018,
    transmission: 0.96,
    ior: 1.52,
    clearcoat: 0.65,
    emissive: [0, 0, 0],
    patternType: PATTERNS.SOLID
  },
  {
    key: 'diamond',
    name: 'Алмаз (Призма)',
    albedo: [0.95, 0.98, 1.00],
    metallic: 0.0,
    roughness: 0.012,
    transmission: 0.98,
    ior: 2.42,
    clearcoat: 0.90,
    emissive: [0, 0, 0],
    patternType: PATTERNS.SOLID
  },
  {
    key: 'emerald_glass',
    name: 'Изумруд (Стекло)',
    albedo: [0.18, 0.92, 0.56],
    metallic: 0.0,
    roughness: 0.025,
    transmission: 0.94,
    ior: 1.62,
    clearcoat: 0.60,
    emissive: [0, 0, 0],
    patternType: PATTERNS.SOLID
  },
  {
    key: 'gold',
    name: 'Золото (Шлиф.)',
    albedo: [1.00, 0.73, 0.22],
    metallic: 1.0,
    roughness: 0.30,
    transmission: 0.0,
    ior: 1.5,
    clearcoat: 0.12,
    emissive: [0, 0, 0],
    patternType: PATTERNS.BRUSHED_METAL
  },
  {
    key: 'ruby',
    name: 'Рубин (Сатин)',
    albedo: [0.85, 0.06, 0.18],
    metallic: 0.38,
    roughness: 0.42,
    transmission: 0.0,
    ior: 1.5,
    clearcoat: 0.35,
    emissive: [0, 0, 0],
    patternType: PATTERNS.SOLID
  },
  {
    key: 'marble',
    name: 'Мрамор',
    albedo: [0.93, 0.91, 0.87],
    metallic: 0.0,
    roughness: 0.56,
    transmission: 0.0,
    ior: 1.5,
    clearcoat: 0.08,
    emissive: [0, 0, 0],
    patternType: PATTERNS.MARBLE
  },
  {
    key: 'ceramic',
    name: 'Керамика (Мат)',
    albedo: [0.16, 0.48, 0.86],
    metallic: 0.0,
    roughness: 0.80,
    transmission: 0.0,
    ior: 1.5,
    clearcoat: 0.0,
    emissive: [0, 0, 0],
    patternType: PATTERNS.MATTE_CERAMIC
  },
  {
    key: 'neon',
    name: 'Карбон-Неон',
    albedo: [0.06, 0.08, 0.11],
    metallic: 0.12,
    roughness: 0.76,
    transmission: 0.0,
    ior: 1.5,
    clearcoat: 0.0,
    emissive: [0, 0, 0],
    patternType: PATTERNS.CARBON_GRID
  },
  {
    key: 'hologram',
    name: 'Голограмма',
    albedo: [0.20, 0.82, 1.00],
    metallic: 0.22,
    roughness: 0.44,
    transmission: 0.0,
    ior: 1.5,
    clearcoat: 0.0,
    emissive: [0, 0, 0],
    patternType: PATTERNS.IRIDESCENT
  }
];

export function cloneMaterial(preset) {
  return {
    key: preset.key,
    name: preset.name,
    albedo: [...preset.albedo],
    metallic: preset.metallic,
    roughness: preset.roughness,
    transmission: preset.transmission,
    ior: preset.ior,
    clearcoat: preset.clearcoat,
    emissive: [...preset.emissive],
    patternType: preset.patternType
  };
}
