using Xunit;
using AstraForge.Renderer;

namespace AstraForge.Tests
{
    /// <summary>Unit tests for AAV reprojection math and camera-cut detection (ТЗ §4).</summary>
    public class AavMotionTests
    {
        private static float[] Identity()
        {
            return new float[]
            {
                1, 0, 0, 0,
                0, 1, 0, 0,
                0, 0, 1, 0,
                0, 0, 0, 1
            };
        }

        private static float[] Translation(float tx, float ty, float tz)
        {
            return new float[]
            {
                1, 0, 0, 0,
                0, 1, 0, 0,
                0, 0, 1, 0,
                tx, ty, tz, 1
            };
        }

        [Fact]
        public void ReprojectUv_IdentityMatrices_MapsNdcToUv()
        {
            // With both VPs identity, an NDC point (0.3, 0.4) at mid-depth reprojects to UV (0.65, 0.70).
            AavMotion.ReprojectUv(0.3f, 0.4f, 0.5f, Identity(), Identity(), out float u, out float v);
            Assert.Equal(0.65f, u, 3);
            Assert.Equal(0.70f, v, 3);
        }

        [Fact]
        public void CameraCutDetected_IdentityNoJump_ReturnsFalse()
        {
            bool cut = AavMotion.CameraCutDetected(Identity(), Identity(), 0.30f);
            Assert.False(cut);
        }

        [Fact]
        public void CameraCutDetected_LargeTranslation_ReturnsTrue()
        {
            // A big previous-frame translation pushes the reprojected screen-center UV far outside [0,1].
            bool cut = AavMotion.CameraCutDetected(Identity(), Translation(10f, 0f, 0f), 0.30f);
            Assert.True(cut);
        }

        [Fact]
        public void CameraCutDetected_SmallTranslation_ReturnsFalse()
        {
            // A tiny translation keeps the reprojected UV inside the tolerance band.
            bool cut = AavMotion.CameraCutDetected(Identity(), Translation(0.01f, 0f, 0f), 0.30f);
            Assert.False(cut);
        }
    }
}
