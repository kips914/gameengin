using System;

namespace AstraForge.Renderer
{
    /// <summary>
    /// AAV Neural Reconstruction (ТЗ §6). Defines the <see cref="INeuralBackend"/> interface so the
    /// inference implementation can be swapped (ONNX Runtime Mobile, Vulkan, vendor SDK, ...). No
    /// implementation is tied to a single GPU vendor.
    ///
    /// IMPORTANT: per ТЗ §9 and §14.9, neural reconstruction is only *claimed* once a trained model
    /// and a working inference backend exist. This build ships a honest fallback that reports
    /// <see cref="INeuralBackend.IsAvailable"/> == false, so AAV never presents ordinary upscaling as
    /// a neural network. The integration point is ready for a real backend to be dropped in.
    /// </summary>
    public interface INeuralBackend
    {
        /// <summary>True only when a real model + inference backend is loaded and usable.</summary>
        bool IsAvailable { get; }
        /// <summary>Human-readable backend name (e.g. "ONNX Runtime Mobile", "Vulkan", or "None (fallback)").</summary>
        string BackendName { get; }
        /// <summary>Last error / status message (e.g. why a model failed to load).</summary>
        string LastError { get; }
        /// <summary>
        /// Attempt to load a trained model from <paramref name="path"/>. Returns false (and sets
        /// <see cref="LastError"/>) when no inference backend is available in this build — there is no
        /// fake success.
        /// </summary>
        bool LoadModel(string path);
    }

    /// <summary>
    /// Honest fallback backend: no neural model is available in this build, so AAV transparently
    /// uses the algorithmic spatial/temporal reconstruction instead.
    /// </summary>
    public class FallbackNeuralBackend : INeuralBackend
    {
        public bool IsAvailable => false;
        public string BackendName => "None (algorithmic fallback)";
        public string LastError { get; private set; } =
            "No neural inference backend compiled in this build. AAV uses spatial+temporal reconstruction.";

        public bool LoadModel(string path)
        {
            LastError = "LoadModel ignored: no ONNX/Vulkan backend available. Falling back to algorithmic reconstruction.";
            return false;
        }
    }
}
