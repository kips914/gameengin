/**
 * AstraForge 3D — Scripting API (v2.1)
 * Unity-like MonoBehaviour behaviour attached to an Entity3D.
 *
 * Lifecycle callbacks (all optional):
 *   onStart(engine, self)      — once, when the behaviour starts (Play mode)
 *   onUpdate(engine, self, dt) — every frame while enabled (Play mode)
 *   onDestroy(engine, self)    — when removed / scene cleared
 *
 * `self` is a ScriptContext exposing entity + convenience helpers so game code
 * never touches private engine internals.
 */
export class ScriptBehavior {
  constructor(name = 'Behavior') {
    this.name = name;
    this.enabled = true;
    this.started = false;
    this.entity = null;
    this._ctx = null;
  }
}

/** Lightweight wrapper handed to user scripts as `self`. */
export class ScriptContext {
  constructor(engine, behavior) {
    this.engine = engine;
    this.behavior = behavior;
    this.data = {}; // free-form per-behaviour state
  }
  get entity() { return this.behavior.entity; }
  get position() { return this.entity.position; }
  get rotation() { return this.entity.rotation; }
  get scale() { return this.entity.scale; }
  get rigidBody() { return this.entity.rigidBody; }

  setPosition(x, y, z) { this.engine.setSelectedTransformSafe(this.entity, { position: [x, y, z] }); }
  moveBy(dx, dy, dz) {
    const p = this.entity.position;
    this.engine.setSelectedTransformSafe(this.entity, { position: [p.x + dx, p.y + dy, p.z + dz] });
  }
  rotateY(radians) {
    this.engine._qYaw.setAxisAngle(0, 1, 0, radians);
    this.entity.rotation.mulLeft(this.engine._qYaw);
    this.entity.updateMatrix();
  }
  lookAt(targetVec) {
    const e = this.entity;
    const dx = targetVec.x - e.position.x, dz = targetVec.z - e.position.z;
    const yaw = Math.atan2(dx, dz);
    this.engine._qYaw.setAxisAngle(0, 1, 0, yaw);
    e.rotation.copyFrom(this.engine._qYaw);
    e.updateMatrix();
  }
  setDynamic(dynamic) { this.engine.setEntityDynamic(this.entity, !!dynamic); }
  applyImpulse(ix, iy, iz) {
    const rb = this.entity.rigidBody;
    if (!rb || rb.isKinematic) return;
    rb.wakeUp();
    rb.linearVelocity.x += ix / Math.max(0.2, rb.mass);
    rb.linearVelocity.y += iy / Math.max(0.2, rb.mass);
    rb.linearVelocity.z += iz / Math.max(0.2, rb.mass);
  }
  setEmissive(r, g, b) {
    const m = this.entity.material;
    if (m) m.emissive = [r, g, b];
  }
  destroy() { this.engine.removeEntity(this.entity.id); }
}

/** Registry of behaviours across entities; drives lifecycle from engine.step(). */
export class ScriptRuntime {
  constructor(engine) {
    this.engine = engine;
    this.behaviors = []; // ScriptBehavior[]
    this.errors = 0;
  }

  /** attach(entity, factoryOrObject) -> ScriptBehavior */
  add(entity, factory) {
    if (!entity) return null;
    let b;
    try {
      b = typeof factory === 'function' ? new factory() : factory;
    } catch (e) {
      console.error('[AstraForge.Script] bad behaviour factory:', e);
      return null;
    }
    if (!(b instanceof ScriptBehavior)) {
      // Duck-typed plain object support: { name, onStart, onUpdate, ... }
      const wrapped = new ScriptBehavior((b && b.name) || 'Behavior');
      Object.assign(wrapped, b);
      b = wrapped;
    }
    b.entity = entity;
    if (!entity.behaviors) entity.behaviors = [];
    entity.behaviors.push(b);
    b._ctx = new ScriptContext(this.engine, b);
    this.behaviors.push(b);
    return b;
  }

  removeForEntity(entityId) {
    this.behaviors = this.behaviors.filter((b) => !(b.entity && b.entity.id === entityId));
  }

  /** Detach a single behaviour instance. */
  remove(behavior) {
    const i = this.behaviors.indexOf(behavior);
    if (i < 0) return false;
    this.behaviors.splice(i, 1);
    if (behavior.entity && behavior.entity.behaviors) {
      const j = behavior.entity.behaviors.indexOf(behavior);
      if (j >= 0) behavior.entity.behaviors.splice(j, 1);
    }
    if (behavior.onDestroy) { try { behavior.onDestroy(this.engine, behavior._ctx); } catch (e) { this._err(e); } }
    return true;
  }

  /** Called by engine when entering play mode — restart all behaviours. */
  resetOnPlay() {
    for (const b of this.behaviors) {
      b.started = false;
      if (b._ctx) b._ctx.data = {};
    }
  }

  update(dt) {
    const eng = this.engine;
    if (!eng.playMode) return; // scripts only run in Play mode (Unity-like)
    for (const b of this.behaviors) {
      if (!b.enabled || !b.entity) continue;
      if (!b.started) {
        b.started = true;
        if (b.onStart) { try { b.onStart(eng, b._ctx); } catch (e) { this._err(e); } }
      }
      if (b.onUpdate) {
        try { b.onUpdate(eng, b._ctx, dt); } catch (e) { this._err(e); b.enabled = false; }
      }
    }
  }

  _err(e) {
    this.errors++;
    if (this.errors <= 5) console.error('[AstraForge.Script]', e);
  }
}
