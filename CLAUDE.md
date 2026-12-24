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
- Directo a `main`, sin ramas.
- Firma: antes del primer push de cada conversación, preguntar al usuario cómo firmar. Si hubo arte, música o sonidos de
  otra IA, se le da crédito en la firma.

## Publicar
- Al terminar una tarea del juego, publicarla con `npm run worker:deploy`, sin esperar a que lo pidan.
- Después, comprobar que el sitio sirve la versión nueva.

## Cuidados
- Cambios de daño, vida, experiencia o precios: medirlos con el motor (`src/game/engine.ts`) antes de publicar.
