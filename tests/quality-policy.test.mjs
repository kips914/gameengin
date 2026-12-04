import assert from 'node:assert/strict';
import {HyperOptTech,AstraSRTech} from '../engine/web/tech/customTech.js';
import {Mat4} from '../engine/web/core/math3d.js';
const h=new HyperOptTech(),sr=new AstraSRTech();h.setEnabled(false);h.forceCulling=true;h.forceSleep=true;sr.setGeneration(15);
const engine={physics:{},camera:{vp:new Mat4(),distance:8},engineVersion:'3.0.0',astraSR:sr,profiler:{fps:8},platformMode:'mobile'};
sr.setMode(0);h.onUpdate(engine,1);assert.equal(h.getEffectiveScale(engine),1,'native mode remains native even at low FPS');
assert.equal(engine.physics.sleepOptimizationEnabled,true);assert.equal(h.isSphereInFrustum(0,0,0,.1),true);assert.equal(h.isSphereInFrustum(4,0,0,.1),false,'safe culling remains active without dynamic resolution');
sr.setMode(1);assert.equal(h.getEffectiveScale(engine),.75);sr.setMode(2);assert.equal(h.getEffectiveScale(engine),.60);
console.log('Editor quality choices and independent culling policy OK');
