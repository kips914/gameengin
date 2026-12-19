namespace AstraForge.Engine.Scene
{
    /// <summary>Primitive mesh identifiers (mirrors engine/web/renderer/meshFactory.js MESH_TYPES).</summary>
    public static class MeshTypes
    {
        public const int CUBE = 0;
        public const int SPHERE = 1;
        public const int CYLINDER = 2;
        public const int TORUS = 3;
        public const int CAPSULE = 4;
        public const int CONE = 5;
        public const int FLOOR = 6;
    }

    /// <summary>Surface pattern identifiers (mirrors engine/web/renderer/materials.js PATTERNS).</summary>
    public static class Patterns
    {
        public const int SOLID = 0;
        public const int CHECKER_FLOOR = 1;
        public const int MARBLE = 2;
        public const int BRUSHED_METAL = 3;
        public const int IRIDESCENT = 4;
        public const int CARBON_GRID = 5;
        public const int GRASS_PATH = 6;
        public const int CITY_ROAD = 7;
        public const int BUILDING_WINDOWS = 8;
        public const int CYBER_WINDOWS = 9;
    }
}
