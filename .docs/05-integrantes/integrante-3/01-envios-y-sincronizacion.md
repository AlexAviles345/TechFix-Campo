# I3 · Cómo llegan los pendientes al servidor

[Ruta de estudio](./README.md) · Siguiente: [hardware](./02-camara-gps-y-prepermiso.md)

Abre [sync-helper.js](../../../client/js/helpers/sync-helper.js), [sync-cliente.js](../../../client/js/services/sync-cliente.js) y el bloque final de [sw.js](../../../client/sw.js).

## 1. Tres piezas diferentes

| Pieza | Contexto | Trabajo |
|---|---|---|
| `SyncHelper` | Ventana o worker | Enviar y procesar registros; sin DOM |
| `SyncCliente` | Ventana | Programar reintentos, escuchar mensajes y coordinar la UI |
| Evento `sync` de `sw.js` | Worker | Esperar el procesamiento y avisar a ventanas existentes |

El Outbox de I2 usa también `enviarOrden` y `enviarMovimiento` para el intento inmediato. `sincronizarOutbox()` procesa lo que ya quedó pendiente en IndexedDB.

## 2. Cómo hace un POST `enviar()`

La función construye la URL con `CONFIG.API_BASE_URL`, método POST, `Content-Type: application/json` y `JSON.stringify(cuerpo)`. Cuando existe `AbortController`, prepara un plazo de 20 segundos y limpia el temporizador en `finally`.

`fetch` rechaza ante un fallo de conexión o cancelación; un 422/500 normalmente llega como una respuesta HTTP y debe evaluarse con `respuesta.ok`. Por eso el helper revisa ambos caminos.

| Resultado | Clasificación |
|---|---|
| HTTP correcto | Lee JSON; si el cuerpo no se puede leer, conserva un objeto vacío |
| Rechazo de `fetch` | Error con `tipo: 'red'` |
| HTTP 5xx, 408 o 429 | Error con `tipo: 'servidor'`, reintentable |
| Otro HTTP no correcto | Error con `tipo: 'rechazo'`, con mensaje y status |

El Outbox y el procesador de pendientes usan `error.tipo` para decidir qué conservar. No todos los 4xx se tratan igual.

## 3. Por qué existe `ordenComoSeRecibio()`

Mientras el dispositivo estaba offline, la orden local pudo avanzar a diagnóstico o reparación. La API exige crear primero su recepción en `recibido` y después aplicar movimientos.

Antes de enviar una orden nueva, `ordenComoSeRecibio()` crea una copia con `recibido`, saldo inicial `total - anticipo`, sin prueba funcional y sin fecha de entrega. No destruye la copia local operativa. Los movimientos posteriores reconstruyen el avance en el servidor.

`enviarOrden()` usa esa copia en `/ordenes`. `enviarMovimiento()` usa `/ordenes/:folio/movimientos` y codifica el folio.

## 4. Cómo procesa el Outbox

Sigue `ejecutarSincronizacion()`:

1. `DBHelper.obtenerPendientes()` obtiene órdenes y movimientos.
2. Las órdenes se procesan con `Promise.all`.
3. Solo al terminar esa fase se procesan los movimientos.
4. Los movimientos se agrupan por folio; folios distintos pueden avanzar en paralelo.
5. Dentro de un folio se procesan en secuencia mediante `reduce` y promesas.

`leerEstadoOrden()` relee el resultado después de la fase de órdenes. Si está sincronizada, permite su grupo. Si sigue pendiente, sus movimientos esperan. Si fue rechazada o no existe, los movimientos se marcan rechazados sin enviarlos, con un motivo.

`sincronizarGrupo()` detiene los siguientes movimientos de ese folio cuando uno queda **pendiente**. No digas que detiene el grupo ante cualquier resultado: un rechazo definitivo se contabiliza y el código continúa con los siguientes.

`procesar()` intenta marcar el resultado local. Si el servidor aceptó pero falla el marcado en IndexedDB, conserva un resultado pendiente. Puede repetirse el POST; las claves de idempotencia del servidor deben evitar que ese reintento duplique la operación aceptada.

## 5. Resumen, rechazo y candado

El resumen cuenta órdenes/movimientos sincronizados o rechazados y registros pendientes. Si quedan pendientes, se lanza un error con `error.resumen`. Así el worker puede notificar el avance parcial y mantener el intento como fallido para un posible reintento del navegador.

`sincronizarOutbox()` comparte `sincronizacionEnCurso` entre llamadas simultáneas **del mismo contexto** y la libera en `finally`. No es un candado global entre ventana y worker ni entre teléfonos. La separación de mecanismos y la idempotencia completan la protección.

## 6. Registro desde la ventana

`soportaBackgroundSync()` exige Service Worker y `SyncManager`. `programarSincronizacion()` espera `navigator.serviceWorker.ready` y registra `CONFIG.SYNC_TAG`.

La pantalla espera como máximo el resultado de un `Promise.race` con un plazo de 3 segundos. Si devuelve `false` por plazo, el registro original puede seguir esperando y completarse después; no se cancela. El método captura fallos para que la UI no afirme que se perdió una orden ya guardada.

Al iniciar con soporte, `reprogramarSiHayPendientes()` revisa IndexedDB y vuelve a solicitar el registro si hace falta. No envía toda la cola desde el listener `online` de ventana en esa rama.

## 7. Evento `sync` y comunicación

```mermaid
sequenceDiagram
  participant V as Ventana
  participant SW as Service Worker
  participant DB as IndexedDB
  participant API as API
  V->>SW: Registrar sync-techfix
  SW->>DB: Leer pendientes al recibir sync
  SW->>API: Órdenes y después movimientos
  API-->>SW: Aceptación o error
  SW->>DB: Marcar resultados
  SW-->>V: postMessage con resumen, si hay ventana
```

El listener ignora etiquetas ajenas. `event.waitUntil()` recibe la cadena completa de `SyncHelper.sincronizarOutbox()`. En éxito notifica `SYNC_COMPLETADO`; en fallo notifica `SYNC_FALLIDO` y vuelve a lanzar el error. Capturarlo sin relanzar haría parecer terminado el trabajo del evento.

`notificarClientes()` usa `clients.matchAll()` y `postMessage`. El worker no puede modificar el DOM. `SyncCliente.alRecibirMensaje()` recibe el resumen, construye un mensaje claro y llama al callback que `app.js` usa para refrescar vistas. Si no hay ventana abierta, no se dibuja un toast en ese instante: la información importante está en IndexedDB.

## 8. Respaldo sin Background Sync

Si no hay soporte, `iniciar()` registra `online` y hace un intento al abrir si el navegador informa conectividad. Ese camino llama `sincronizarSinBackgroundSync()` y explica que los pendientes se reintentarán al reabrir o recuperar conexión.

El evento `online` que actualiza un badge o un panel no es automáticamente un segundo envío del Outbox. La condición importante es quién llama al motor de sincronización.

No prometas un segundo exacto de ejecución en segundo plano. El navegador decide cuándo ejecutar un sync registrado; el respaldo necesita una ventana viva o reabierta. El cierre total del navegador de escritorio probado en QA acredita persistencia, no la entrega física en segundo plano de un teléfono.
