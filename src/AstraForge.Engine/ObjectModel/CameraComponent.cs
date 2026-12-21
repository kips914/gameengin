namespace AstraForge.Engine.ObjectModel
{
    /// <summary>
    /// Camera as a component. Holds projection parameters; the engine/editor sync an active
    /// render camera from a GameObject that carries this component (the "main" camera).
    /// </summary>
    public class CameraComponent : Component
    {
        public bool perspective = true;
        public float fov = 48f;          // vertical FOV in degrees (perspective)
        public float orthoSize = 5f;     // half-height in world units (orthographic)
        public float near = 0.1f;
        public float far = 1000f;
        public int cullingMask = -1;     // bitmask of layers to render (-1 = everything)
    }
}
