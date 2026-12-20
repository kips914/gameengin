using System;
using System.Windows.Forms;

namespace AstraForge.Editor
{
    internal static class Program
    {
        [STAThread]
        static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new ProjectHubForm());
        }
    }
}
