# Darkness Survivors — reglas para cada sesión

Juego estilo Vampire Survivors, solo en español rioplatense: computadora, celular y aplicación de Windows. React + TS +
Vite. El Worker sirve `dist/`, las salas del juego en red, el ranking y las cuentas (ver `wrangler.toml` y
`worker/index.ts`). Se entra con Gaming Zone o con cuenta propia. Carpetas, comandos y cómo funciona cada parte: `README.md`.

En vivo: https://darkness-survivors.gamingzone.workers.dev

## Reglas
- Preguntar antes de decidir estilo o funcionalidad; lo técnico interno se decide y se avisa.
- Cambiar los textos de la interfaz o del juego es decisión del usuario: proponerlos antes.
- Ahorrar: una tarea por pedido, leer solo partes de archivos grandes, capturas solo si el cambio es visual y no obvio.
- No lanzar agentes salvo que el usuario los pida.

## Commits
- Para no pisarse: `git pull` antes de empezar y push al final. Puede haber otra sesión en la misma carpeta: los cambios
  sin commitear que no son propios no se tocan ni se suben.
- Directo a `main`, sin ramas. Autor `Misundev <misundev@users.noreply.github.com>`.
- El mensaje del commit sale tal cual en las notas del parche (`tools/patch-notes.ts`): escribirlo para los jugadores.
- Firma: antes del primer push de cada conversación, preguntar al usuario cómo firmar. Va al final, después de una línea en
  blanco, y nada después (tampoco `Co-Authored-By`); se usa la misma el resto de la conversación. Si hubo arte, música o
  sonidos de otra IA, se suma a la firma.

## Publicar
- Al terminar una tarea del juego, publicarla, sin esperar a que lo pidan.
- No usar `npm run worker:deploy` mientras existan `larkes.webp` y `darkness-survivors-itch.zip` en `public/game/ia/`:
  están sin commitear a propósito y no se publican. En su lugar: `npm run build`, borrar esos dos de `dist/game/ia/` y
  `npx wrangler deploy`.
- Después, comprobar que el sitio sirve la versión nueva.

## Cuidados
- Nunca pedir ni manejar contraseñas, claves ni tokens: los secretos del Worker los carga el usuario.
- No ejecutar el instalador ni el `.exe` del juego: el usuario tiene instalada la versión real.
- Cambios de daño, vida, experiencia o precios: medirlos con el motor (`src/game/engine.ts`) antes de publicar.
