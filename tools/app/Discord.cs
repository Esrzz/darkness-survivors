// Presencia en Discord («Jugando a Darkness Survivors»): se le habla al Discord abierto en esta computadora por su canal
// local, la vía documentada (discord-ipc-0 a 9). Si Discord no está, se vuelve a intentar cada tanto sin molestar.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

class Discord
{
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    readonly object cerrojo = new object();
    readonly AutoResetEvent aviso = new AutoResetEvent(false);
    string app, conectadaA;
    Dictionary<string, object> actividad;
    NamedPipeClientStream canal;
    volatile bool fin;
    Thread hilo;

    public void Mostrar(string app, Dictionary<string, object> actividad)
    {
        ulong id;
        if (!ulong.TryParse(app, out id)) return;
        lock (cerrojo) { this.app = app; this.actividad = actividad; }
        if (hilo == null)
        {
            hilo = new Thread(Seguir) { IsBackground = true };
            hilo.Start();
        }
        aviso.Set();
    }

    /// Al cerrarse el canal, Discord saca la presencia
    public void Cerrar()
    {
        fin = true;
        aviso.Set();
        if (hilo != null) hilo.Join(1500);
        Soltar();
    }

    void Seguir()
    {
        while (!fin)
        {
            // También se repite cada 20 s: así aparece si Discord se abrió después o se reinició
            aviso.WaitOne(20000);
            if (fin) return;
            string a;
            Dictionary<string, object> act;
            lock (cerrojo) { a = app; act = actividad; }
            try
            {
                if (canal == null || conectadaA != a) { Soltar(); if (!Conectar(a)) continue; }
                var args = new Dictionary<string, object> { { "pid", Process.GetCurrentProcess().Id } };
                if (act != null) args["activity"] = act;
                Escribir(1, json.Serialize(new Dictionary<string, object> { { "cmd", "SET_ACTIVITY" }, { "args", args }, { "nonce", Guid.NewGuid().ToString() } }));
                if (Leer() != 1) Soltar();
            }
            catch (Exception) { Soltar(); }
            // Discord acepta 5 cambios cada 20 segundos
            for (int i = 0; i < 40 && !fin; i++) Thread.Sleep(100);
        }
    }

    bool Conectar(string a)
    {
        for (int i = 0; i < 10; i++)
        {
            try
            {
                canal = new NamedPipeClientStream(".", "discord-ipc-" + i, PipeDirection.InOut, PipeOptions.Asynchronous);
                canal.Connect(50);
                Escribir(0, json.Serialize(new Dictionary<string, object> { { "v", 1 }, { "client_id", a } }));
                if (Leer() == 1) { conectadaA = a; return true; }
            }
            catch (Exception) { }
            Soltar();
        }
        return false;
    }

    void Soltar()
    {
        if (canal != null) canal.Dispose();
        canal = null;
        conectadaA = null;
    }

    void Escribir(int op, string texto)
    {
        byte[] cuerpo = Encoding.UTF8.GetBytes(texto), todo = new byte[cuerpo.Length + 8];
        BitConverter.GetBytes(op).CopyTo(todo, 0);
        BitConverter.GetBytes(cuerpo.Length).CopyTo(todo, 4);
        cuerpo.CopyTo(todo, 8);
        if (!canal.WriteAsync(todo, 0, todo.Length).Wait(3000)) throw new TimeoutException();
    }

    byte[] Bytes(int n)
    {
        byte[] b = new byte[n];
        for (int van = 0; van < n;)
        {
            var leer = canal.ReadAsync(b, van, n - van);
            if (!leer.Wait(5000)) throw new TimeoutException();
            if (leer.Result == 0) throw new EndOfStreamException();
            van += leer.Result;
        }
        return b;
    }

    /// Lee una respuesta y devuelve de qué tipo es: 1 es una respuesta y 2 que Discord cortó
    int Leer()
    {
        while (true)
        {
            byte[] cabeza = Bytes(8);
            int op = BitConverter.ToInt32(cabeza, 0), largo = BitConverter.ToInt32(cabeza, 4);
            if (largo < 0 || largo > 1 << 20) throw new InvalidDataException();
            string texto = Encoding.UTF8.GetString(Bytes(largo));
            if (op != 3) return op;
            Escribir(4, texto);
        }
    }
}
