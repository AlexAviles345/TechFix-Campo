# I2 · De confirmar una recepción a verla en la bandeja

[Ruta de estudio](./README.md) · Anterior: [IndexedDB](./01-indexeddb-y-transacciones.md) · Siguiente: [pruebas](./03-pruebas-y-defensa.md)

Abre [outbox-service.js](../../../client/js/services/outbox-service.js) y [vista-bandeja.js](../../../client/js/ui/vista-bandeja.js).

## 1. Qué hace el Outbox del proyecto

El patrón mantiene registros con un estado que permite recuperar y reintentar envíos. En esta implementación, una nueva recepción primero intenta enviarse; después se conserva en IndexedDB con el resultado. No describas el flujo como «siempre guardar antes de cualquier petición», porque eso no coincide con `registrarOrden()`.

```text
VistaRecepcion.confirmar
  → Orden.crear: validación y folio
  → OutboxService.registrarOrden
      → SyncHelper.enviarOrden
      → clasificar resultado
      → DBHelper.guardarOrdenNueva
      → programar sync si quedó pendiente
      → devolver folio y estado a la vista
```

La vista no considera el registro durable si IndexedDB falla. Conserva el intento en memoria y muestra un error. Esto es distinto de una recepción ya guardada que solamente espera conectividad.

## 2. Cómo se clasifican los resultados

`intentarEnvio(enviar)` ejecuta la función dentro de una cadena de promesas y convierte el resultado HTTP en un estado local. `aplicarResultado()` coloca estado, motivo y fecha en el registro.

| Resultado del helper de envío | Estado local | Qué significa |
|---|---|---|
| Promesa resuelta | `sincronizado` | La API aceptó el envío |
| Error con `tipo: 'rechazo'` | `rechazado` | El dato fue rechazado definitivamente; mostrar motivo |
| Otro error de envío | `pendiente` | Se conserva para reintentar |

I3 distingue fallos de conexión, 5xx, 408 y 429 de rechazos definitivos. El Outbox consume esa clasificación, no vuelve a interpretar todos los códigos HTTP.

El `.catch` que clasifica el envío está **antes** de la escritura de IndexedDB. Si se trasladara al final y convirtiera cualquier error en pendiente, un fallo de almacenamiento podría parecer una orden correctamente guardada sin red.

## 3. Guardar una orden

Después de `intentarEnvio`, `registrarOrden()` llama `DBHelper.guardarOrdenNueva()`. Esa transacción conserva orden y cliente. Si queda pendiente, solicita `SyncCliente.programarSincronizacion()`.

Registrar la tarea de sincronización no equivale a enviarla. El método de programación de I3 evita rechazar y limita cuánto espera la pantalla; si el navegador no ofrece Background Sync, el respaldo se configura desde `SyncCliente.iniciar()`.

Al terminar, el Outbox devuelve `{ folio, estatusSync }`. La vista usa ese resultado para presentar un mensaje y navegar. No confundas ese objeto pequeño de resultado con la orden completa guardada.

## 4. Guardar movimientos y respetar dependencias

`registrarCambioEstatus(movimiento)` primero lee la orden:

1. Si no existe, falla.
2. Si fue rechazada, clasifica también el movimiento como rechazado y explica por qué no se envió.
3. Si la orden sigue pendiente, el movimiento espera: la API todavía no conoce su recepción.
4. Si ya está sincronizada, consulta si existen movimientos pendientes del mismo folio. Si existen, el nuevo también espera.
5. Si no hay dependencia pendiente, intenta enviar el movimiento.

Un movimiento aceptado o pendiente se guarda con `registrarMovimiento()`: bitácora y actualización operativa se escriben juntas. Un movimiento rechazado se guarda solo en bitácora para mostrar el motivo; no se aplica su cambio a la orden.

Un cambio local pendiente puede reflejarse en el estado operativo de la orden mientras su recepción conserva `estatusSync: 'sincronizado'`. La fila del movimiento tiene su propio estado de envío.

## 5. Qué consulta la bandeja

`obtenerBandeja()` hace tres lecturas con `Promise.all`: todas las órdenes, movimientos pendientes y movimientos rechazados. Une y ordena estos últimos por fecha. Los movimientos sincronizados no se listan en esta sección de pendientes/rechazos, aunque siguen en la bitácora y pueden verse en el historial del detalle.

La bandeja no descarga el listado del servidor para construir estos datos: representa el almacenamiento de este dispositivo. El panel de taller tiene una combinación de fuentes diferente, que pertenece a I4.

## 6. Cómo dibuja y actualiza la vista

`montar(contenedor)` crea título, contadores, listas y mensaje, conserva las referencias en `vista` y llama `refrescar()`.

- `crearFila(orden)` presenta folio, cliente, equipo, fecha y badge; en rechazos añade el motivo.
- `crearFilaMovimiento(movimiento)` presenta origen/destino del estatus, fecha y estado de envío.
- `renderizar()` calcula contadores **de órdenes**, rellena ambas listas y muestra el estado vacío si corresponde.
- Los folios enlazan a `#/orden/:folio`, con el valor codificado.
- Los textos se asignan mediante `textContent`, sin interpretar datos de usuario como HTML.

`refrescar()` incrementa el número `consulta`. Al resolver, solo dibuja si sigue siendo la consulta vigente. `desmontar()` incrementa ese número y pone `vista` en `null`; una respuesta que llegue tarde no intenta pintar una pantalla abandonada.

El refresco posterior a sincronizar se conecta desde `app.js`: I3 informa el resultado y la coordinación llama `VistaBandeja.refrescar()`. La vista desmontada responde con una promesa resuelta sin dibujar nada.
