# I2 · Cómo se conserva una orden en IndexedDB

[Ruta de estudio](./README.md) · Siguiente: [Outbox](./02-outbox-y-bandeja.md)

Abre [db-helper.js](../../../client/js/helpers/db-helper.js) junto al [modelo de datos](../../02-arquitectura/modelo-de-datos.md). El helper no dibuja pantallas ni hace peticiones HTTP. Puede ser cargado tanto por `index.html` como por `importScripts` en el SW.

## 1. Abrir la base y crear el esquema

`abrirDB()` convierte `indexedDB.open(CONFIG.DB_NAME, CONFIG.DB_VERSION)` en una promesa.

| Evento | Acción |
|---|---|
| `onupgradeneeded` | Si la versión anterior es menor que 1, crea los stores e índices |
| `onsuccess` | Entrega la conexión y prepara `onversionchange` para cerrarla |
| `onerror` | Rechaza la promesa con el error de apertura |
| `onblocked` | Informa que otra conexión impide actualizar; marca la apertura bloqueada |

Si una apertura bloqueada obtiene conexión después, se cierra en vez de entregar una conexión de una petición ya rechazada. Subir `DB_VERSION` sin escribir una migración no crea por sí solo los cambios que falten.

| Store | `keyPath` | Índices | Uso |
|---|---|---|---|
| `catalogo_servicios` | `codigoServicio` | — | Servicios y tarifas offline |
| `clientes_frecuentes` | `idCliente` | `por_telefono` | Clientes descargados y nuevos |
| `outbox_ordenes` | `folioOrden` | `por_estatusSync`, `por_numeroSerie` | Recepción con cliente/equipo/fotos |
| `bitacora_taller` | `idMovimiento` | `por_folio`, `por_numeroSerie`, `por_estatusSync` | Movimientos y entregas para garantía |

El índice de serie de órdenes apunta a `equipo.numeroSerie`; el de bitácora apunta a `numeroSerie`. El equipo no necesita un quinto store porque forma parte del objeto de la orden.

## 2. El centro del wrapper: `ejecutar`

Esta función recibe stores, modo y callback de operación. Tras abrir la base, crea una transacción y devuelve una promesa cuyo resultado se resuelve en **`tx.oncomplete`**, incluso para las operaciones de lectura implementadas con este wrapper.

`observar(solicitud, alLeer)` conecta `request.onsuccess` con la extracción de resultados o con una operación dependiente. Si no se pasa callback, conserva `solicitud.result` para resolver al terminar la transacción. Si el callback lanza un error, `abortar()` revierte la transacción y rechaza.

Un `put.onsuccess` solo dice que esa petición tuvo éxito dentro de la transacción. Todavía puede fallar otra escritura del mismo conjunto. Por eso no se anuncia éxito antes de `tx.oncomplete`.

`tx.onerror`, `tx.onabort` y los errores de petición llevan el fallo a la promesa. `db.close()` pide cerrar la conexión cuando terminen las transacciones activas; no equivale a abortarlas ni a confirmar manualmente una escritura.

No introduzcas una espera de red dentro de la operación transaccional: las peticiones relacionadas se encadenan en los callbacks de IndexedDB para no dejar que la transacción se vuelva inactiva.

## 3. Operaciones genéricas

| Método | Modo y operación | Resultado útil |
|---|---|---|
| `guardar(store, objeto)` | `readwrite` + `put` | Clave del registro |
| `obtener(store, llave)` | `readonly` + `get` | Objeto o ausencia |
| `obtenerTodos(store)` | `readonly` + `getAll` | Arreglo de registros |
| `obtenerPorIndice(store, indice, valor)` | `readonly` + índice `getAll` | Coincidencias |
| `eliminar(store, llave)` | `readwrite` + `delete` | Finalización de la eliminación |
| `reemplazarTodos(store, items)` | `readwrite` + `clear` y varios `put` | Cantidad de elementos solicitados |

`put` permite insertar o reemplazar por clave; `add` falla si la clave ya existe. El catálogo se reemplaza en una sola transacción: si una escritura falla, el `clear` también se revierte.

## 4. Operaciones de negocio que agrupan stores

`guardarOrdenNueva(orden)` usa `outbox_ordenes` y `clientes_frecuentes` en la misma transacción. Guarda la recepción y el cliente embebido. Si falla cualquiera, no debe quedar un resultado parcial de esa operación.

`registrarMovimiento(movimiento)` añade el movimiento con `add` y lee la orden dentro de otra transacción compartida. Si la orden existe, actualiza su estado operativo, descuenta el pago usando centavos y, cuando corresponde, prueba funcional y fecha de entrega. Si no existe, lanza un error y aborta también la inserción del movimiento.

La recepción original permanece intacta. La validación del siguiente estatus pertenece al dominio de I4; este helper aporta consistencia transaccional y no reemplaza esa validación.

## 5. Incorporación remota y RN-07

`incorporarOrdenServidor(orden)` consulta por folio y solo inserta si no hay copia local. La decisión ocurre dentro de la transacción: una descarga tardía no debe sobreescribir una orden local que apareció mientras se consultaba la API.

`actualizarOrden(folio, cambios)` hace lectura y modificación en una transacción. En el código actual, **cualquier cambio no vacío** sobre una orden `sincronizado` se rechaza con `codigo: 'RN-07'`. Además, no permite cambiar su folio. No lo presentes como una función que acepta cambios arbitrarios de saldo o estatus en recepciones sincronizadas.

Los cambios legítimos usan métodos específicos: `registrarMovimiento` para el estado operativo y `marcarOrden`/`marcarMovimiento` para resultados de envío.

## 6. Estados y consultas para la sincronización

`marcarRegistro()` actualiza `estatusSync`, motivo y fecha de sincronización. Un motivo de rechazo se conserva cuando el estado es `rechazado`; un envío correcto registra `Date.now()`.

`obtenerPendientes()` consulta ambos índices por `pendiente` mediante `Promise.all` y ordena los movimientos por fecha. No los envía: le entrega a I3 `{ ordenes, movimientos }`.

`buscarEntregasPorSerie()` usa el índice de bitácora y conserva entregas no rechazadas. I4 decide si su fecha permite garantía. `guardarEntregasServidor()` convierte órdenes entregadas en movimientos con una clave estable `SRV-` más folio; repetir la hidratación no debe duplicar esa entrada con la misma clave.

## 7. Qué debes señalar al explicar atomicidad

Usa como ejemplo una orden con su cliente: son dos objetos y dos stores, pero una sola unidad de escritura. Después explica un movimiento con una orden inexistente: el helper aborta y tampoco debe quedar el movimiento. Finalmente, muestra que `.then(...)` del llamador se ejecuta después del final de la transacción, no después de un `put` aislado.
