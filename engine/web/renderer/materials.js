/**
 * AstraForge 3D Mobile Engine — PBR, LiteRay™ & Architectural Map Material Presets (v2.0)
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
  CYBER_WINDOWS: 9
};

export const MATERIAL_PRESETS = [
  {
    key: 'mirror',
    name: 'Зеркало',
    albedo: [0.97, 0.98, 1.00],
    metallic: 1.0,
    roughness: 0.015,
    transmission: 0.0,
    ior: 1.5,
    clearcoat: 1.0,
    emissive: [0, 0, 0],
    patternType: PATTERNS.SOLID
  },
  {
    key: 'gold',
    name: 'Золото',
    albedo: [1.00, 0.78, 0.32],
    metallic: 1.0,
    roughness: 0.11,
    transmission: 0.0,
    ior: 1.5,
    clearcoat: 0.2,
    emissive: [0, 0, 0],
    patternType: PATTERNS.BRUSHED_METAL
  },
  {
    key: 'glass',
    name: 'Стекло',
    albedo: [0.86, 0.96, 1.00],
    metallic: 0.0,
    roughness: 0.02,
    transmission: 0.92,
    ior: 1.52,
    clearcoat: 1.0,
    emissive: [0, 0, 0],
    patternType: PATTERNS.SOLID
  },
  {
    key: 'ruby',
    name: 'Рубин-Хром',
    albedo: [0.95, 0.14, 0.28],
    metallic: 0.92,
    roughness: 0.08,
    transmission: 0.0,
    ior: 1.5,
    clearcoat: 0.8,
    emissive: [0, 0, 0],
    patternType: PATTERNS.SOLID
  },
  {
    key: 'marble',
    name: 'Мрамор',
    albedo: [0.93, 0.92, 0.90],
    metallic: 0.02,
    roughness: 0.12,
    transmission: 0.0,
    ior: 1.5,
    clearcoat: 0.85,
    emissive: [0, 0, 0],
    patternType: PATTERNS.MARBLE
  },
  {
    key: 'ceramic',
    name: 'Керамика',
    albedo: [0.18, 0.56, 0.92],
    metallic: 0.0,
    roughness: 0.28,
    transmission: 0.0,
    ior: 1.5,
    clearcoat: 0.65,
    emissive: [0, 0, 0],
    patternType: PATTERNS.SOLID
  },
  {
    key: 'neon',
    name: 'Неон',
    albedo: [0.08, 0.95, 0.82],
    metallic: 0.35,
    roughness: 0.18,
    transmission: 0.0,
    ior: 1.5,
    clearcoat: 0.4,
    emissive: [0.15, 1.35, 1.15],
    patternType: PATTERNS.CARBON_GRID
  },
  {
    key: 'hologram',
    name: 'Голограмма',
    albedo: [0.82, 0.75, 1.00],
    metallic: 0.88,
    roughness: 0.06,
    transmission: 0.0,
    ior: 1.5,
    clearcoat: 0.9,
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
