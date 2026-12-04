// Run from a browser module or with Node.js (engine/web/package.json enables ESM).
import { SceneProject, newProject, createObject } from '../engine/web/editor/sceneProject.js';

const scene = new SceneProject(newProject('Пример сцены'));
scene.add(createObject('cube_1', 'Стеклянный куб', 0, 1));
scene.setTransform('cube_1', { position: [0, 0.5, 0], rotation: [0, 30, 0], scale: [1, 1, 1] });
scene.duplicate('cube_1', 'cube_2');
scene.update('cube_2', { material: 4, position: [2, 0.5, 0] });
scene.setEnvironment({ map: 2, sunAzimuth: 50, sunElevation: 35 });
console.log(scene.serialize()); // Save as JSON, then open in the visual editor.
