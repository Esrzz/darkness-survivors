# Darkness Survivors

Juego al estilo Vampire Survivors para la comunidad de Gaming Zone: simple, con animaciones básicas y pocos sonidos,
que va creciendo de a poco (primero con armas). Viene de _Into the darkness_, del que se rescató la entrada.

## Estado
- Pantalla de acceso (`LoginScreen`): **Iniciar sesión con Discord** (la sesión del Worker de Gaming Zone) o nombre de
  perfil + contraseña. Si la cuenta de Discord no tiene contraseña, se pide crearla (`PasswordModal`); se cambia desde
  Configuración → Cuenta.
- Fondo animado (`AuroraBackground`: aurora + catedral) y pantalla inicial con el botón Jugar y un «Invitar amigo» que todavía no hace nada (`StartScreen`).
- Configuración (`SettingsModal`, la tuerca del encabezado), rescatada de _Into the darkness_: Video, Jugabilidad (zoom,
  sonido, tamaño de la interfaz), Atajos (movimiento), Cuenta (contraseña) y Otros. Se guarda en este navegador
  (`localStorage['ds-settings']`, `settingsStore.ts`) y **todavía no se aplica a nada**: cuando haya juego, su bucle lee
  `getSettings()`.
- La partida todavía no existe: `App.tsx` muestra una pantalla provisoria.

## Cómo funciona el login
La sesión la firma el Worker de Gaming Zone (`https://gaming-zone-api.gamingzone.workers.dev`). Al volver de Discord
deja el token en `#gz_login=…`; se guarda en `localStorage['ds-session']`. Este juego solo lee el nombre y el id del
token (no tiene servidor propio que lo valide) y le pregunta a Gaming Zone si sigue vigente (`/auth/me`).
Gaming Zone solo devuelve a páginas listadas en su `EXTRA_SITES`: la dirección de este juego tiene que estar ahí.

## Comandos
```
npm install
npm run dev            # http://localhost:5173 (localhost:5173 ya está en EXTRA_SITES de Gaming Zone)
npm run worker:deploy  # arma el juego y lo publica en Cloudflare (la primera vez crea el Worker «darkness-survivors»)
```
`wrangler.toml`: el Worker no tiene código propio, solo sirve `dist/` (Static Assets). Antes del primer deploy:
`npx wrangler login`.

## Carpetas
- `src/components/`: pantallas (login, inicio, encabezado, contraseña, fondo).
- `src/lib/`: `auth.ts` (sesión), `members.ts` (perfiles de Gaming Zone), `password.ts`, `profile.ts`.
- `public/ui/menu/`: catedral, ilustración de Survivors y marco de hierro.

## Sonidos

Los efectos van en `public/sfx/` y la música en `public/music/`, en `.ogg`. Si falta un archivo, ese sonido no suena (no
rompe nada). El volumen de cada uno, cuánto se puede repetir y las variantes se ajustan en `src/lib/audio.ts`.

| Archivo | Cuándo suena |
| --- | --- |
| `sfx/espada.ogg` | Tajo de la espada |
| `sfx/arco.ogg` | Disparo del arco |
| `sfx/kunai.ogg` | Sale un kunai |
| `sfx/rayo.ogg` | El rayo toca el suelo |
| `sfx/sigilo.ogg` | Se lanza el sigilo |
| `sfx/sigilo-pulso.ogg` | Cada golpe del sigilo después del primero |
| `sfx/critico.ogg` | Golpe crítico |
| `sfx/golpe.ogg` | Un enemigo recibe un golpe |
| `sfx/cuervo-muere.ogg` | Muere un cuervo |
| `sfx/zombi-muere.ogg` | Muere un zombi |
| `sfx/oleada.ogg` | Llega una bandada de cuervos |
| `sfx/jugador-herido.ogg` | El jugador recibe daño |
| `sfx/derrota.ogg` | Fin de la partida |
| `sfx/gema.ogg` | Recoger una gema |
| `sfx/nivel.ogg` | Subir de nivel |
| `sfx/elegir.ogg` | Elegir una mejora |
| `sfx/mejora.ogg` | Destello de arma nueva o mejorada |
| `sfx/cofre.ogg` | Tocar un signo de pregunta |
| `sfx/logro.ogg` | Color desbloqueado |
| `sfx/boton-hover.ogg` | Pasar el mouse por un botón |
| `sfx/boton-clic.ogg` | Clic en un botón |
| `sfx/pausa.ogg` | Pausa |
| `music/menu.ogg` | Música del menú (en bucle) |
| `music/pradera.ogg` | Música de la pradera (en bucle) |
