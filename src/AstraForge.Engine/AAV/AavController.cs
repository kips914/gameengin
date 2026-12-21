namespace AstraForge.Engine.AAV
{
    /// <summary>
    /// Engine-side AAV settings and control surface (ТЗ §9).
    ///
    /// This object lives on the headless <see cref="AstraForgeEngine"/> and never touches
    /// OpenGL. The GL renderer (AstraForge.Renderer.AAV.AavCore) reads these fields every
    /// frame and writes back <see cref="stats"/>. The public API mirrors the requested
    /// <c>engine.aav.enable()</c> / <c>setQuality(...)</c> / <c>getStatistics()</c> calls.
    /// </summary>
    public class AavController
    {
        // ---- master switch ----
        public bool enabled = false;

        // ---- reconstruction ----
        public AavReconstructionMode mode = AavReconstructionMode.Spatial;
        public AavQualityPreset quality = AavQualityPreset.Balanced;
        public float renderScale = 0.67f;             // 0.50 / 0.58 / 0.67 / 0.75 / 0.85 / 1.00
        public float sharpness = 0.35f;               // 0..1 (adaptive sharpen amplitude)
        public AavAntiAliasingMode antiAliasing = AavAntiAliasingMode.Adaptive;
        public float temporalStability = 0.90f;       // base history weight for temporal mode
        public bool neuralEnabled = false;            // requires a loaded model (see AavNeural); off until then
        public bool casAfterReconstruction = true;    // CAS becomes a separate optional stage (ТЗ §3)
        public AavDeviceTier deviceTier = AavDeviceTier.Desktop;

        // ---- adaptive / mobile (ТЗ §7) ----
        public bool dynamicResolution = true;
        public float gpuBudgetMs = 8.0f;              // target frame budget for DRS
        public AavCompareMode compareMode = AavCompareMode.None;

        // ---- diagnostics ----
        public AavStatistics stats = new AavStatistics();
        public string lastError = "";

        // dynamic-resolution integrator state
        private float _drOffset = 0f;

        // ------------------------------------------------------------------
        // Public API (ТЗ §9)
        // ------------------------------------------------------------------
        public void Enable() { enabled = true; }
        public void Disable() { enabled = false; }

        public void SetQuality(string q)
        {
            switch ((q ?? "").ToLowerInvariant())
            {
                case "performance": quality = AavQualityPreset.Performance; break;
                case "quality":     quality = AavQualityPreset.Quality; break;
                case "ultra":       quality = AavQualityPreset.UltraQuality; break;
                case "balanced":
                default:            quality = AavQualityPreset.Balanced; break;
            }
            ApplyQualityPreset();
        }

        public void SetRenderScale(float s) { renderScale = Clamp(s, 0.50f, 1.00f); }
        public void SetSharpness(float s) { sharpness = Clamp(s, 0.0f, 1.0f); }

        public AavStatistics GetStatistics() { return stats; }

        // ------------------------------------------------------------------
        // Preset application & dynamic resolution
        // ------------------------------------------------------------------
        /// <summary>Apply scale / strength defaults for the current quality preset.</summary>
        public void ApplyQualityPreset()
        {
            switch (quality)
            {
                case AavQualityPreset.Performance:  renderScale = 0.50f; sharpness = 0.30f; temporalStability = 0.82f; break;
                case AavQualityPreset.Balanced:     renderScale = 0.67f; sharpness = 0.35f; temporalStability = 0.90f; break;
                case AavQualityPreset.Quality:      renderScale = 0.85f; sharpness = 0.40f; temporalStability = 0.94f; break;
                case AavQualityPreset.UltraQuality: renderScale = 1.00f; sharpness = 0.25f; temporalStability = 0.96f; break;
            }
            _drOffset = 0f;
        }

        /// <summary>
        /// Effective render scale including adaptive dynamic resolution (ТЗ §7).
        /// <paramref name="fps"/> is the measured frames-per-second this frame.
        /// </summary>
        public float EffectiveRenderScale(float fps)
        {
            if (compareMode == AavCompareMode.Native) return 1.0f;
            if (!dynamicResolution) return renderScale;

            float target = (deviceTier == AavDeviceTier.Desktop) ? 120f : 60f;
            float lo = 0.50f, hi = 1.00f;

            // gentle integrator nudges the scale toward the target frame rate
            if (fps > 0 && fps < target * 0.92f) _drOffset -= 0.02f;
            else if (fps > target * 1.02f) _drOffset += 0.01f;
            _drOffset = Clamp(_drOffset, lo - renderScale, hi - renderScale);

            return Clamp(renderScale + _drOffset, lo, hi);
        }

        /// <summary>Resolve the active reconstruction mode taking the compare mode into account.</summary>
        public AavReconstructionMode ActiveMode()
        {
            switch (compareMode)
            {
                case AavCompareMode.Spatial:  return AavReconstructionMode.Spatial;
                case AavCompareMode.Temporal: return AavReconstructionMode.Temporal;
                case AavCompareMode.Neural:   return AavReconstructionMode.Neural;
                default:                      return mode;
            }
        }

        public static float Clamp(float v, float a, float b) => v < a ? a : (v > b ? b : v);
    }
}
