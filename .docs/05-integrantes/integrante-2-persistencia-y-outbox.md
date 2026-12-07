# Integrante 2 · Motor de persistencia (IndexedDB + Outbox multi-store)

> **Para estudiar el código integrado:** consulta la [ruta detallada del integrante 2](./integrante-2/README.md), con inventario de archivos, transacciones, Outbox, ejercicios y defensa. Este documento conserva las tareas y ejemplos de construcción; para el comportamiento actual sigue las funciones enlazadas en el manual.

> **De la actividad:** "Diseño del mini-wrapper promisificado con múltiples *Object Stores* (`catalogo_servicios`, `clientes_frecuentes`, `outbox_ordenes`, `bitacora_taller`) y gestión de ciclo de vida de transacciones (`pendiente`, `sincronizado`, `rechazado`)."

Eres el dueño de **los datos**. Si una orden se pierde, se duplica o se puede editar después de sincronizarse, es tu módulo el que falló. Tu código corre en dos contextos (ventana y Service Worker), así que `db-helper.js` debe ser **worker-safe**.

## Archivos que te pertenecen

```text
client/js/helpers/db-helper.js        (worker-safe: sin window, document ni localStorage)
client/js/services/outbox-service.js
client/js/ui/vista-bandeja.js
```

## Lo que expones (contrato)

`DBHelper` y `OutboxService` — firmas en [contratos-de-modulos](../02-arquitectura/contratos-de-modulos.md). El esquema completo está en [modelo-de-datos](../02-arquitectura/modelo-de-datos.md).

## Lo que consumes

- `CONFIG` (I1): `DB_NAME`, `DB_VERSION`, `STORES`.
- `SyncHelper.enviarOrden / enviarMovimiento` (I3) y `SyncCliente.programarSincronizacion` (I3) en el Outbox.
- `UI`, `Router` (I1) en la bandeja.

---

## Tareas en orden

### T2.1 · Wrapper base y Object Stores — `feat/db-helper-stores`

- Patrón de módulo: `const DBHelper = (function () { ... return { ... }; })();`
- `abrirDB()` con `new Promise`: `onupgradeneeded` crea los 4 stores e índices **exactamente** como en [modelo-de-datos › Esquema de IndexedDB](../02-arquitectura/modelo-de-datos.md#esquema-de-indexeddb), usando `event.oldVersion` para que futuras migraciones sean acumulativas. Manejar `onsuccess`, `onerror` y `onblocked`.
- Operaciones genéricas: `guardar`, `obtener`, `obtenerTodos`, `obtenerPorIndice`, `eliminar`, `reemplazarTodos`.
- Regla: las escrituras resuelven en **`tx.oncomplete`**; las lecturas pueden resolver en `request.onsuccess`. Todas rechazan en `tx.onerror` / `request.onerror`.

```javascript
function guardar(store, objeto) {
  return abrirDB().then(function (db) {
    return new Promise(function (resolve, reject) {
      const tx = db.transaction([store], 'readwrite');
      let llave;
      tx.objectStore(store).put(objeto).onsuccess = function (e) { llave = e.target.result; };
      tx.oncomplete = function () { resolve(llave); };       // ya está en disco
      tx.onerror = function (e) { reject(e.target.error); };
    });
  });
}
```

**Aceptación:** desde la consola, `DBHelper.guardar('catalogo_servicios', {...}).then(console.log)` funciona; en Application → IndexedDB aparecen los 4 stores con sus índices; `reemplazarTodos` deja el store solo con los nuevos elementos.

### T2.2 · Operaciones de negocio y guardia RN-07 — `feat/db-helper-operaciones`

| Función | Detalle |
|---|---|
| `guardarOrdenNueva(orden)` | **Una** transacción `['outbox_ordenes', 'clientes_frecuentes']`: `put` de la orden y *upsert* de `orden.cliente`. |
| `registrarMovimiento(mov)` | **Una** transacción `['bitacora_taller', 'outbox_ordenes']`: `add` del movimiento; `get` de la orden y, en su `onsuccess`, `put` con `estatusReparacion`, `saldoPendiente -= pagoRecibido`, `pruebaFuncional`, `fechaEntrega` (solo esos campos). Si la orden no existe → `tx.abort()` y rechazo. |
| `actualizarOrden(folio, cambios)` | `get` + `put` en la misma transacción. Si la orden está `sincronizado` y `cambios` incluye un campo protegido ([modelo-de-datos › RN-07: campos protegidos](../02-arquitectura/modelo-de-datos.md#rn-07-campos-protegidos)) → rechaza con `Error` y `codigo: 'RN-07'`, sin escribir nada. |
| `marcarOrden(folio, estatusSync, motivo)` / `marcarMovimiento(id, ...)` | Cambian `estatusSync`, `motivoRechazo` y `fechaSincronizacion`. Es lo **único** que puede cambiar en una orden sincronizada además de lo de `registrarMovimiento`. |
| `obtenerPendientes()` | `Promise.all` de los índices `por_estatusSync = 'pendiente'` de órdenes y movimientos. Movimientos ordenados por `fecha`. |
| `buscarEntregasPorSerie(serie)` | Índice `por_numeroSerie` de `bitacora_taller`, filtrando `estatusNuevo === 'entregado'`. |
| `guardarEntregasServidor(ordenes)` | Una transacción: por cada orden `entregado`, `put` de un movimiento `{ idMovimiento: 'SRV-' + folio, origen: 'servidor', estatusSync: 'sincronizado', ... }`. Con `put` y llave fija, hidratar dos veces no duplica. |

**Aceptación:** si una de las dos escrituras de una transacción multi-store falla, **ninguna** queda guardada (pruébalo forzando un objeto sin `keyPath`); `actualizarOrden` sobre una orden sincronizada intentando cambiar `equipo.numeroSerie` rechaza con `RN-07`.

### T2.3 · Outbox de órdenes — `feat/outbox-ordenes`

Depende de T3.3 (`SyncHelper.enviarOrden`). Mientras no exista, crea un *stub* local con la misma firma.

```javascript
function registrarOrden(orden) {
  return SyncHelper.enviarOrden(orden)
    .then(function () {
      return { estatusSync: 'sincronizado', motivo: null };
    })
    .catch(function (error) {                        // fetch().catch(): SOLO errores del envío
      if (error.tipo === 'rechazo') {                // la API dijo 4xx: el dato es inválido
        return { estatusSync: 'rechazado', motivo: error.message };
      }
      return { estatusSync: 'pendiente', motivo: null };   // sin red o 5xx: encolar
    })
    .then(function (resultado) {
      orden.estatusSync = resultado.estatusSync;
      orden.motivoRechazo = resultado.motivo;
      orden.fechaSincronizacion = resultado.estatusSync === 'sincronizado' ? Date.now() : null;
      return DBHelper.guardarOrdenNueva(orden);
    })
    .then(function () {
      if (orden.estatusSync === 'pendiente') return SyncCliente.programarSincronizacion();
    })
    .then(function () {
      return { folio: orden.folioOrden, estatusSync: orden.estatusSync };
    });
}
```

El `.catch` va **antes** de guardar a propósito: así un error de **IndexedDB** no se confunde con un error de red y llega hasta la UI, para que el técnico sepa que la orden **no** quedó guardada.

**Aceptación:** con Offline, confirmar una orden la deja `pendiente` en `outbox_ordenes` y registra `sync-techfix` (DevTools → Background Services → Background Sync); con red, queda `sincronizado`; con una API que responde 422, queda `rechazado` con su motivo.

### T2.4 · Bandeja de salida — `feat/bandeja-vista`

- Vista `#/bandeja` (`VistaBandeja.montar / desmontar`).
- Lista de órdenes con folio, cliente, equipo, fecha y badge de `estatusSync`; si es `rechazado`, mostrar `motivoRechazo`. Clic → `#/orden/:folio`.
- `VistaBandeja.refrescar()` pública: I3 la llama cuando llega `SYNC_COMPLETADO` (solo si la vista está montada).
- Contadores arriba: *N pendientes · N sincronizadas · N rechazadas*.
- Construir el HTML con `createElement` + `textContent` (datos del usuario nunca por `innerHTML`).

**Aceptación:** al cerrar y reabrir la app sin red, la bandeja muestra las órdenes guardadas (las rescata `obtenerTodos` al montar); al sincronizar, la lista se actualiza sola.

### T2.5 · Outbox de cambios de estatus — `feat/outbox-movimientos`

- `OutboxService.registrarCambioEstatus(movimiento)`: mismo patrón que `registrarOrden` pero con `SyncHelper.enviarMovimiento` y `DBHelper.registrarMovimiento`. **Antes** de intentar enviar, si la orden del movimiento sigue `pendiente`, no se envía: se guarda directamente como `pendiente` (la API todavía no conoce la orden).
- La bandeja muestra también los movimientos pendientes/rechazados.

**Aceptación:** offline, avanzar una orden a `diagnostico` crea un movimiento `pendiente` en `bitacora_taller` y la orden local muestra el nuevo estatus; al volver la red se sincroniza **después** de su orden.

### T2.6 · README de entrega — `docs/readme-object-stores`

- Sección **"Esquema de Object Stores"** del `README.md` raíz: los 4 stores, `keyPath`, índices, qué guarda cada uno, transacciones multi-store y ciclo `pendiente → sincronizado / rechazado`.
- Prueba de reinicio: Application → *Clear site data*, reabrir con red y verificar que el esquema se recrea y los catálogos se hidratan.

---

## Errores típicos

- Resolver en `request.onsuccess` una escritura: el dato aún no está garantizado en disco.
- Crear un store fuera de `onupgradeneeded` → `InvalidStateError`. Para agregar algo, subir `DB_VERSION`.
- Olvidar el `return` antes de `new Promise` dentro de un `.then` → la cadena no espera la escritura.
- Abrir la transacción en `'readonly'` y llamar `put` → `ReadOnlyError`.
- Usar `window` o `document` en `db-helper.js` → el Service Worker truena al hacer `importScripts`.

## Preparación para la defensa

| Pregunta probable | Qué señalar |
|---|---|
| "Explica el manejo de `tx.oncomplete` en transacciones múltiples" (está literal en la actividad) | `guardarOrdenNueva` / `registrarMovimiento`: una transacción sobre dos stores; `oncomplete` solo se dispara cuando **ambas** escrituras están en disco; si una falla, se revierten las dos. |
| ¿Por qué `get` y `put` en la misma transacción? | `actualizarOrden`: la transacción `readwrite` bloquea el store entre la lectura y la escritura, así nadie cambia el registro en medio. |
| ¿Por qué `folioOrden` como `keyPath` y no `autoIncrement`? | El folio se genera offline y es único; la API lo usa para idempotencia (si el `POST` se repite, no se duplica la orden). |
| ¿Cómo se cumple RN-07? | Guardia en `actualizarOrden` + los cambios de estatus solo entran por `registrarMovimiento` como transacción nueva en `bitacora_taller`. |
| ¿Por qué no Cache API o `localStorage` para el Outbox? | Cache API guarda pares Request/Response de `GET`; `localStorage` es síncrono y el SW no puede leerlo. IndexedDB es la única BD transaccional compartida entre `app.js` y `sw.js`. |
| ¿Qué es `rechazado` y por qué no se reintenta? | La API respondió 4xx: el dato es inválido y reintentarlo daría el mismo error eternamente. |
| Modificación en vivo: "agrega un índice por técnico" | Subir `DB_VERSION` a 2 y `if (event.oldVersion < 2) { tx.objectStore('outbox_ordenes').createIndex(...) }` ([guia-de-refactorizacion › Cambios de esquema en IndexedDB (tipo C)](../04-proceso/guia-de-refactorizacion.md#cambios-de-esquema-en-indexeddb-tipo-c)). |
