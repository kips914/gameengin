// The editor is the source of truth for preset parameters in scene exports.
import {MATERIAL_PRESETS} from '../engine/web/renderer/materials.js';
process.stdout.write(JSON.stringify(MATERIAL_PRESETS.map(({albedo,metallic,roughness,transmission,ior,clearcoat,emissive,patternType})=>({albedo,metallic,roughness,transmission,ior,clearcoat,emissive,patternType}))));
