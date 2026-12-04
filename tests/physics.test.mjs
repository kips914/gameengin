import assert from 'node:assert/strict';
import {PhysicsWorld,RigidBody} from '../engine/web/physics/physicsWorld.js';
import {Vec3} from '../engine/web/core/math3d.js';
function mockBody(){return {aabbMinX:-1,aabbMaxX:1,aabbMinY:-1,aabbMaxY:1,aabbMinZ:-1,aabbMaxZ:1,invMass:1,isSleeping:false};}
{
 const w=new PhysicsWorld();w.bodies=Array.from({length:70},mockBody);let calls=0;w._solveShapePair=()=>calls++;
 w._solveDynamicGridBroadphase(70);assert.equal(calls,70*69/2,'every pair must be solved once, including bodies beyond 64');
}
{
 const w=new PhysicsWorld();w.bodies=Array.from({length:5},()=>({...mockBody(),aabbMinX:-20,aabbMaxX:20,aabbMinZ:-20,aabbMaxZ:20}));let calls=0;w._solveShapePair=()=>calls++;
 w._solveDynamicGridBroadphase(5);assert.equal(calls,10);assert.ok(w._nodeBodyIdx.length>=1280,'grid grows without dropping bodies');
}
{
 const w=new PhysicsWorld();w.fluxPhysEnabled=true;w.airDensity=0;w.sleepOptimizationEnabled=false;w.floorY=-100;
 const b=new RigidBody(1,1,2,1);b.linearDamping=0;b.angularDamping=0;b.position.y=5;w.bodies=[b];
 b.applyForce(new Vec3(20,0,0));w.step(0.02,0.02);
 assert.ok(Math.abs(b.linearVelocity.x-0.2)<1e-6,'force should apply throughout both substeps');
 assert.equal(b.forceAccum.x,0);w.step(-1,0);assert.ok(Number.isFinite(b.position.x));
}
function simulate(dt,n){const w=new PhysicsWorld();w.gravityEnabled=true;w.airDensity=0;w.sleepOptimizationEnabled=false;w.floorY=-1000;const b=new RigidBody(1,1,1,1);b.linearDamping=0;b.position.y=10;w.bodies=[b];for(let i=1;i<=n;i++)w.advance(dt,i*dt);return b.position.y;}
assert.ok(Math.abs(simulate(1/60,60)-simulate(1/30,30))<1e-6,'fixed timestep should match across frame rates');
console.log('Physics fixed step / broadphase / force handling OK');
{
 const w=new PhysicsWorld(), a=new RigidBody(1,1,1,1), b=new RigidBody(2,1,1,1);
 a.position.set(0,0,0);b.position.set(1.2,0,0);a.linearVelocity.set(2,1,0);b.linearVelocity.set(-1,0,0);
 a.restitution=b.restitution=0;a.dynamicFriction=b.dynamicFriction=0.8;a.updateAxesAndAABB();b.updateAxesAndAABB();
 const momentumBefore=a.linearVelocity.x+b.linearVelocity.x;w._solveShapePair(a,b);
 assert.ok(Math.abs(a.linearVelocity.x+b.linearVelocity.x-momentumBefore)<1e-9,'collision conserves linear momentum');
 assert.ok(b.linearVelocity.y>0,'tangential contact transfers momentum through friction');
 assert.ok(Math.abs(a.angularVelocity.z)>0 || Math.abs(b.angularVelocity.z)>0,'friction creates spin');
}
{ const world=new PhysicsWorld();world.fixedStep=0.1;assert.throws(()=>world.advance(0.2,0.2),/timestep/); }
{
 const w=new PhysicsWorld(), a=new RigidBody(1,1,1,1), b=new RigidBody(2,1,1,1);
 b.setKinematic(true);a.position.set(0,0,0);b.position.set(0,1.35,0);a.sleepTimer=0.5;
 a.updateAxesAndAABB();b.updateAxesAndAABB();w._solveShapePair(a,b);
 assert.equal(a.sleepTimer,0.5,'resting contacts do not reset the sleep timer');
 a.isSleeping=true;a.sleepTimer=1;w._solveShapePair(a,b);assert.equal(a.isSleeping,true,'minor static overlap does not wake sleeper');
 b.position.y=1.1;b.updateAxesAndAABB();w._solveShapePair(a,b);assert.equal(a.isSleeping,false,'large new overlap wakes sleeper');
}
{
 const w=new PhysicsWorld(), b=new RigidBody(1,1,1,1);w.arenaBounds=5;w.floorY=-100;
 b.position.set(6,0,0);b.updateAxesAndAABB();w._solveFloorAndWalls(b,1/60);
 assert.ok(Math.abs(b.aabbMaxX-5)<1e-6,'AABB reflects arena wall correction');
}
{
 const w=new PhysicsWorld();w.gravityEnabled=true;w.airDensity=0;w.floorY=-100;
 const a=new RigidBody(1,1,1,1),b=new RigidBody(2,1,1,1);a.position.set(0,2,0);b.position.set(0,0,0);a.restitution=b.restitution=0;b.setKinematic(true);a.updateAxesAndAABB();b.updateAxesAndAABB();w.bodies=[a,b];
 for(let i=0;i<240;i++)w.advance(1/60,i/60);
 assert.equal(a.isSleeping,true,'resting body above a static body should eventually sleep');
}
