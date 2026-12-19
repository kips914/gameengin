using AstraForge.Engine.Math;

namespace AstraForge.Engine.Scene
{
    /// <summary>Orbit camera. Port of the camera object used by engine/web/index.js.</summary>
    public class Camera
    {
        public float fov = 48f;
        public float yaw = 0.48f;
        public float pitch = 0.34f;
        public float distance = 4.15f;
        public Vec3 target = new Vec3(0, -0.05f, 0);
        public Vec3 position = new Vec3(0, 1.2f, 4.15f);
        public Mat4 view = new Mat4();
        public Mat4 proj = new Mat4();
        public Mat4 vp = new Mat4();
        public Mat4 invVP = new Mat4();
    }
}
