using Xunit;
using AstraForge.Engine.AAV;

namespace AstraForge.Tests
{
    /// <summary>Unit tests for the engine-side AAV control surface (pure logic, no GL).</summary>
    public class AavControllerTests
    {
        [Theory]
        [InlineData("performance", 0.50f)]
        [InlineData("balanced", 0.67f)]
        [InlineData("quality", 0.85f)]
        [InlineData("ultra", 1.00f)]
        [InlineData("unknown-defaults-to-balanced", 0.67f)]
        public void SetQuality_AppliesPresetScale(string q, float expectedScale)
        {
            var c = new AavController();
            c.SetQuality(q);
            Assert.Equal(expectedScale, c.renderScale, 3);
        }

        [Fact]
        public void SetRenderScale_ClampsToValidRange()
        {
            var c = new AavController();
            c.SetRenderScale(2.0f);
            Assert.Equal(1.00f, c.renderScale, 3);
            c.SetRenderScale(0.10f);
            Assert.Equal(0.50f, c.renderScale, 3);
        }

        [Fact]
        public void SetSharpness_ClampsToZeroOne()
        {
            var c = new AavController();
            c.SetSharpness(5.0f);
            Assert.Equal(1.0f, c.sharpness, 3);
            c.SetSharpness(-1.0f);
            Assert.Equal(0.0f, c.sharpness, 3);
        }

        [Fact]
        public void EffectiveRenderScale_NativeCompare_ForcesFullScale()
        {
            var c = new AavController { renderScale = 0.5f };
            c.compareMode = AavCompareMode.Native;
            Assert.Equal(1.0f, c.EffectiveRenderScale(200f), 3);
        }

        [Fact]
        public void EffectiveRenderScale_DynamicDisabled_ReturnsBaseScale()
        {
            var c = new AavController { renderScale = 0.67f, dynamicResolution = false };
            Assert.Equal(0.67f, c.EffectiveRenderScale(10f), 3);
            Assert.Equal(0.67f, c.EffectiveRenderScale(240f), 3);
        }

        [Fact]
        public void EffectiveRenderScale_HighFps_NudgesScaleUpButStaysInRange()
        {
            var c = new AavController { renderScale = 0.67f, dynamicResolution = true, deviceTier = AavDeviceTier.Desktop };
            float s = c.EffectiveRenderScale(240f);
            Assert.InRange(s, 0.50f, 1.00f);
            Assert.True(s >= 0.67f, "high fps should not lower the scale");
        }

        [Fact]
        public void EffectiveRenderScale_LowFps_NudgesScaleDownButStaysInRange()
        {
            var c = new AavController { renderScale = 0.67f, dynamicResolution = true, deviceTier = AavDeviceTier.Desktop };
            float s = c.EffectiveRenderScale(10f);
            Assert.InRange(s, 0.50f, 1.00f);
            Assert.True(s <= 0.67f, "low fps should not raise the scale");
        }

        [Theory]
        [InlineData(AavCompareMode.Spatial, AavReconstructionMode.Spatial)]
        [InlineData(AavCompareMode.Temporal, AavReconstructionMode.Temporal)]
        [InlineData(AavCompareMode.Neural, AavReconstructionMode.Neural)]
        public void ActiveMode_CompareModeOverridesBaseMode(AavCompareMode cmp, AavReconstructionMode expected)
        {
            var c = new AavController { mode = AavReconstructionMode.Spatial, compareMode = cmp };
            Assert.Equal(expected, c.ActiveMode());
        }

        [Fact]
        public void ActiveMode_NoCompare_ReturnsBaseMode()
        {
            var c = new AavController { mode = AavReconstructionMode.Temporal, compareMode = AavCompareMode.None };
            Assert.Equal(AavReconstructionMode.Temporal, c.ActiveMode());
        }

        [Fact]
        public void EnableDisable_TogglesFlag()
        {
            var c = new AavController();
            Assert.False(c.enabled);
            c.Enable();
            Assert.True(c.enabled);
            c.Disable();
            Assert.False(c.enabled);
        }

        [Fact]
        public void GetStatistics_ReturnsLiveInstance()
        {
            var c = new AavController();
            Assert.NotNull(c.GetStatistics());
            c.stats.fps = 123f;
            Assert.Equal(123f, c.GetStatistics().fps, 3);
        }
    }
}
