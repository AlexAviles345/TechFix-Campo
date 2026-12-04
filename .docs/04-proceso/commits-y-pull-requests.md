# Commits, Pull Requests y colaboración

## Commits

Formato: **etiqueta entre corchetes en mayúsculas + descripción en español que empieza con mayúscula**. La descripción nombra el módulo o la pantalla para que el historial se entienda sin abrir el commit.

```text
[ADD] Registro de la etiqueta sync-techfix al fallar el POST de una orden

Cuerpo opcional: por qué se hizo el cambio, no qué líneas cambiaron.
Refs: T3.4
```

### Etiquetas base

| Etiqueta | Cuándo se usa | Ejemplo |
|---|---|---|
| `[ADD]` | Algo **nuevo**: funcionalidad, archivo, módulo, pantalla, endpoint, ícono, workflow | `[ADD] Mini-wrapper de IndexedDB con los cuatro Object Stores` |
| `[UPDATE]` | Cambiar o mejorar algo que **ya existía y funcionaba**: ampliar una función, ajustar estilos, cambiar textos o constantes, subir `VERSION` del SW | `[UPDATE] TTL del catálogo de servicios a 12 horas` |
| `[FIX]` | Corregir algo que **no funcionaba bien** | `[FIX] Detener los tracks de la cámara antes de alternar a la frontal` |

### Etiquetas adicionales (recomendadas para este proyecto)

Con las tres anteriores alcanza para casi todo, pero estas tres evitan confusiones en situaciones que el proyecto sí va a tener:

| Etiqueta | Cuándo se usa | Por qué no basta con las base | Ejemplo |
|---|---|---|---|
| `[REFACTOR]` | Reorganizar código **sin cambiar lo que hace** | La [guia-de-refactorizacion](./guia-de-refactorizacion.md) exige distinguir un refactor de un cambio de comportamiento; con `[UPDATE]` no se nota la diferencia al revisar el historial o al revertir. | `[REFACTOR] Reutilizar la conexión de abrirDB en db-helper` |
| `[DOCS]` | Solo documentación (`.docs/`, `README.md` de entrega, comentarios) | El README de entrega es un entregable evaluado; así se ve quién lo escribió y cuándo. | `[DOCS] Esquema de Object Stores en el README de entrega` |
| `[REMOVE]` | Borrar código, archivos o funciones obsoletas | El protocolo de cambio de contrato termina eliminando la función vieja; `[UPDATE]` escondería que algo dejó de existir. | `[REMOVE] Función deprecada DBHelper.marcarOrden` |

No se usan más etiquetas: si dudas entre dos, elige la que describa el **efecto** para quien use la app (`[FIX]` antes que `[UPDATE]`, `[ADD]` antes que `[UPDATE]`).

### Reglas

- Un commit = un cambio con sentido. Si el mensaje necesita "y", probablemente son dos commits.
- Descripción de máximo ~72 caracteres, sin punto final.
- La referencia a la tarea del plan (`Refs: T3.4`) va en el cuerpo, no en el título.
- Los commits de merge que crea Git (`Merge branch 'develop' into ...`, `Merge pull request #12 ...`) se dejan con su mensaje automático.

### Relación con el tipo de rama

| Rama | Etiquetas que normalmente lleva |
|---|---|
| `feat/...` | `[ADD]`, y `[UPDATE]` / `[FIX]` mientras la terminas |
| `fix/...` y `hotfix/...` | `[FIX]` |
| `refactor/...` | `[REFACTOR]`, y `[REMOVE]` al quitar lo deprecado |
| `docs/...` | `[DOCS]` |
| `chore/...` | `[ADD]` (workflow, semillas, íconos nuevos) o `[UPDATE]` (configuración existente) |

**Autoría:** cada integrante hace commits **desde su propia cuenta**. Verifica que `git config user.email` sea un correo vinculado a tu cuenta de GitHub; si no, tus commits no aparecen como tuyos en las estadísticas del repositorio.

```bash
git config user.name  "Tu Nombre"
git config user.email "correo-vinculado@a-tu-github.com"
```

No hagas commits del trabajo de otro integrante "para ayudar": si alguien está atorado, hagan *pair programming* en su máquina o que él/ella haga el commit.

## Pull Requests

- Destino: `develop` (salvo `hotfix/*` y releases).
- Título con la misma convención que los commits, describiendo el PR completo: `[ADD] Motor de sincronización en segundo plano`. Descripción con la plantilla de abajo.
- **1 aprobación de otro integrante** (idealmente de quien consume tu módulo: I2 revisa a I3 y viceversa; I1 revisa a I4 y viceversa).
- Estrategia de fusión: **"Create a merge commit"**. No usar *squash*: conserva los commits individuales de cada integrante en el historial. (Settings → General → Pull Requests: desmarca *Allow squash merging*.)

### Plantilla de PR

Se guarda en `.github/pull_request_template.md` (lo crea el Integrante 1 en la fase 0):

```markdown
## Qué hace
<!-- Tarea del plan: T#.# -->

## Cómo probarlo
1.
2.

## Checklist
- [ ] Sin `async` ni `await` (el workflow lo verifica)
- [ ] Sin frameworks ni librerías en `client/`
- [ ] Todas las rutas empiezan con `./`
- [ ] Si agregué/modifiqué archivos del App Shell: están en `APP_SHELL` y subí `VERSION` en `sw.js`
- [ ] Si cambié el esquema de IndexedDB: subí `DB_VERSION` y agregué la migración
- [ ] Si cambié un contrato público: actualicé `.docs/03-arquitectura-cliente` y avisé a quien lo usa
- [ ] Probado con DevTools en Offline
- [ ] Sin errores en consola
- [ ] Sin pedir permisos de cámara/GPS al cargar la página
```

### Revisión de código: qué mirar

1. ¿Cada `.then()` que llama a una promesa tiene `return`?
2. ¿Toda cadena termina en `.catch()` que avisa al usuario?
3. ¿En IndexedDB se resuelve en `tx.oncomplete`?
4. ¿Los archivos worker-safe siguen sin `window`/`document`?
5. ¿Se respeta el contrato documentado?

## Archivos compartidos

Algunos archivos los tocan varias personas. Para evitar conflictos:

| Archivo | Dueño | Quién más lo toca | Regla |
|---|---|---|---|
| `client/sw.js` | I1 | I3 (bloque `sync`) | I3 trabaja solo entre los comentarios `// === SYNC (Integrante 3) ===` y `// === FIN SYNC ===`. Cualquiera que agregue un archivo al shell edita `APP_SHELL` y sube `VERSION`. |
| `client/index.html` | I1 | Todos (sus `<script>`) | Solo se agregan líneas de `<script>` en el orden de [arquitectura-cliente › Orden de carga en index.html](../02-arquitectura/arquitectura-cliente.md#orden-de-carga-en-indexhtml). Las vistas crean su HTML desde JS dentro de `<main id="vista">`. |
| `client/js/config.js` | I1 | Todos | Se agregan constantes; no se renombran sin acuerdo. |
| `client/css/componentes.css` | I1 | Todos | Cada integrante agrega sus clases al final, bajo un comentario `/* === Integrante N: módulo === */`. |
| `client/js/app.js` | I1 | I3 (`SyncCliente.iniciar`), I4 (registro de rutas) | Cambios de una línea, avisando en el PR. |

Si dos PRs abiertos tocan el mismo archivo compartido, se fusiona primero el más pequeño y el otro hace `git merge origin/develop` antes de fusionarse.

## Issues y tablero

- Un Issue por tarea del plan, con su ID en el título: `T2.3 · Outbox de órdenes (registrarOrden)`.
- Etiquetas: `integrante-1` … `integrante-4`, `api`, `fase-0` … `fase-4`, `bug`, `refactor`, `bloqueado`.
- En el PR escribe `Closes #12` para cerrar el Issue al fusionar.
- Opcional: tablero de GitHub Projects con columnas *Por hacer / En curso / En revisión / Hecho*.
