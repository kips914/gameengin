using System;
using System.Collections.Generic;

namespace AstraForge.Engine.ObjectModel
{
    /// <summary>
    /// Minimal runtime driver. Owns the game loop and invokes component lifecycle methods
    /// in the documented order (Awake -> OnEnable -> Start -> Fixed/Update/LateUpdate ->
    /// OnDisable -> OnDestroy). Stateless between frames apart from the fixed-step
    /// accumulator and the per-component "started" bookkeeping.
    /// </summary>
    public class Runtime
    {
        private Scene _scene;
        private List<Component> _all = new List<Component>();
        private HashSet<Component> _started = new HashSet<Component>();
        private float _fixedAccum = 0f;
        public float fixedStep = 1f / 60f;

        public Runtime(Scene scene) { _scene = scene; Collect(); }

        private void Collect()
        {
            _all.Clear();
            _started.Clear();
            _fixedAccum = 0f;
            foreach (var r in _scene.roots) Traverse(r);
        }

        private void Traverse(GameObject go)
        {
            foreach (var c in go.GetComponents()) _all.Add(c);
            foreach (var ch in go.children) Traverse(ch);
        }

        private bool IsActive(Component c) => c.enabled && c.GameObject.activeInHierarchy;

        public void EnterPlayMode()
        {
            Collect();
            foreach (var c in _all) c.Awake();
            foreach (var c in _all) if (IsActive(c)) c.OnEnable();
        }

        public void Step(float dt)
        {
            // FixedUpdate: fixed timestep, possibly several times per frame.
            _fixedAccum += dt;
            int guard = 0;
            while (_fixedAccum >= fixedStep && guard++ < 8)
            {
                foreach (var c in _all) if (IsActive(c)) c.FixedUpdate(fixedStep);
                _fixedAccum -= fixedStep;
            }

            // Start runs once, just before the first Update of an enabled component.
            foreach (var c in _all)
                if (IsActive(c) && !_started.Contains(c)) { c.Start(); _started.Add(c); }

            foreach (var c in _all) if (IsActive(c)) c.Update(dt);
            foreach (var c in _all) if (IsActive(c)) c.LateUpdate(dt);
        }

        public void ExitPlayMode()
        {
            foreach (var c in _all) if (IsActive(c)) c.OnDisable();
            foreach (var c in _all) c.OnDestroy();
            _started.Clear();
        }
    }
}
