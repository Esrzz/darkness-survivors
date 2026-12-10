# Darkness Survivors — reglas para cada sesión

Juego estilo Vampire Survivors (escritorio, solo en español). React + TS + Vite. Sin servidor propio: el Worker solo
sirve `dist/` (ver `wrangler.toml`). Login con Gaming Zone (ver `README.md`).

## Reglas
- Preguntar antes de decidir estilo o funcionalidad; lo técnico interno se decide y se avisa.
- Mantenerlo chico: animaciones básicas, pocos sonidos, crecer de a poco (primero con armas).
- `git pull --rebase` antes de empezar y antes de subir.
- Commits directo a `main`, sin ramas. Autor `Misundev <misundev@users.noreply.github.com>`. El mensaje termina con
  estas dos líneas, y nada después:
  ```
  MisunderDevelop@>
  Ellie Williams
  ```
- No firmar como Claude: ni `Co-Authored-By` de Claude, ni `Claude-Session`, ni «Generated with Claude Code» en commits
  o pull requests. Claude no figura como contribuidor del repo.
- El deploy (`npm run worker:deploy`) lo hace el usuario.
- Ahorrar: una tarea por pedido, leer solo partes de archivos grandes, capturas solo si el cambio es visual y no obvio.
- Cambiar los textos de la interfaz o del juego es decisión del usuario: proponerlos antes.
