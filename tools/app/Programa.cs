// Darkness Survivors para Windows. Un solo .exe hace todo:
//   - abierto desde cualquier carpeta, instala el juego (en la cuenta de Windows, sin administrador);
//   - abierto desde donde quedó instalado, es el juego: una ventana con el sitio adentro (WebView2, el motor de Edge);
//   - con /actualizar reemplaza la versión instalada y la vuelve a abrir; con /desinstalar la saca.
// La página le habla con mensajes (ver src/lib/desktop.ts). Se compila con `npm run app` (C# 5, el compilador de Windows).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Darkness Survivors")]
[assembly: AssemblyProduct("Darkness Survivors")]
[assembly: AssemblyCompany("Gaming Zone")]
[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.6.2")]

static class Programa
{
    public const string Sitio = "https://darkness-survivors.gamingzone.workers.dev";
    public const string Nombre = "Darkness Survivors";
    public const string Archivo = "Darkness Survivors.exe";
    const string Clave = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\DarknessSurvivors";
    static readonly string[] Piezas = { "Microsoft.Web.WebView2.Core.dll", "Microsoft.Web.WebView2.WinForms.dll", "WebView2Loader.dll" };

    static readonly string Local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
    public static readonly string Carpeta = Path.Combine(Local, "Programs", Nombre);
    public static readonly string Datos = Path.Combine(Local, "DarknessSurvivors");
    public static string Instalado { get { return Path.Combine(Carpeta, Archivo); } }
    public static string Yo { get { return Assembly.GetExecutingAssembly().Location; } }
    public static string Version { get { return Assembly.GetExecutingAssembly().GetName().Version.ToString(3); } }
    static string AccesoMenu { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), Nombre + ".lnk"); } }
    static string AccesoEscritorio { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), Nombre + ".lnk"); } }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int RegisterWindowMessage(string name);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hwnd, int msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int pid);
    /// Aviso entre dos copias del juego: la que ya estaba abierta se pone adelante
    public static readonly int Mostrar = RegisterWindowMessage("DarknessSurvivors.Mostrar");

    [STAThread]
    static int Main(string[] args)
    {
        ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        string modo = args.Length > 0 ? args[0] : "";
        try
        {
            if (modo == "/desinstalar") return Desinstalar();
            if (modo == "/borrar") return Borrar(args);
            if (modo == "/actualizar") return Actualizar(args);
            if (modo == "/instalar") { Instalar(true); return 0; }
            if (!string.Equals(Path.GetFullPath(Yo), Path.GetFullPath(Instalado), StringComparison.OrdinalIgnoreCase))
            {
                Application.Run(new Instalador());
                return 0;
            }
        }
        catch (Exception error)
        {
            MessageBox.Show("No se pudo completar: " + error.Message, Nombre, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
        // Para probar contra otra dirección: solo de esta computadora
        string sitio = Sitio;
        Uri prueba;
        if (modo == "/prueba" && args.Length > 1 && Uri.TryCreate(args[1], UriKind.Absolute, out prueba) && prueba.IsLoopback) sitio = prueba.GetLeftPart(UriPartial.Authority);
        bool primera;
        using (new Mutex(true, "DarknessSurvivors.Abierto", out primera))
        {
            if (!primera)
            {
                AllowSetForegroundWindow(-1);
                PostMessage((IntPtr)0xffff, Mostrar, IntPtr.Zero, IntPtr.Zero);
                return 0;
            }
            Abrir(sitio);
        }
        return 0;
    }

    // Aparte: recién acá hacen falta las bibliotecas de WebView2, que el instalador todavía no tiene al lado
    static void Abrir(string sitio) { Application.Run(new Juego(sitio)); }

    // ---------- instalar ----------

    public static void Instalar(bool escritorio)
    {
        Directory.CreateDirectory(Carpeta);
        CerrarAbiertos();
        Copiar(() => File.Copy(Yo, Instalado, true));
        foreach (string pieza in Piezas)
        {
            string destino = Path.Combine(Carpeta, pieza);
            Copiar(() =>
            {
                using (Stream de = Assembly.GetExecutingAssembly().GetManifestResourceStream(pieza))
                using (Stream a = File.Create(destino)) de.CopyTo(a);
            });
        }
        Acceso(AccesoMenu);
        if (escritorio) Acceso(AccesoEscritorio);
        using (RegistryKey k = Registry.CurrentUser.CreateSubKey(Clave))
        {
            k.SetValue("DisplayName", Nombre);
            k.SetValue("DisplayVersion", Version);
            k.SetValue("Publisher", "Gaming Zone");
            k.SetValue("DisplayIcon", Instalado);
            k.SetValue("InstallLocation", Carpeta);
            k.SetValue("UninstallString", "\"" + Instalado + "\" /desinstalar");
            k.SetValue("URLInfoAbout", Sitio);
            k.SetValue("EstimatedSize", 2048, RegistryValueKind.DWord);
            k.SetValue("NoModify", 1, RegistryValueKind.DWord);
            k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
        }
    }

    /// El archivo puede seguir tomado un instante después de cerrarse el juego
    static void Copiar(Action copia)
    {
        for (int i = 0; ; i++)
        {
            try { copia(); return; }
            catch (IOException) { if (i >= 20) throw; }
            catch (UnauthorizedAccessException) { if (i >= 20) throw; }
            Thread.Sleep(250);
        }
    }

    static void Acceso(string donde)
    {
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic acceso = shell.CreateShortcut(donde);
        acceso.TargetPath = Instalado;
        acceso.WorkingDirectory = Carpeta;
        acceso.Save();
    }

    /// Cierra el juego instalado (nada más que ese), primero por las buenas
    static void CerrarAbiertos()
    {
        foreach (Process p in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(Archivo)))
        {
            try
            {
                if (p.Id == Process.GetCurrentProcess().Id || !string.Equals(p.MainModule.FileName, Instalado, StringComparison.OrdinalIgnoreCase)) continue;
                p.CloseMainWindow();
                if (!p.WaitForExit(5000)) { p.Kill(); p.WaitForExit(3000); }
            }
            catch (Exception) { }
        }
    }

    static int Actualizar(string[] args)
    {
        int id;
        if (args.Length > 1 && int.TryParse(args[1], out id))
        {
            try { Process.GetProcessById(id).WaitForExit(15000); }
            catch (ArgumentException) { }
        }
        // Si había sacado el ícono del escritorio, no vuelve
        Instalar(false);
        Process.Start(new ProcessStartInfo(Instalado, args.Length > 2 ? "/prueba " + args[2] : "") { WorkingDirectory = Carpeta });
        return 0;
    }

    static int Desinstalar()
    {
        if (MessageBox.Show("¿Desinstalar " + Nombre + "?", Nombre, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return 0;
        bool datos = MessageBox.Show("¿Borrar también lo guardado en esta computadora?\n\nLo de tu cuenta queda en el servidor. Si jugabas como invitado, se pierde.", Nombre, MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) == DialogResult.Yes;
        // Un programa no puede borrarse mientras está abierto: lo hace una copia
        string copia = Path.Combine(Path.GetTempPath(), "DarknessSurvivors-Desinstalar.exe");
        File.Copy(Yo, copia, true);
        Process.Start(copia, "/borrar " + Process.GetCurrentProcess().Id + (datos ? " datos" : ""));
        return 0;
    }

    static int Borrar(string[] args)
    {
        int id;
        if (args.Length > 1 && int.TryParse(args[1], out id))
        {
            try { Process.GetProcessById(id).WaitForExit(15000); }
            catch (ArgumentException) { }
        }
        CerrarAbiertos();
        foreach (string pieza in Piezas) Copiar(() => File.Delete(Path.Combine(Carpeta, pieza)));
        Copiar(() => File.Delete(Instalado));
        try { Directory.Delete(Carpeta); }
        catch (IOException) { }
        File.Delete(AccesoMenu);
        File.Delete(AccesoEscritorio);
        Registry.CurrentUser.DeleteSubKey(Clave, false);
        if (args.Length > 2 && args[2] == "datos" && Directory.Exists(Datos)) Copiar(() => Directory.Delete(Datos, true));
        MessageBox.Show(Nombre + " se desinstaló.", Nombre, MessageBoxButtons.OK, MessageBoxIcon.Information);
        return 0;
    }

    // ---------- versión nueva ----------

    /// Baja el instalador nuevo, comprueba que llegó entero y lo deja a cargo. `avance` va de 0 a 100.
    public static void BajarVersion(string sitio, Action<int> avance)
    {
        string archivo = Path.Combine(Path.GetTempPath(), "DarknessSurvivors-Actualizar.exe");
        string esperado;
        using (WebClient web = new WebClient())
        {
            web.CachePolicy = new System.Net.Cache.RequestCachePolicy(System.Net.Cache.RequestCacheLevel.NoCacheNoStore);
            var datos = (Dictionary<string, object>)new System.Web.Script.Serialization.JavaScriptSerializer().DeserializeObject(web.DownloadString(sitio + "/app/app.json"));
            esperado = (string)datos["sha256"];
            using (ManualResetEvent listo = new ManualResetEvent(false))
            {
                Exception problema = null;
                web.DownloadProgressChanged += (s, e) => avance(e.ProgressPercentage);
                web.DownloadFileCompleted += (s, e) => { problema = e.Error; listo.Set(); };
                web.DownloadFileAsync(new Uri(sitio + "/app/DarknessSurvivors-Instalador.exe"), archivo);
                if (!listo.WaitOne(180000)) { web.CancelAsync(); throw new TimeoutException("la descarga tardó demasiado"); }
                if (problema != null) throw problema;
            }
        }
        using (SHA256 sha = SHA256.Create())
        using (Stream s = File.OpenRead(archivo))
        {
            string real = BitConverter.ToString(sha.ComputeHash(s)).Replace("-", "").ToLowerInvariant();
            if (real != esperado) throw new InvalidDataException("la descarga llegó dañada");
        }
        Process.Start(archivo, "/actualizar " + Process.GetCurrentProcess().Id + (sitio == Sitio ? "" : " " + sitio));
    }
}

/// La ventana del instalador
class Instalador : Form
{
    public Instalador()
    {
        Text = "Instalar " + Programa.Nombre;
        Icon = Icon.ExtractAssociatedIcon(Programa.Yo);
        AutoScaleDimensions = new SizeF(96, 96);
        AutoScaleMode = AutoScaleMode.Dpi;
        ClientSize = new Size(440, 250);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(16, 12, 13);
        ForeColor = Color.FromArgb(232, 220, 200);
        Font = new Font("Segoe UI", 10);

        var dibujo = new PictureBox { Image = new Icon(Icon, 64, 64).ToBitmap(), SizeMode = PictureBoxSizeMode.Zoom, Bounds = new Rectangle(28, 28, 64, 64) };
        var titulo = new Label { Text = Programa.Nombre, Font = new Font("Georgia", 18, FontStyle.Bold), Bounds = new Rectangle(108, 28, 320, 34), ForeColor = Color.FromArgb(216, 169, 74) };
        var detalle = new Label { Text = "Se instala solo para tu usuario de Windows.", Bounds = new Rectangle(110, 66, 318, 24) };
        var icono = new CheckBox { Text = "Crear un ícono en el escritorio", Checked = true, Bounds = new Rectangle(30, 118, 380, 26) };
        var barra = new ProgressBar { Style = ProgressBarStyle.Marquee, Bounds = new Rectangle(30, 122, 380, 18), Visible = false };
        var boton = new Button { Text = "Instalar", Bounds = new Rectangle(250, 184, 160, 40), FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(120, 20, 26), ForeColor = Color.White };
        boton.FlatAppearance.BorderColor = Color.FromArgb(216, 169, 74);
        boton.Click += async (s, e) =>
        {
            boton.Enabled = icono.Visible = false;
            barra.Visible = true;
            boton.Text = "Instalando…";
            bool escritorio = icono.Checked;
            try
            {
                // (los accesos directos se crean con un componente que pide este hilo)
                await System.Threading.Tasks.Task.Delay(300);
                Programa.Instalar(escritorio);
                Process.Start(new ProcessStartInfo(Programa.Instalado) { WorkingDirectory = Programa.Carpeta });
                Close();
            }
            catch (Exception error)
            {
                barra.Visible = false;
                boton.Enabled = icono.Visible = true;
                boton.Text = "Instalar";
                MessageBox.Show(this, "No se pudo instalar: " + error.Message, Programa.Nombre, MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        };
        AcceptButton = boton;
        Controls.AddRange(new Control[] { dibujo, titulo, detalle, icono, barra, boton });
    }
}
