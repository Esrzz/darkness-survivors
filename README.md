# Darkness Survivors

Juego al estilo Vampire Survivors para la comunidad de Gaming Zone: simple, con animaciones básicas y pocos sonidos,
que va creciendo de a poco (primero con armas). Viene de _Into the darkness_, del que se rescató la entrada.

## Estado
- Pantalla de acceso (`LoginScreen`): **Iniciar sesión con Discord** (la sesión del Worker de Gaming Zone) o nombre de
  perfil + contraseña. Si la cuenta de Discord no tiene contraseña, se pide crearla (`PasswordModal`); se cambia desde
  Configuración → Cuenta. **Entrar como invitado** (para probar en varios dispositivos): sin Discord ni token,
  nombre «Invitado NNNN»; cada entrada arranca de cero y al cerrar sesión se borra lo que guardó.
- Fondo animado (`AuroraBackground`: aurora + catedral) y pantalla inicial con Jugar, Bestiario, Logros, Cosméticos y «Multijugador», que abre la sala para jugar en red (`StartScreen`).
  Ventanas y botones llevan el marco de hierro (`public/ui/menu/marco.png`, recorte de 80 px en 9 partes).
- Configuración (`SettingsModal`, la tuerca del encabezado), rescatada de _Into the darkness_: Video, Jugabilidad (zoom,
  sonido, tamaño de la interfaz), Atajos (movimiento), Cuenta (contraseña) y Otros. Se guarda en este navegador
  (`localStorage['ds-settings']`, `settingsStore.ts`). La partida ya usa algunas opciones (límite de FPS, mostrar FPS,
  tamaño del HUD y del minimapa, volumen, atajos de movimiento); las demás todavía no se aplican.
- Antes de jugar se elige personaje (`CharacterSelectModal`): Kirian (Espada de combate), Luna (Arco de novato), Miles
  (Kunai), Aaron (Sigilo sagrado), Olgrim (Hacha), Eldric (Rayo; ataca más seguido con cada nivel) y Lilith (Camino infernal; corre más rápido con cada nivel). Después se sumaron más (`CHARACTERS` en `sprite.ts`); el último, Manatitood (Plátano; cada minuto y medio (0,5 s menos por nivel) toma una cerveza y por 15 s pega ×10 y camina al revés, `BEER` en `characters.ts`), cuesta 1.000 y en vez de ropa cambia el color de la piel. Ropa y pelo (o capucha, o casco) se eligen por separado y quedan guardados por personaje (`LookEditor`, `src/lib/look.ts`); los colores se ganan con tareas. El pelo se pinta con su máscara `public/game/<personaje>-pelo.png`.
- Monedas: las sueltan los enemigos (`COIN_CHANCE`) y los jefes (50, o 100 los de cada 30 minutos); Codicia suma un 5 % por nivel. En la
  tienda cada nivel de una pasiva cuesta el doble que el anterior (desde 200). Kirian viene con la cuenta; los demás personajes cuestan 100 y hasta
  comprarlos se ve solo su silueta (`UnlockCharacter`).
- Ropa: los atlas tienen un solo dibujo por personaje con la tela repintada en los 8 colores.
- Velocidad ×2 y ×3 (botones debajo del reloj): la partida da más pasos por cuadro (`game.speed`); en red la cambia solo el
  anfitrión y viaja en cada foto.
- La partida (`GameScreen` + `src/game/`): mapa Pradera, enemigos (cuervos en bandadas, zombis, fantasmas, esqueletos con escudo y, cada 10 minutos, el Sepulturero: un jefe con un cerco que no deja salir hasta que muere y que se repite cada 30 s; `BOSS` y `RING` en `engine.ts`), gemas de
  experiencia, subida de nivel con 8 armas (las 4 iniciales más Rayo, Antorcha, Alabarda, que barre hacia donde mirás y suelta un eco, Pentagrama, que borra la pantalla y evoluciona en Profecía sangrienta con Sabiduría, Camino infernal, que deja fuego por donde corrés, y Sol y Luna, que giran alrededor y evolucionan juntos en Eclipse con Imán; evoluciones en `EVOLUTIONS` de `upgrades.ts`) (más Espinas, que responde a los golpes, y Calavera, que atraviesa a todos y rebota en los bordes de la pantalla) y 20 pasivas; manzanas que curan, signos de pregunta, HUD con
  minimapa y reloj, pausa y derrota. Movimiento con los atajos de Configuración (WASD de fábrica) y las flechas.
- Mapas (`src/game/maps.ts`, imágenes en `public/game/maps/<n>/`): «Llanuras pampeanas» (cuervos y zombis; dificultad ×1) y «Teodelina
  fúnebre» (cuervos, zombis y fantasmas; cementerio; dificultad ×1,5: vida, golpe y cantidad de enemigos, ver `MAP_RULES`) y «Salón del Castillo de Teodelina» (mayoría de esqueletos, alfombras rojas, dificultad ×2; en el minuto 30 el jefe es el Rey esqueleto, `KING`) y «Bosque maldito» (dificultad ×2,5; cazadores que tiran flechas, `HUNTER`, y el Árbol maldito, que hace brotar raíces donde avisó, `TREE` y `ROOTS`). «Pantano de las Ánimas» (dificultad ×3; lagunas donde no se camina, `ponds.ts`, de donde salen los Ahogados, `DROWNED`, y La Llorona, que avisa un círculo y grita, `LLORONA` y `WAIL`). Por los bordes del castillo, del bosque y del pantano deambula la Criatura (`merchant`). Los jefes salen en el orden de `MAP_RULES[mapa].bosses` (minutos 10, 20 y 30, y vuelta a empezar): cada mapa nuevo corre la lista un lugar y suma uno propio (el próximo: Árbol maldito, La Llorona y uno nuevo). `mix` da el peso de cada enemigo común. Jugando solo se elige en `MapSelectModal` antes del personaje.
- **Desbloqueo de mapas**: cada mapa se abre con el logro de vencer al jefe del anterior (`MAP_LOCKS` en `shared/room.ts`, `openMaps` en `src/lib/progress.ts`); el que ya jugaba un mapa antes de esto lo conserva. En las salas solo se vota un mapa que tengan todos.
- Obstáculos: setos y matas en las Llanuras, rejas en el cementerio, arboledas en el Bosque y piedras grandes, tumbas, estatuas, altares, troncos caídos y otros adornos macizos (`obstacles.ts`; sus contornos, en `outline.ts`) y lagunas en el Pantano (`ponds.ts`). Salen siempre en el mismo lugar y
  no viajan en red. No se cruzan caminando: el jugador resbala por el borde y los enemigos los rodean (`ashore`); los cuervos, los fantasmas y los ataques pasan.
- Signos de pregunta: solo los sueltan los jefes. Suben un nivel de un arma o pasiva que ya se tiene (`openChest`); si está todo al máximo dan algo
  nuevo solo con casilleros libres, y si no, monedas.
- Maestría (`RELICS` en `engine.ts`, `MASTERY_IDS` en `upgrades.ts`): siempre hay 10 pasivas con borde dorado repartidas por el mapa. No ocupan casillero, no las
  atrae nada y no cuentan en esa partida: cada una suma una cantidad fija (`MASTERY_GAIN`; el daño recibido baja como mucho un 90 % en total, y ahí la de Armadura se cambia por otra), se guarda en el personaje (`Progress.mastery`) y suma desde la próxima.
- Final de partida (`GameOver`): tiempo sobrevivido, récord propio (en este navegador) y del mapa, puesto en el ranking,
  nivel, enemigos eliminados (total y por tipo), daño de cada arma y, en red, un gráfico del daño de cada jugador.
  Las teclas de desarrollo (0 sube un nivel, 9 adelanta un minuto) marcan la partida como de prueba: no cuenta.
- Ranking (`RankingModal`, botón «Ranking» del inicio): los 10 tiempos más largos de cada mapa, Solo y Grupo. Lo guarda
  el Worker para todos (Durable Object `Ranking`, con SQLite; `/api/ranking/<mapa>`). Solo o el anfitrión mandan el
  tiempo; no entran partidas de prueba, cortadas ni con invitados. El Worker no valida la sesión: confía en el juego.
- Colección (`CollectionModal`): Bestiario, Logros (16, en `src/lib/achievements.ts`: supervivencia, matanza, armas y
  nivel, multijugador; con barra de progreso, aviso en partida y lista en el final; las partidas de prueba no cuentan) y Cosméticos (los colores de cada personaje). El progreso se guarda por cuenta en este navegador
  (para volver a cero a todos se sube `SEASON` en `progress.ts`; las cuentas de `KEEP_PROGRESS` se salvan y queda una copia)
  (`localStorage['ds-progress:<id>']`, `progress.ts`).

- Jugar con amigos (`RoomModal`): «Multijugador» crea una sala con un código de 5 letras; el amigo lo escribe en
  «¿Te pasaron un código?». Hasta 4 jugadores. Cada uno elige personaje y vota el mapa («Llanuras pampeanas»,
  «Teodelina fúnebre» o «Salón del Castillo de Teodelina»; en cada mapa se ven los retratos de quienes lo votaron); para comenzar tienen que haber elegido y votado todos, y no puede haber empate. El anfitrión decide la
  «Pausa compartida» (si alguien abre Configuración, se frena para todos). En la partida: experiencia compartida (cada
  uno elige su mejora y la partida espera a que elijan todos), un enemigo más por cada jugador y cada gema da menos
  (se sube de nivel al ritmo de un jugador solo), los signos de pregunta son de quien los toca y un caído se revive
  quedándose quieto a su lado 3 segundos. Si se van todos o caen todos, termina. Arriba a la izquierda, los marcos del
  grupo (`PartyFrames`: retrato, nivel y vida de cada uno; se mueven con «Mover todo» como «Grupo»).

## Cómo funciona el juego en red
- `worker/index.ts`: además de servir `dist/`, atiende `/api/rooms`. Cada sala es un Durable Object (`Room`, con SQLite:
  entra en el plan gratuito) que solo presenta a los jugadores: quién está, personaje, votos, pausa compartida, y les
  pasa los mensajes para conectarse directo entre ellos. Lo que comparten el Worker y el juego está en `shared/room.ts`.
- `src/net/`: `room.ts` (la conexión con la sala) y `peers.ts` (WebRTC en estrella: el anfitrión con cada invitado).
  Los servidores para conectarse los da el Worker en `/api/ice`: el STUN gratuito de Cloudflare y, si el Worker tiene
  la llave, TURN de Cloudflare como respaldo para quien no puede conectarse directo (CGNAT, redes que bloquean).
- TURN (opcional): crear una llave de TURN en el panel de Cloudflare (Realtime → TURN) y guardarla como secretos del
  Worker con `npx wrangler secret put TURN_KEY_ID` y `npx wrangler secret put TURN_KEY_API_TOKEN`. Sin eso, solo STUN.
- La partida la corre el navegador del anfitrión. Cada invitado se mueve en su propio navegador (sin demora) y le avisa
  dónde está 60 veces por segundo; también le manda sus elecciones y si abrió un menú. Recibe 45 veces por segundo una
  foto en binario de lo que tiene cerca. Los compañeros se dibujan 20 ms atrasados, interpolando entre fotos; los
  enemigos, en el presente: se los hace caminar hacia el jugador más cercano desde la última foto (más la demora medida
  con pings) y se corrigen de a poco. Sus disparos salen de donde está en su pantalla y las gemas se juntan en el acto
  (el anfitrión suma la experiencia al enterarse) (`src/game/netsync.ts`).
- En red la partida no se frena con la pestaña oculta: un Worker del navegador marca el ritmo cuando el navegador deja
  de dibujar, y perder el foco solo suelta las teclas (jugando solo, sí pausa).

## Cuentas y guardado
Además de Discord y de los perfiles de Gaming Zone, se puede crear una cuenta del juego con nombre y contraseña (correo
opcional). Las guarda el Worker de este juego (`worker/accounts.ts`, contraseñas solo como hash). Todo lo que el juego
guarda en el navegador de una cuenta (progreso, oro, tienda, récords y configuración) se sube al servidor unos segundos
después de cada cambio y se baja al entrar desde otra computadora (`src/lib/cloud.ts`). Los invitados no se guardan, pero
pueden crear su cuenta desde Configuración → Cuenta sin perder lo jugado. Regalos de oro, una vez por cuenta: 500 por
entrar con Discord y 500 por cargar un correo.

## Reglas del servidor
- **Ranking**: los tiempos se mandan con la sesión; el nombre sale de la cuenta. Los de un jugador se comparan con cuánto
  estuvo jugando según el servidor, y los de grupo con la sala (cada partida se anota una vez). Los de más de 2 horas o que
  no cierran quedan en «Tiempos» (pie del menú, solo devs) hasta que uno los apruebe o los rechace.
- **Límites** (`worker/limit.ts` y `[[ratelimits]]` de `wrangler.toml`): pedidos por conexión, tamaño de cada pedido y
  mensajes por conexión en red. Quien no se identifica se corta a los 20 segundos.
- **Salas**: el pase se pide también al volver, los datos de TURN solo se dan a quien está en la sala y duran 3 horas, y
  solo el anfitrión repite la partida o vuelve a la sala.
- **Cuentas**: contraseña de 8 o más que no sea de las comunes. Cambiarla cierra las demás sesiones; bloquear una cuenta
  también. Las IP de los tickets se borran a las 24 horas y los correos de los resueltos, a los 90 días.
- **Guardado** (`shared/save.ts`): se rechazan los imposibles. Quien suma más de 30.000 monedas en un día aparece en
  Usuarios → «Monedas sospechosas».
- **Correo** (opcional, para confirmar el correo y recuperar la cuenta): cuenta de Brevo con el remitente verificado y
  `npx wrangler secret put MAIL_KEY` y `npx wrangler secret put MAIL_FROM`. Sin eso, el juego no ofrece recuperarla.
- **Cabeceras**: `public/_headers`. Si se suma un servicio de afuera, agregarlo a `Content-Security-Policy`. Por eso el
  script del principio está en `public/arranque.js` y no dentro de `index.html`.

## Aplicación de Windows
`tools/app/` es `Darkness Survivors.exe`: una ventana (WebView2, el motor de Edge que trae Windows) con este mismo sitio
adentro. El mismo archivo instala (en la carpeta que elija
el jugador), actualiza y desinstala. No está firmado, y Windows y Chrome arrancan de cero su confianza con cada archivo nuevo:
conviene compilarlo lo menos posible. `npm run app` lo compila y lo deja en `public/app/`; solo hace falta
si cambia algo de `tools/app/`, subiendo antes `version.txt`. Al llegar al menú, la aplicación compara `/version.json` (lo
escribe `tools/offline.ts` al compilar) y, si hay una versión nueva del juego o de la ventana, obliga a actualizar. La
presencia en Discord sale por el Discord abierto en la computadora; el Application ID va en `shared/discord.ts`. Para probar:
`"Darkness Survivors.exe" /prueba http://localhost:<puerto>`.
Para firmarlo hace falta un certificado de firma de código instalado en Windows: `FIRMA=<huella del certificado> npm run app`.

## Cómo funciona el login
La sesión la firma el Worker de Gaming Zone (`https://gaming-zone-api.gamingzone.workers.dev`). Al volver de Discord
deja el token en `#gz_login=…`; se guarda en `localStorage['ds-session']`. Este juego solo lee el nombre y el id del
token (no tiene servidor propio que lo valide) y le pregunta a Gaming Zone si sigue vigente (`/auth/me`).
Gaming Zone solo devuelve a páginas listadas en su `EXTRA_SITES`: la dirección de este juego tiene que estar ahí.

## Comandos
```
npm install
npm run dev            # http://localhost:5173 (localhost:5173 ya está en EXTRA_SITES de Gaming Zone)
npm run worker:dev     # en otra terminal, después de `npm run build`: las salas en local (el juego de dev las usa por /api)
npm run worker:deploy  # arma el juego y lo publica en Cloudflare (la primera vez crea el Worker «darkness-survivors»)
```
`wrangler.toml`: el Worker (`worker/index.ts`) sirve `dist/` (Static Assets) y las salas (Durable Object `Room`; la
migración `v1` lo crea en el primer deploy). Antes del primer deploy: `npx wrangler login`.

## Carpetas
- `src/components/`: pantallas y ventanas (login, inicio, encabezado, contraseña, configuración, personajes, colores,
  colección, sala, partida).
- `src/net/`, `shared/` y `worker/`: juego en red (ver arriba).
- `src/game/`: el juego. `engine.ts` (bucle, enemigos, daño), `render.ts` (dibujo), `weapons.ts` y un archivo por arma
  especial (`sigil.ts`, `torch.ts`), `upgrades.ts` (armas y pasivas al subir de nivel), `characters.ts`, `sprite.ts`,
  `maps.ts`, `ground.ts`, `sound.ts`, `netsync.ts` (fotos de la partida en red).
- `src/lib/`: `auth.ts` (sesión), `members.ts` (perfiles de Gaming Zone), `password.ts`, `profile.ts`, `settings*.ts`
  (configuración), `progress.ts` (colores y bestiario), `audio.ts` (efectos y música).
- `public/ui/menu/`: catedral, ilustración de Survivors y marco de hierro.
- `public/game/`: personajes, íconos, mapas. `public/sfx/` y `public/music/`: sonidos.
- `tools/patch-notes.ts`: arma las notas del parche desde `git log` al compilar. Ícono de cada commit: si la firma nombra
  una IA, `public/game/ia/<id>.png` (claude, chatgpt, codex, gemini, copilot, kiro, grok, deepseek; cuadrado, 64x64 o más; si
  falta, su inicial); si no, la foto de Discord de Misunder.

## Sonidos

Los efectos van en `public/sfx/` y la música en `public/music/`, en `.ogg`. Si falta un archivo, ese sonido no suena (no
rompe nada). La lista de canciones está en `src/lib/songs.ts`. El volumen de cada uno, cuánto se puede repetir y las variantes (`nombre-1.ogg`, `nombre-2.ogg`…) se ajustan
en `src/lib/audio.ts`. Los efectos se recortan para que arranquen al instante, se pasan a mono y se normalizan al mismo pico.

| Archivo | Cuándo suena |
| --- | --- |
| `sfx/espada-1..2.ogg` | Tajo de la espada |
| `sfx/arco-1..4.ogg` | Disparo del arco |
| `sfx/kunai.ogg` | Sale un kunai |
| `sfx/cerveza.ogg`, `sfx/eructo.ogg` | Manatitood toma una cerveza y la termina |
| `sfx/rayo.ogg` | El rayo toca el suelo |
| `sfx/sigilo.ogg` | Se lanza el sigilo |
| `sfx/antorcha.ogg` | Se arroja la antorcha |
| `sfx/antorcha-impacto.ogg` | La antorcha cae y prende fuego |
| `sfx/sigilo-pulso.ogg` | Cada golpe del sigilo después del primero |
| `sfx/critico.ogg` | Golpe crítico |
| `sfx/golpe.ogg` | Un enemigo recibe un golpe |
| `sfx/oleada.ogg` | Llega una bandada de cuervos |
| `sfx/herido-hombre-1..3.ogg` | Kirian, Miles, Aaron, Olgrim o Eldric reciben daño |
| `sfx/herida-mujer-1..3.ogg` | Luna o Lilith reciben daño |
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
| `music/menu.ogg` | Música del menú (en bucle; en Configuración → Jugabilidad se puede elegir otra) |
| `music/pradera.ogg` | Música de la pradera (en bucle) |
| `music/teodelina.ogg` | Música de Teodelina fúnebre (en bucle) |
| `music/castillo.ogg` | Música del Salón del Castillo de Teodelina (en bucle) |
| `sfx/ahogado-1.ogg`, `sfx/ahogado-2.ogg` | Un Ahogado sale del agua |
| `sfx/llorona-aviso.ogg`, `sfx/llorona.ogg` | La Llorona toma aire, y grita |
| `sfx/maestria.ogg` | Juntar una pasiva de Maestría |
| `music/bosque.ogg` | Música del Bosque maldito (en bucle) |

## Demo y versión completa
- La demo (invitados y cuentas nuevas) es Llanuras pampeanas con Kirian, jugando solo. Las cuentas de antes de la demo, los
  Owner y los Developer tienen todo. Quién lo tiene lo guarda `worker/gold.ts` (tabla `licenses`); se da o se saca en
  Usuarios, Cuenta.
- La venta en itch.io se abre completando `ITCH` en `shared/full.ts`: Client ID de la app de OAuth de itch.io (con la
  dirección del juego y `/` al final como dirección de vuelta), número del juego y su página. No hay clave secreta. El botón «Comprar» aparece con `ITCH_PUBLIC` en `true`.
