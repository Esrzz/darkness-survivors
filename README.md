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
  (`localStorage['ds-settings']`, `settingsStore.ts`). La partida ya usa algunas opciones (límite de FPS, mostrar FPS,
  tamaño del HUD y del minimapa, volumen, atajos de movimiento); las demás todavía no se aplican.
- Antes de jugar se elige personaje (`CharacterSelectModal`): Kirian (Espada de combate), Luna (Arco de novato), Miles
  (Kunai) y Aaron (Sigilo sagrado), cada uno con su color desbloqueable (`ColorModal`).
- La partida (`GameScreen` + `src/game/`): mapa Pradera, enemigos (cuervos en bandadas, zombis, fantasmas), gemas de
  experiencia, subida de nivel con 6 armas (las 4 iniciales más Rayo y Antorcha) y 8 pasivas, signos de pregunta, HUD con
  minimapa y reloj, pausa y derrota. Movimiento con los atajos de Configuración (WASD de fábrica) y las flechas.
- Colección (`CollectionModal`): Bestiario y Logros. El progreso se guarda por cuenta en este navegador
  (`localStorage['ds-progress:<id>']`, `progress.ts`).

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
- `src/components/`: pantallas y ventanas (login, inicio, encabezado, contraseña, configuración, personajes, colores,
  colección, partida).
- `src/game/`: el juego. `engine.ts` (bucle, enemigos, daño), `render.ts` (dibujo), `weapons.ts` y un archivo por arma
  especial (`sigil.ts`, `torch.ts`), `upgrades.ts` (armas y pasivas al subir de nivel), `characters.ts`, `sprite.ts`,
  `maps.ts`, `ground.ts`, `sound.ts`.
- `src/lib/`: `auth.ts` (sesión), `members.ts` (perfiles de Gaming Zone), `password.ts`, `profile.ts`, `settings*.ts`
  (configuración), `progress.ts` (colores y bestiario), `audio.ts` (efectos y música).
- `public/ui/menu/`: catedral, ilustración de Survivors y marco de hierro.
- `public/game/`: personajes, íconos, mapas. `public/sfx/` y `public/music/`: sonidos.

## Sonidos

Los efectos van en `public/sfx/` y la música en `public/music/`, en `.ogg`. Si falta un archivo, ese sonido no suena (no
rompe nada). El volumen de cada uno, cuánto se puede repetir y las variantes (`nombre-1.ogg`, `nombre-2.ogg`…) se ajustan
en `src/lib/audio.ts`. Los efectos se recortan para que arranquen al instante, se pasan a mono y se normalizan al mismo pico.

| Archivo | Cuándo suena |
| --- | --- |
| `sfx/espada-1..2.ogg` | Tajo de la espada |
| `sfx/arco-1..4.ogg` | Disparo del arco |
| `sfx/kunai.ogg` | Sale un kunai |
| `sfx/kunai-vuelta.ogg` | El kunai da la vuelta |
| `sfx/rayo.ogg` | El rayo toca el suelo |
| `sfx/sigilo.ogg` | Se lanza el sigilo |
| `sfx/antorcha.ogg` | Se arroja la antorcha |
| `sfx/antorcha-impacto.ogg` | La antorcha cae y prende fuego |
| `sfx/sigilo-pulso.ogg` | Cada golpe del sigilo después del primero |
| `sfx/critico.ogg` | Golpe crítico |
| `sfx/golpe.ogg` | Un enemigo recibe un golpe |
| `sfx/cuervo-muere-1..4.ogg` | Muere un cuervo (suena 1 de cada 4) |
| `sfx/zombi-muere-1..2.ogg` | Muere un zombi |
| `sfx/oleada.ogg` | Llega una bandada de cuervos |
| `sfx/herido-hombre-1..3.ogg` | Kirian, Miles o Aaron reciben daño |
| `sfx/herida-mujer-1..3.ogg` | Luna recibe daño |
| `sfx/paso.ogg` | Pasos al caminar |
| `sfx/derrota.ogg` | Fin de la partida |
| `sfx/gema-1..4.ogg` | Recoger una gema |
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
