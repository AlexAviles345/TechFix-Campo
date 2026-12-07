# I4 · Del detalle de una orden al panel de taller

[Ruta de estudio](./README.md) · Anterior: [recepción](./01-dominio-y-recepcion.md) · Siguiente: [pruebas](./03-pruebas-y-defensa.md)

## 1. Cómo se carga una orden

En [vista-orden.js](../../../client/js/ui/vista-orden.js), `montar()` recibe `params.folio` del router. `cargar()` busca primero con `DBHelper.obtener`. Solo si no existe copia local consulta `ApiClient.obtenerOrden()`; ese GET puede usar Network First en el SW.

Una orden remota se presenta como sincronizada, aunque el cuerpo del servidor no incluya los estados específicos de este teléfono. Los movimientos remotos se unen con los locales por `idMovimiento`; en coincidencia gana el local, que conserva su estado de envío.

La vista muestra datos de recepción de solo lectura. La protección visual se complementa con la guardia de IndexedDB y la API. Ocultar controles no sería suficiente por sí solo para garantizar RN-07.

## 2. El dominio del cambio de estatus

En [estatus.js](../../../client/js/domain/estatus.js), `LISTA` define `recibido → diagnostico → reparado → entregado`. `siguiente()` devuelve el siguiente o `null`. `validarTransicion()` rechaza saltos, retrocesos, estados desconocidos y cambios posteriores a entrega.

Además valida el pago: finito, no negativo y no mayor al saldo. Para entregar exige saldo restante exactamente cero en centavos y `pruebaFuncional.confirmada === true`. Si faltan varias condiciones, combina los motivos. La casilla no es una fotografía de salida: el enunciado especifica confirmación de prueba funcional y el proyecto la representa según D-04.

## 3. Del formulario a un movimiento

`mostrarFormulario()` crea nota y, para entrega, pago, casilla y observaciones. Puede reconstruir el formulario conservando su borrador tras refrescos.

`construirMovimiento()` forma el registro con UUID, folio, serie, estados anterior/nuevo, fecha, técnico, pago, prueba y estado de sincronización. `registrarCambio()` valida el resultado antes de enviarlo y conserva un intento por folio en `cambiosPendientes`.

El intento conserva identidad y datos para reintentar. La variable `guardando` impide confirmaciones simultáneas; el mapa por folio evita mezclar el intento de una orden con la que se abrió después.

## 4. Relectura, importación y reintento

`guardarCambio(intento)`:

1. Busca el UUID en bitácora: si ya se guardó, usa ese resultado.
2. `asegurarOrdenLocal()` recupera la orden actual; si vino de API, usa `incorporarOrdenServidor()`.
3. Vuelve a validar la transición contra esa orden local actualizada.
4. Solo entonces llama `OutboxService.registrarCambioEstatus()`.
5. Libera el intento al concluir o al detectar que la transición local cambió; conserva intentos ante un fallo que permita reintentar el mismo registro.

La incorporación de servidor no reemplaza una copia local que apareció durante la descarga. La relectura evita aplicar un formulario construido con un estado viejo. En `finally`, se recarga el folio apropiado sin perder un formulario perteneciente a otra orden.

Los datos originales permanecen protegidos; los movimientos cambian la operación del taller. Una orden sincronizada puede mostrar diagnóstico local con un movimiento pendiente. I3 enviará primero la recepción cuando haga falta y luego los movimientos en secuencia.

## 5. De dónde obtiene datos el panel

Abre [vista-taller.js](../../../client/js/ui/vista-taller.js). `cargarDatos()` pide un historial limitado a 50 resultados y lee órdenes locales en paralelo. Cada fuente conserva un indicador `ok`; un arreglo vacío válido no es lo mismo que una fuente fallida.

`unirOrdenes()` agrupa por folio. La copia con estado de reparación más avanzado gana; con empate permanece la remota. Una copia local rechazada no reemplaza una remota válida. Las remotas sin `estatusSync` se interpretan como sincronizadas.

El resultado describe lo que está disponible: historial consultado, su posible copia HTTP y registros locales. No es necesariamente toda la historia de la empresa. El límite de 50 órdenes consultadas es distinto del FIFO de 25 respuestas de caché y de los registros locales.

## 6. Cómo se calculan las métricas

[metricas.js](../../../client/js/domain/metricas.js) no descarga datos ni dibuja barras. Recibe las órdenes ya combinadas y devuelve resultados nuevos. `vigentes()` excluye las rechazadas de todos los cálculos.

| Método | Cálculo | Caso importante |
|---|---|---|
| `cargaPorEstatus` | Cuenta órdenes con estados conocidos y total | No contabiliza un estado desconocido como recibido |
| `refaccionesRequeridas` | Agrupa servicios con refacción por código, suma cantidad y costo en centavos | Excluye órdenes entregadas; cuenta servicios que requieren pieza, no un inventario físico independiente |
| `tiempoPromedioAtencionHoras` | Promedia `(fechaEntrega - fechaRecepcion) / 3600000`, global y por tipo, a un decimal | Solo entregadas con fechas numéricas válidas; sin muestras devuelve `null` |
| `fallasRecurrentes` | Cuenta servicios cotizados y tipos de equipo; devuelve un top | Es una aproximación por servicios/tipos, no análisis automático del texto libre de la falla |

Los grupos usan objetos sin prototipo para aceptar claves como `constructor`. Los empates se ordenan por texto para resultados estables. Fechas vacías o nulas no se convierten en tiempos falsos desde 1970.

## 7. Cómo se presentan resultados incompletos

`renderizar()` muestra avisos cuando falta API o IndexedDB. Si fallan ambas fuentes, no dibuja ceros como si se hubiera comprobado que el taller está vacío. Si falta una fuente, explica la parcialidad de los datos conservados.

Las secciones llaman a `Metricas` y construyen tarjetas, tablas y barras CSS. Un promedio `null` se presenta como falta de datos, no como cero horas reales.

`refrescar()` usa un número de consulta para ignorar respuestas antiguas. El panel se refresca al volver la conexión y desde `app.js` al sincronizar. Ese listener `online` actualiza consultas del panel; no es el respaldo de envío de Outbox de I3. `desmontar()` retira su listener y evita pintados tardíos.

## 8. Recorrido para explicar la integración

Abre una orden de prueba reparada: sigue formulario → `Estatus.validarTransicion` → movimiento → Outbox → transacción de I2. Después abre taller: sigue dos fuentes → unión por folio → exclusión de rechazadas → cálculo puro → renderizado. Así puedes explicar el flujo sin recorrer cientos de líneas de creación de elementos.
