namespace AstraForge.Engine.AAV
{
    /// <summary>
    /// Per-frame diagnostics reported by AAV (ТЗ §10). All values are filled by the
    /// GL renderer each frame; the headless engine only reads them.
    /// </summary>
    public class AavStatistics
    {
        public int inputWidth, inputHeight;     // internal render target resolution
        public int outputWidth, outputHeight;   // final on-screen resolution
        public float scaleFactor;               // input / output
        public float reconstructMs;             // CPU-measured spatial reconstruction time
        public float temporalMs;                // CPU-measured temporal accumulation time
        public float totalMs;                  // full AAV post chain time
        public long memoryBytes;               // estimated GPU memory used by AAV targets
        public string activeMode = "Disabled"; // "Spatial" / "Temporal" / "Neural (fallback)" / ...
        public float fps;
        public int drawCalls;                  // AAV post-chain draw calls
        public int historyResets;              // how many times history was cleared (camera cuts / resize)

        public void Reset()
        {
            inputWidth = inputHeight = outputWidth = outputHeight = 0;
            scaleFactor = 0;
            reconstructMs = temporalMs = totalMs = 0;
            memoryBytes = 0;
            activeMode = "Disabled";
            fps = 0;
            drawCalls = 0;
            historyResets = 0;
        }
    }
}
