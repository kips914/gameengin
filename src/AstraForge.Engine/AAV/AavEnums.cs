namespace AstraForge.Engine.AAV
{
    /// <summary>
    /// Quality presets for AAV. Each preset maps to a default render scale and
    /// algorithm strength. Mirrors the profiles required by the AAV technical spec.
    /// </summary>
    public enum AavQualityPreset
    {
        Performance,   // 0.50x render scale
        Balanced,      // 0.67x render scale
        Quality,       // 0.85x render scale
        UltraQuality   // 1.00x render scale
    }

    /// <summary>Reconstruction mode (AAV Spatial v0.1 / Temporal v0.2 / Neural v0.3).</summary>
    public enum AavReconstructionMode
    {
        Spatial,   // edge-aware spatial upscale + adaptive sharpen
        Temporal,  // spatial + temporal accumulation (history reprojection)
        Neural     // neural backend (currently falls back to spatial/temporal until a model is loaded)
    }

    /// <summary>Anti-aliasing strategy used by AAV.</summary>
    public enum AavAntiAliasingMode
    {
        Off,
        Spatial,    // edge-aware spatial AA inside the reconstruction pass
        Temporal,   // temporal AA via history accumulation + subpixel jitter
        Adaptive    // temporal when temporal mode is active, spatial otherwise
    }

    /// <summary>
    /// Comparison mode used by the built-in AAV benchmark. Lets the same scene be
    /// rendered through each technique without restarting (ТЗ §10).
    /// </summary>
    public enum AavCompareMode
    {
        None,
        Native,        // 1.00x, no reconstruction
        HyperOptCas,   // existing HyperOpt + CAS path
        Spatial,
        Temporal,
        Neural
    }

    /// <summary>Device tier used by the adaptive profile selection (ТЗ §7).</summary>
    public enum AavDeviceTier
    {
        Desktop,
        LowEndMobile,
        MidRangeMobile,
        HighEndMobile
    }
}
