# Darkness Survivors — reglas para cada sesión

Juego estilo Vampire Survivors (escritorio, solo en español). React + TS + Vite. Sin servidor propio: el Worker solo
sirve `dist/` (ver `wrangler.toml`). Login con Gaming Zone (ver `README.md`).

## Reglas
- Preguntar antes de decidir estilo o funcionalidad; lo técnico interno se decide y se avisa.
- Mantenerlo chico: animaciones básicas, pocos sonidos, crecer de a poco (primero con armas).
- Hay 3 agentes trabajando en este repo. Para no pisarse: `git pull --rebase` **antes de empezar a trabajar** y otra
  vez antes de subir.
- Commits directo a `main`, sin ramas. Autor `Misundev <misundev@users.noreply.github.com>`.
- Firma: antes del primer push de cada conversación, preguntar al usuario cómo firmar. El mensaje del commit termina con
  esa firma, y nada después; se usa la misma el resto de la conversación.
- El deploy (`npm run worker:deploy`) lo hace el usuario.
- Ahorrar: una tarea por pedido, leer solo partes de archivos grandes, capturas solo si el cambio es visual y no obvio.
- Cambiar los textos de la interfaz o del juego es decisión del usuario: proponerlos antes.
