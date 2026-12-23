// La ventana del juego: el sitio adentro de WebView2 y lo que la página le puede pedir (ver src/lib/desktop.ts).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

class Juego : Form
{
    readonly string sitio;
    readonly WebView2 vista = new WebView2();
    readonly Discord discord = new Discord();
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    bool completa, bajando;
    FormWindowState antes = FormWindowState.Maximized;

    public Juego(string sitio)
    {
        this.sitio = sitio;
        Text = Programa.Nombre;
        Icon = Icon.ExtractAssociatedIcon(Programa.Yo);
        BackColor = Color.FromArgb(11, 9, 10);
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(1280, 720);
        MinimumSize = new Size(800, 500);
        WindowState = FormWindowState.Maximized;
        vista.Dock = DockStyle.Fill;
        vista.DefaultBackgroundColor = BackColor;
        Controls.Add(vista);
        Load += async (s, e) => await Empezar();
        FormClosed += (s, e) => discord.Cerrar();
    }

    async Task Empezar()
    {
        try
        {
            var opciones = new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required", "es");
            var entorno = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Programa.Datos, sitio == Programa.Sitio ? "datos" : "prueba"), opciones);
            await vista.EnsureCoreWebView2Async(entorno);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            if (MessageBox.Show(this, "Falta WebView2, un componente gratuito de Microsoft. ¿Descargarlo?\n\nCuando termine de instalarse, volvé a abrir el juego.", Programa.Nombre, MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
                Process.Start("https://go.microsoft.com/fwlink/p/?LinkId=2124703");
            Close();
            return;
        }
        catch (Exception error)
        {
            MessageBox.Show(this, "No se pudo abrir el juego: " + error.Message, Programa.Nombre, MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
            return;
        }
        CoreWebView2 web = vista.CoreWebView2;
        web.Settings.AreDevToolsEnabled = sitio != Programa.Sitio;
        web.Settings.AreDefaultContextMenusEnabled = false;
        web.Settings.AreBrowserAcceleratorKeysEnabled = false;
        web.Settings.IsZoomControlEnabled = false;
        web.Settings.IsStatusBarEnabled = false;
        web.Settings.IsBuiltInErrorPageEnabled = false;
        await web.AddScriptToExecuteOnDocumentCreatedAsync(
            "if(window===top&&location.origin===" + json.Serialize(sitio) + "){window.__DS_APP=" + json.Serialize(Programa.Version) + ";" +
            "addEventListener('keydown',function(e){if(e.code==='F11'&&!e.repeat){e.preventDefault();chrome.webview.postMessage({t:'pantalla'})}},true)}");
        web.WebMessageReceived += Mensaje;
        web.NavigationStarting += (s, e) =>
        {
            // El login pasa por Discord y por Gaming Zone; nada que no sea https (o el sitio de prueba)
            if (!e.Uri.StartsWith("https://") && !Propia(e.Uri) && !e.Uri.StartsWith("data:text/html") && e.Uri != "about:blank") e.Cancel = true;
        };
        // Los links que se abren aparte van al navegador de siempre
        web.NewWindowRequested += (s, e) =>
        {
            e.Handled = true;
            Uri u;
            if (Uri.TryCreate(e.Uri, UriKind.Absolute, out u) && (u.Scheme == "https" || u.Scheme == "http")) Process.Start(u.AbsoluteUri);
        };
        web.NavigationCompleted += (s, e) =>
        {
            if (!e.IsSuccess && e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled && e.WebErrorStatus != CoreWebView2WebErrorStatus.ConnectionAborted && e.HttpStatusCode == 0) web.NavigateToString(SinConexion);
        };
        web.ContainsFullScreenElementChanged += (s, e) => Completa(web.ContainsFullScreenElement);
        web.ProcessFailed += (s, e) =>
        {
            if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) web.Navigate(sitio);
            else if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) Close();
        };
        web.Navigate(sitio + "/");
        vista.Focus();
    }

    const string SinConexion = "<!doctype html><meta charset=utf-8><body style='background:#0b090a;color:#e8dcc8;font:20px Georgia;display:grid;place-content:center;justify-items:center;gap:20px;height:90vh'><div>No se pudo conectar. Revisá tu conexión a internet.</div><button autofocus style='font:18px Georgia;padding:10px 28px;background:#78141a;color:#fff;border:1px solid #d8a94a;cursor:pointer' onclick=\"chrome.webview.postMessage({t:'reintentar'})\">Reintentar</button>";

    bool Propia(string uri)
    {
        Uri u;
        return Uri.TryCreate(uri, UriKind.Absolute, out u) && u.GetLeftPart(UriPartial.Authority) == sitio;
    }

    void Mensaje(object s, CoreWebView2WebMessageReceivedEventArgs e)
    {
        Dictionary<string, object> m;
        try { m = json.DeserializeObject(e.WebMessageAsJson) as Dictionary<string, object>; }
        catch (Exception) { return; }
        object t;
        if (m == null || !m.TryGetValue("t", out t)) return;
        // Solo se le hace caso al juego (y al aviso de sin conexión)
        if (!Propia(e.Source))
        {
            if ((t as string) == "reintentar" && !e.Source.StartsWith("http")) vista.CoreWebView2.Navigate(sitio + "/");
            return;
        }
        switch (t as string)
        {
            case "pantalla": Completa(!completa); break;
            case "actualizar": Actualizar(); break;
            case "presencia":
                object app, actividad;
                m.TryGetValue("app", out app);
                m.TryGetValue("actividad", out actividad);
                discord.Mostrar(app as string, actividad as Dictionary<string, object>);
                break;
        }
    }

    void Decir(object mensaje) { if (vista.CoreWebView2 != null && Propia(vista.CoreWebView2.Source)) vista.CoreWebView2.PostWebMessageAsJson(json.Serialize(mensaje)); }

    async void Actualizar()
    {
        if (bajando) return;
        bajando = true;
        int ultimo = -1;
        try
        {
            await Task.Run(() => Programa.BajarVersion(sitio, (n) =>
            {
                if (n == ultimo) return;
                ultimo = n;
                BeginInvoke((Action)(() => Decir(new { t = "avance", n = n })));
            }));
            Close();
        }
        catch (Exception error)
        {
            Exception real = error is AggregateException ? error.InnerException : error;
            Decir(new { t = "error", texto = real.Message });
            bajando = false;
        }
    }

    /// Pantalla completa sin bordes (F11, o si la pide la página)
    void Completa(bool si)
    {
        if (si == completa) return;
        completa = si;
        Decir(new { t = "completa", si = si });
        if (si)
        {
            antes = WindowState;
            WindowState = FormWindowState.Normal;
            FormBorderStyle = FormBorderStyle.None;
            WindowState = FormWindowState.Maximized;
        }
        else
        {
            FormBorderStyle = FormBorderStyle.Sizable;
            WindowState = antes;
        }
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == Programa.Mostrar && Programa.Mostrar != 0)
        {
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Maximized;
            Activate();
        }
        base.WndProc(ref m);
    }
}
