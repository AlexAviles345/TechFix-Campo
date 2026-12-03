# Guía de refactorización

Refactorizar = **mejorar el código sin cambiar lo que hace**. En una PWA hay tres trampas que no existen en una web normal: el Service Worker sirve código viejo desde caché, IndexedDB tiene datos guardados con el esquema anterior y otros módulos dependen de tus funciones. Este documento cubre las tres.

## Cuándo refactorizar

| Momento | ¿Se vale? |
|---|---|
| Mientras la funcionalidad todavía no funciona | No. Primero que funcione y se integre (`feat/`). |
| Al final de cada fase, después de la sesión de integración | **Sí** (ventana ideal). |
| Fase 4, antes de congelar | Sí, con prioridad a lo que se va a defender en el interrogatorio. |
| 48 h antes de la defensa | **No.** Solo `fix/` de errores que rompan la demo. |

Mientras programas, deja marcas en lugar de refactorizar en caliente:

```javascript
// TODO(refactor): abrirDB() abre una conexión nueva en cada operación; reutilizar la promesa.
```

y abre un Issue con la etiqueta `refactor`.

## Clasifica el cambio antes de empezar

| Tipo de refactor | Ejemplo | Requisitos extra |
|---|---|---|
| **A. Interno** (no cambia funciones públicas) | Extraer funciones privadas, renombrar variables locales, eliminar duplicados | Ninguno además del proceso base |
| **B. Cambia un contrato** | Renombrar `DBHelper.marcarOrden` o cambiar sus parámetros | Protocolo de deprecación (ver «Protocolo para cambiar un contrato») |
| **C. Cambia el esquema de IndexedDB** | Nuevo índice, nuevo store, campo renombrado | Migración versionada (ver «Cambios de esquema en IndexedDB») |
| **D. Cambia archivos del App Shell o `sw.js`** | Casi cualquier refactor del cliente | Subir `VERSION` y probar actualización (ver «Cambios que afectan al Service Worker») |

Un mismo refactor puede ser de varios tipos. Casi todo refactor del cliente es también tipo **D**.

## Proceso base

```bash
# 1. Issue con etiqueta 'refactor': motivo, alcance y tipo (A/B/C/D)

# 2. Rama desde develop actualizado
git checkout develop && git pull origin develop
git checkout -b refactor/db-conexion-reutilizable

# 3. Entender la historia del archivo antes de tocarlo
git log --oneline -- client/js/helpers/db-helper.js        # qué se ha hecho y por qué
git blame client/js/helpers/db-helper.js                     # quién escribió cada línea
git diff v0.2.0 -- client/js/helpers/db-helper.js            # qué cambió desde la última versión estable

# 4. Ejecutar la prueba de humo ANTES (sección «Prueba de humo») y anotar el resultado: es tu línea base

# 5. Refactorizar en commits pequeños; la app debe funcionar después de CADA commit
git commit -m "[REFACTOR] Reutilizar la promesa de abrirDB en db-helper"

# 6. Ejecutar la prueba de humo DESPUÉS y comparar con la línea base

# 7. PR hacia develop. Revisor: alguien que CONSUME el módulo.
```

En la descripción del PR incluye una sección **Antes / Después** y confirma explícitamente: *"Las funciones públicas y sus firmas no cambiaron"* (tipo A) o enlaza la actualización de la documentación (tipo B).

## Protocolo para cambiar un contrato (tipo B)

Nunca rompas a otro integrante de golpe:

1. **Agrega** la función nueva sin quitar la vieja.
2. Convierte la vieja en un envoltorio que delegue en la nueva:

   ```javascript
   // @deprecated Usar DBHelper.marcarEstatusSync(store, key, estatus). Se elimina en v0.3.0.
   function marcarOrden(folio, estatus, motivo) {
     return marcarEstatusSync(CONFIG.STORES.ORDENES, folio, estatus, motivo);
   }
   ```

3. Actualiza el contrato en [contratos-de-modulos](../02-arquitectura/contratos-de-modulos.md) en el mismo PR.
4. Avisa a los consumidores (búscalos con `git grep "DBHelper.marcarOrden"`).
5. Cada consumidor migra en su propia rama `refactor/...`.
6. Cuando `git grep` ya no encuentra usos, un PR final elimina la función vieja (commit `[REMOVE] Función deprecada ...`).

## Cambios de esquema en IndexedDB (tipo C)

Los teléfonos de prueba **ya tienen datos** (incluso órdenes `pendiente` sin sincronizar). Un cambio mal hecho las pierde.

Reglas:

- Sube `CONFIG.DB_VERSION` (1 → 2). Sin eso, `onupgradeneeded` no se dispara y el cambio no existe.
- Las migraciones son **acumulativas** por versión, nunca se reescribe la de una versión anterior:

  ```javascript
  request.onupgradeneeded = function (event) {
    const db = event.target.result;
    const tx = event.target.transaction;          // transacción de versión: permite migrar datos
    if (event.oldVersion < 1) { /* creación inicial (no tocar) */ }
    if (event.oldVersion < 2) {
      tx.objectStore('outbox_ordenes').createIndex('por_tecnico', 'idTecnicoAsignado');
    }
  };
  ```

- **Prohibido** `deleteObjectStore` sobre `outbox_ordenes` o `bitacora_taller`: ahí viven datos que todavía no llegan al servidor.
- Si renombras un campo, migra los registros existentes con un cursor dentro de la transacción de versión.
- Maneja `request.onblocked`: ocurre si otra pestaña tiene la BD abierta con la versión anterior; muestra un aviso pidiendo cerrar las demás pestañas.

**Prueba obligatoria de migración:**

```bash
git checkout v0.2.0            # versión anterior
# levantar, crear 2 órdenes en Offline (quedan 'pendiente')
git checkout refactor/mi-rama  # versión nueva
# recargar: las 2 órdenes siguen ahí y se sincronizan al volver la red
```

## Cambios que afectan al Service Worker (tipo D)

- Sube `VERSION` en `sw.js` en el mismo PR. El navegador compara `sw.js` byte por byte; si no cambia, sigue sirviendo los JS viejos desde `techfix-shell-vN`.
- Si renombraste o moviste un archivo, actualiza `APP_SHELL` **y** el `<script>` de `index.html`. Una ruta inexistente en `APP_SHELL` hace fallar `addAll` y el SW nuevo **no se instala**.
- Prueba la actualización, no solo la instalación limpia:
  1. Con la versión anterior instalada, abre la app.
  2. Despliega/levanta la nueva.
  3. DevTools → Application → Service Workers: la nueva versión pasa a *activated*.
  4. Cache Storage: el contenedor `techfix-shell-v(N-1)` desapareció.
- Si cambiaste `CACHE_DATOS` o `CACHE_HISTORIAL`, agrégalos a la lista blanca de `activate` o se borrarán solos.

## Refactorizar el módulo de otra persona

- Lo ideal es que lo haga **su dueño**. Abre el Issue y asígnaselo.
- Si el dueño no puede, háganlo en *pair programming* con el dueño presente y que el commit salga de su cuenta: el interrogatorio individual será sobre **su** módulo y debe entender el código final.
- El dueño siempre es revisor obligatorio del PR.

## Prueba de humo (regresión mínima)

Ejecutar en `localhost` con DevTools abierto, antes y después de cualquier refactor:

1. La app abre sin errores en consola y el SW está *activated*.
2. DevTools → Network → **Offline** → recargar: el shell carga.
3. El catálogo aparece en el paso de cotización estando offline.
4. Captura una orden completa offline (foto + ubicación o Plan B + anticipo) → aparece `pendiente` en la bandeja y en Application → IndexedDB → `outbox_ordenes`.
5. Background Services → Background Sync muestra el registro `sync-techfix`.
6. Quitar Offline → la orden pasa a `sincronizado` y aparece un toast.
7. Capturar una orden con la serie de un equipo entregado hace < 30 días → `esGarantia` y mano de obra $0.00.
8. Intentar entregar una orden con saldo → bloqueado (RN-06).
9. La cámara se apaga (el indicador del navegador desaparece) al capturar y al salir de la vista.
10. `grep -rnE "\basync\b|\bawait\b" client/` no encuentra nada.

## Cómo deshacer un refactor que salió mal

- **En `develop`:** revertir el merge, nunca reescribir la historia compartida.

  ```bash
  git checkout develop && git pull
  git log --oneline --merges -5             # localizar el commit de merge del PR
  git revert -m 1 <hash-del-merge>
  git push origin develop
  ```

- **Ya en producción:** `hotfix/revert-...` desde `main` con el mismo `git revert` y subiendo `VERSION` en `sw.js` (si no, los teléfonos conservan el código roto en caché).
- Para comparar contra lo último estable: `git diff v0.2.0 HEAD -- client/`.

## Candidatos de refactor ya conocidos

Para la ventana de la fase 4, si sobra tiempo:

| Candidato | Dueño | Tipo |
|---|---|---|
| Reutilizar la conexión de `abrirDB()` en lugar de abrir una por operación | I2 | A |
| Función genérica `ejecutarTransaccion(stores, modo, trabajo)` para eliminar repetición en `db-helper.js` | I2 | A |
| Extraer `estampar()` / `esFresca()` / `limpiarFIFO()` como utilidades del SW | I1 | A + D |
| Construir las listas (bandeja, historial) con `DocumentFragment` en una sola inserción al DOM | I2 / I4 | A |
| Unificar mensajes de error de cámara y GPS en un solo traductor de UI | I3 | A |
