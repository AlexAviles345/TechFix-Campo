# Contratos públicos de los módulos

Qué expone cada archivo de `client/js/`. Dónde vive cada archivo y quién es su dueño está en [arquitectura-cliente](./arquitectura-cliente.md). Si cambias una firma, sigue [guia-de-refactorizacion › Protocolo para cambiar un contrato (tipo B)](../04-proceso/guia-de-refactorizacion.md#protocolo-para-cambiar-un-contrato-tipo-b).

Todas las funciones asíncronas **regresan una Promesa**. Ninguna usa `async/await`. Errores: se rechaza con un `Error` cuyo `message` es legible para el usuario y, cuando aplica, con propiedades extra (`codigo`, `tipo`, `status`).

## `CONFIG` — `js/config.js` (I1, worker-safe)

```javascript
const CONFIG = {
  API_BASE_URL,          // 'http://localhost:3000/api/v1' en localhost; 'https://<subdominio>.duckdns.org/api/v1' en otro caso
  DB_NAME: 'techfix-campo-db',
  DB_VERSION: 1,
  STORES: { CATALOGO: 'catalogo_servicios', CLIENTES: 'clientes_frecuentes',
            ORDENES: 'outbox_ordenes', BITACORA: 'bitacora_taller' },
  SYNC_TAG: 'sync-techfix',
  MENSAJES_SW: { SYNC_COMPLETADO: 'SYNC_COMPLETADO', SYNC_FALLIDO: 'SYNC_FALLIDO' },
  TTL_MS: { CATALOGO: 12 * 3600000, TECNICOS: 24 * 3600000, CLIENTES: 24 * 3600000 },
  HISTORIAL_LIMITE_FIFO: 25,
  REGLAS: {
    FOTOS_MIN: 1, FOTOS_MAX: 3, FOTO_ANCHO_MAX: 800, FOTO_CALIDAD: 0.7,     // RN-01, RN-02
    GEO_PRECISION_MAX_M: 50, GEO_DISTANCIA_MAX_M: 200,                       // RN-03
    GARANTIA_DIAS: 30,                                                       // RN-04
    ANTICIPO_UMBRAL: 1500, ANTICIPO_PORCENTAJE: 0.30                         // RN-05
  }
};
```

Ningún número mágico de las reglas se escribe fuera de `CONFIG.REGLAS`.

## `DBHelper` — `js/helpers/db-helper.js` (I2, worker-safe)

| Función | Regresa | Notas |
|---|---|---|
| `abrirDB()` | `Promise<IDBDatabase>` | Crea los 4 stores e índices en `onupgradeneeded`. |
| `guardar(store, objeto)` | `Promise<key>` | `put`. Resuelve en `tx.oncomplete`. |
| `obtener(store, key)` | `Promise<objeto \| undefined>` | |
| `obtenerTodos(store)` | `Promise<Array>` | |
| `obtenerPorIndice(store, indice, valor)` | `Promise<Array>` | `index.getAll(valor)` |
| `reemplazarTodos(store, items)` | `Promise<number>` | `clear()` + `put()` en **una** transacción. Para hidratar el catálogo. |
| `guardarOrdenNueva(orden)` | `Promise<folio>` | Transacción **multi-store** `['outbox_ordenes','clientes_frecuentes']`: guarda la orden y hace upsert del cliente. |
| `incorporarOrdenServidor(orden)` | `Promise<orden>` | Lee e inserta solo si no existe, en una transacción sobre `outbox_ordenes`. Conserva la copia local si apareció durante la consulta remota. La vista prepara la copia remota con `estatusSync: 'sincronizado'`. |
| `registrarMovimiento(movimiento)` | `Promise<idMovimiento>` | Transacción **multi-store** `['bitacora_taller','outbox_ordenes']`: agrega el movimiento y actualiza `estatusReparacion` / pagos de la orden. Resta pagos en centavos enteros (D-07). |
| `actualizarOrden(folio, cambios)` | `Promise<orden>` | **Guardia RN-07**: si la orden está `sincronizado` y `cambios` toca un campo protegido, rechaza con `codigo: 'RN-07'`. |
| `marcarOrden(folio, estatusSync, motivo?)` | `Promise<void>` | `pendiente` / `sincronizado` / `rechazado`. |
| `marcarMovimiento(id, estatusSync, motivo?)` | `Promise<void>` | Igual, sobre `bitacora_taller`. |
| `obtenerPendientes()` | `Promise<{ ordenes, movimientos }>` | Lo usa `SyncHelper`. |
| `buscarEntregasPorSerie(numeroSerie)` | `Promise<Array>` | Movimientos con `estatusNuevo === 'entregado'` de esa serie (para RN-04). |
| `guardarEntregasServidor(ordenes)` | `Promise<number>` | Convierte órdenes `entregado` del historial de la API en movimientos `origen: 'servidor'`, `estatusSync: 'sincronizado'` con `idMovimiento = 'SRV-' + folio`. Así RN-04 detecta garantías de equipos entregados desde otro teléfono. |

## `ApiClient` — `js/services/api-client.js` (I1)

| Función | Regresa | Estrategia en `sw.js` |
|---|---|---|
| `obtenerCatalogoServicios()` | `Promise<Array>` | Cache First + TTL 12 h |
| `obtenerTecnicos()` | `Promise<Array>` | Cache First + TTL 24 h |
| `obtenerClientes()` | `Promise<Array>` | Cache First + TTL 24 h |
| `obtenerHistorialOrdenes(filtros)` | `Promise<Array>` | Network First + FIFO 25 |
| `obtenerOrden(folio)` | `Promise<orden>` | Network First + FIFO 25 |
| `hidratarCatalogosLocales()` | `Promise<void>` | Si hay red: descarga catálogo y clientes (`DBHelper.reemplazarTodos` / `guardar`) y las entregas de los últimos 30 días (`obtenerHistorialOrdenes({ estatus: 'entregado', desde })` → `DBHelper.guardarEntregasServidor`). Se llama al arrancar la app; si falla, la app sigue con lo local. |

`ApiClient` solo hace `GET`. Los `POST` los hace `SyncHelper`.

Todas las respuestas de la API usan `{ error, statusCode, message, data }`; los errores agregan `timestamp`, `path`, `method`, `errorCode` y `details`. `ApiClient` devuelve `cuerpo.data`. `SyncHelper` clasifica primero con `Response.ok`/`Response.status` y usa `cuerpo.message` como motivo legible.

## `SyncHelper` — `js/helpers/sync-helper.js` (I3, worker-safe)

| Función | Regresa | Notas |
|---|---|---|
| `enviarOrden(orden)` | `Promise<respuesta>` | `POST /ordenes`. Si falla rechaza con `tipo: 'red' \| 'servidor' \| 'rechazo'` y `status`. |
| `enviarMovimiento(movimiento)` | `Promise<respuesta>` | `POST /ordenes/:folio/movimientos`. |
| `sincronizarOutbox()` | `Promise<resumen>` | Primero órdenes, después movimientos (un movimiento no se envía si su orden sigue pendiente). Usa `Promise.all`. Si quedan pendientes por error de red/5xx, **rechaza** para que el navegador reintente el `sync`. Tiene candado `sincronizando` para no correr dos veces en el mismo contexto. |

`resumen = { ordenesSincronizadas, ordenesRechazadas, movimientosSincronizados, movimientosRechazados, pendientes }`

## `SyncCliente` — `js/services/sync-cliente.js` (I3, solo ventana)

| Función | Notas |
|---|---|
| `programarSincronizacion()` | Si existe `SyncManager`: `navigator.serviceWorker.ready.then(reg => reg.sync.register(CONFIG.SYNC_TAG))`. Si no, no hace nada (lo cubre el fallback). |
| `iniciar({ alSincronizar })` | Escucha `message` del SW (`SYNC_COMPLETADO` / `SYNC_FALLIDO`) y muestra toast. Registra `window.addEventListener('online')` **solo si** `!('SyncManager' in window)`. En ese caso también intenta sincronizar al abrir la app si hay red. |

## `OutboxService` — `js/services/outbox-service.js` (I2)

| Función | Regresa | Flujo |
|---|---|---|
| `registrarOrden(orden)` | `Promise<{ folio, estatusSync }>` | `SyncHelper.enviarOrden()` → OK: `guardarOrdenNueva` con `sincronizado`. Error de red/5xx (`.catch`): guarda `pendiente` + `SyncCliente.programarSincronizacion()`. 4xx: guarda `rechazado` con motivo. |
| `registrarCambioEstatus(movimiento)` | `Promise<{ idMovimiento, estatusSync }>` | Igual que arriba pero con `registrarMovimiento` / `enviarMovimiento`. |
| `obtenerBandeja()` | `Promise<{ ordenes, movimientos }>` | Para la vista de bandeja. |

## `CameraHelper` — `js/helpers/camera-helper.js` (I3)

| Función | Regresa | Notas |
|---|---|---|
| `soportaCamara()` | `boolean` | `navigator.mediaDevices && getUserMedia` |
| `iniciarCamara(video, modo)` | `Promise<void>` | `modo`: `'environment'` (default) o `'user'`. Llama `detenerCamara()` antes. |
| `alternarCamara(video)` | `Promise<modo>` | `track.stop()` → cambia `facingMode` → reinicia. |
| `capturarFoto(video)` | `Promise<dataURL>` | `<canvas>` oculto, ancho ≤ 800 px, `toDataURL('image/jpeg', 0.7)`; **apaga la cámara** al terminar. |
| `detenerCamara(video)` | `void` | `getTracks().forEach(t => t.stop())` y `video.srcObject = null`. |

## `GeoHelper` — `js/helpers/geo-helper.js` (I3)

| Función | Regresa | Notas |
|---|---|---|
| `consultarEstadoPermisoGeo()` | `Promise<'granted'\|'denied'\|'prompt'>` | Permissions API protegida con `.catch(() => 'prompt')`. |
| `obtenerUbicacionActual(opciones)` | `Promise<{ latitud, longitud, precisionMetros, timestamp }>` | Rechaza con `Error` + `code` (1, 2, 3). |
| `calcularDistanciaMetros(lat1, lon1, lat2, lon2)` | `number` | Fórmula de Haversine. |
| `evaluarVisitaDomiciliaria(lectura, domicilio)` | `{ precisionValida, distanciaMetros, alerta }` | `alerta = 'ubicacion_discrepante'` si `precision ≤ 50` y `distancia > 200`. |

## `PasoEvidencia` / `PasoUbicacion` — `js/ui/` (I3)

```javascript
PasoEvidencia.montar(contenedor, { fotos: [], alCambiar: function (fotos) {} });
PasoEvidencia.desmontar();   // apaga la cámara si estaba encendida

PasoUbicacion.montar(contenedor, {
  domicilio: { latitud, longitud },          // del cliente
  alCambiar: function (geolocalizacionRecepcion) {}
});
PasoUbicacion.desmontar();
```

## Dominio (I4, funciones puras)

```javascript
Orden.generarFolio(ahoraMs)                         // 'TFC-261203-1432-A7K2'
Orden.preparar(datosAsistente)                      // borrador sin folio para mostrar y validar el resumen
Orden.crear(datosAsistente)                          // valida el borrador y después genera el folio; lanza RECEPCION_INVALIDA si falla

Cotizador.calcular(serviciosSeleccionados, { esGarantia })
  // → { serviciosCotizados, subtotalManoObra, subtotalRefacciones, costoTotal,
  //     requiereAnticipo, anticipoMinimo }
Cotizador.validarAnticipo(cotizacion, anticipoPagado) // → { valido, mensaje, saldoPendiente }

ReglasNegocio.validarEvidencia(fotos)                          // RN-01 → { valida, mensaje }
ReglasNegocio.determinarGarantia(entregasPrevias, ahoraMs)     // RN-04 → { esGarantia, folioOrigen }
ReglasNegocio.validarUbicacion(tipoRecepcion, geolocalizacion) // RN-03 → { valida, mensaje }; nota obligatoria si discrepa
ReglasNegocio.validarBorrador(orden)                          // mismas reglas de recepción, todavía sin exigir folio
ReglasNegocio.validarOrdenCompleta(orden)                      // → { valida, errores: [] }
ReglasNegocio.esRecepcionEditable(orden)                       // RN-07

Estatus.LISTA                                         // ['recibido','diagnostico','reparado','entregado']
Estatus.siguiente(estatusActual)
Estatus.validarTransicion(orden, nuevoEstatus, datos) // RN-06 → { valida, mensaje }

Metricas.cargaPorEstatus(ordenes)
Metricas.tiempoPromedioAtencionHoras(ordenes)
Metricas.fallasRecurrentes(ordenes, top)
Metricas.refaccionesRequeridas(ordenes)
```

`Metricas` no modifica sus entradas y excluye las órdenes rechazadas. Las
refacciones se suman en centavos. Los promedios solo aceptan fechas numéricas,
finitas, no negativas y con entrega posterior o igual a la recepción; fechas
nulas o vacías no representan el año 1970. Sin entregas válidas, `global` es `null`.

## `UI` y `Router` (I1)

`VistaTaller` expone `montar(contenedor)`, `desmontar()` y `refrescar()`. Combina
las últimas 50 órdenes de la API con las locales por folio, conservando el estatus
más avanzado; con empate gana la API y una copia local rechazada no desplaza a una
orden aceptada del servidor. Se actualiza al recuperar la conexión y al terminar
la sincronización. Informa los fallos de cada fuente y, si ambas fallan, muestra
indisponibilidad en lugar de presentar ceros como carga real.

`VistaOrden` expone `montar(contenedor, { folio })`, `desmontar()` y
`refrescar(): Promise<void>`. La actualización conserva los campos de un cambio
abierto si el siguiente estatus sigue siendo válido. Un movimiento con fallo de
guardado local conserva UUID y datos para reintentarse al volver al mismo folio.
La finalización de un guardado no modifica ni atribuye su aviso a otro folio.

`VistaRecepcion` expone `montar(contenedor)`, `desmontar()`, `reiniciar()` y
`refrescarClientes(): Promise<void>`. Al terminar la hidratación inicial (también
si fue parcial), `app.js` llama a `refrescarClientes` para leer clientes y catálogo
ya guardados, actualizar las tarifas seleccionadas y revisar otra vez la garantía.
Conserva el estado y los buscadores. Si la vista está desmontada o hay un guardado
por finalizar, no modifica la recepción. Antes de enviar se revisan catálogo y
garantía; si cambió la cotización, se pide revisar el resumen y confirmar otra vez.
Un reintento tras fallo local conserva la orden, el folio y la fecha originales;
la captura queda bloqueada hasta terminar ese guardado.

```javascript
UI.toast(mensaje, tipo)          // tipo: 'info' | 'exito' | 'error' | 'aviso'
UI.cargando(texto) / UI.listo()
UI.moneda(numero)                // '$1,500.00'
UI.fecha(ms)                     // toLocaleString('es-MX')

Router.registrar('#/orden/:folio', VistaOrden);   // objeto con montar/desmontar
Router.iniciar();
Router.ir('#/bandeja');
```
