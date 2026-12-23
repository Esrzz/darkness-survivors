// Compila la aplicación de Windows (`npm run app`) y la deja en public/app/ con su versión y su huella (app.json).
// Solo hace falta si cambia algo de tools/app/: el juego en sí se actualiza solo. Subir antes el número de version.txt.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const out = fileURLToPath(new URL('../../public/app/', import.meta.url))
const file = 'DarknessSurvivors-Instalador.exe'
const version = readFileSync(join(here, 'version.txt'), 'utf8').trim()
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('version.txt tiene que ser como 1.0.0')
mkdirSync(out, { recursive: true })
const made = join(here, 'Version.g.cs')
writeFileSync(made, `[assembly: System.Reflection.AssemblyVersion("${version}.0")]\n[assembly: System.Reflection.AssemblyFileVersion("${version}.0")]\n`)
const dll = (n) => join(here, 'webview2', n)
const parts = ['Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll']
try {
  execFileSync(
    join(process.env.WINDIR ?? 'C:\\Windows', 'Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'),
    [
      '/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001', `/out:${join(out, file)}`,
      `/win32icon:${join(here, 'icono.ico')}`, `/win32manifest:${join(here, 'app.manifest')}`,
      '/r:System.Web.Extensions.dll', '/r:Microsoft.CSharp.dll', '/r:System.Core.dll',
      ...parts.slice(0, 2).map((p) => `/r:${dll(p)}`), ...parts.map((p) => `/res:${dll(p)},${p}`),
      ...['Programa.cs', 'Juego.cs', 'Discord.cs', 'Version.g.cs'].map((f) => join(here, f)),
    ],
    { stdio: 'inherit' },
  )
} finally {
  rmSync(made, { force: true })
}
// Firma del instalador: con un certificado de firma de código en Windows, FIRMA=<huella del certificado> npm run app
const mark = process.env.FIRMA?.replace(/\s/g, '')
if (mark) {
  if (!/^[0-9a-f]{40}$/i.test(mark)) throw new Error('FIRMA tiene que ser la huella del certificado (40 letras y números)')
  execFileSync('powershell', ['-NoProfile', '-Command', `
    $c = Get-ChildItem Cert:\\CurrentUser\\My, Cert:\\LocalMachine\\My -CodeSigningCert | Where-Object Thumbprint -eq '${mark}' | Select-Object -First 1
    if (!$c) { throw 'No está ese certificado de firma' }
    $r = Set-AuthenticodeSignature -FilePath $env:ARCHIVO -Certificate $c -HashAlgorithm SHA256 -TimestampServer 'http://timestamp.digicert.com'
    if ($r.Status -ne 'Valid') { throw $r.StatusMessage }`], { stdio: 'inherit', env: { ...process.env, ARCHIVO: join(out, file) } })
} else console.log('Sin firmar: Windows va a avisar que no conoce al autor (ver README)')
const bytes = readFileSync(join(out, file))
writeFileSync(join(out, 'app.json'), JSON.stringify({ version, sha256: createHash('sha256').update(bytes).digest('hex'), size: bytes.length }) + '\n')
console.log(`${file} ${version}, ${Math.round(bytes.length / 1024)} KB`)
