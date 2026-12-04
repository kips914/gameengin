// Native scene primitives use the same highest-detail geometry as Web.
import {createBeveledCubeData,createSphereData,createCylinderData,createTorusData,createCapsuleData,createConeData} from '../engine/web/renderer/meshFactory.js';
const factories=[()=>createBeveledCubeData(.62,3),()=>createSphereData(.68,48,32),()=>createCylinderData(.56,1.24,44),()=>createTorusData(.54,.22,48,26),()=>createCapsuleData(.45,.68,40,12),()=>createConeData(.64,1.30,44)];
let text='';for await(const chunk of process.stdin){text+=chunk;if(text.length>128)throw Error('Invalid primitive request');}
const shapes=JSON.parse(text);
if(!Array.isArray(shapes)||shapes.length>6||new Set(shapes).size!==shapes.length||shapes.some(n=>!Number.isInteger(n)||n<0||n>=6))throw Error('Invalid primitive request');
process.stdout.write(JSON.stringify(shapes.map(shape=>{const mesh=factories[shape]();return {shape,vertices:Array.from(mesh.vertices),indices:Array.from(mesh.indices)};})));
