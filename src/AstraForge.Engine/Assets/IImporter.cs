namespace AstraForge.Engine.Assets
{
    /// <summary>Converts a source file (.amsh, .png, .wav, ...) into a runtime artifact.</summary>
    public interface IImporter
    {
        bool CanImport(string absolutePath);
        string Type { get; }
        object Import(AssetRecord record);
    }
}
