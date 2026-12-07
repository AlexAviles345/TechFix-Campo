# Integrante 4 · Lógica de negocio, cotizador y panel de taller

> **Para estudiar el código integrado:** consulta la [ruta detallada del integrante 4](./integrante-4/README.md), con inventario de archivos, recepción, detalle/taller, pruebas y defensa. Este documento conserva las tareas y ejemplos de construcción; el flujo actual valida un borrador antes de generar el folio, como explica el manual.

> **De la actividad:** "Implementación del motor de reglas de cotización (mano de obra + refacciones + cálculo de anticipos/garantías), flujo de cambio de estatus de reparación y tablero de métricas de tiempos de atención y fallas recurrentes."

Eres quien convierte los módulos técnicos de los demás en **el sistema que usa el técnico**. Tu código de `domain/` son funciones puras (sin DOM, sin IndexedDB, sin `fetch`): reciben datos y regresan resultados. Eso te permite probarlas desde la consola desde el primer día, sin esperar a nadie, y explicarlas con claridad en el interrogatorio.

## Archivos que te pertenecen

```text
client/js/domain/orden.js           client/js/domain/cotizador.js
client/js/domain/reglas-negocio.js  client/js/domain/estatus.js
client/js/domain/metricas.js
client/js/ui/vista-recepcion.js     client/js/ui/vista-orden.js
client/js/ui/vista-taller.js
```

## Lo que expones (contrato)

`Orden`, `Cotizador`, `ReglasNegocio`, `Estatus`, `Metricas`, `VistaRecepcion`, `VistaOrden`, `VistaTaller` — firmas en [contratos-de-modulos](../02-arquitectura/contratos-de-modulos.md).

## Lo que consumes

- `CONFIG.REGLAS` (I1) — **nunca** escribas 1500, 0.30, 30, 50 o 200 directo en el código.
- `UI`, `Router`, `ApiClient.obtenerTecnicos / obtenerHistorialOrdenes / obtenerOrden` (I1).
- `DBHelper.obtenerTodos / buscarEntregasPorSerie / obtener / obtenerPorIndice` y `OutboxService.registrarOrden / registrarCambioEstatus` (I2).
- `PasoEvidencia`, `PasoUbicacion` (I3).

---

## Tareas en orden

### T4.1 · Cotizador y construcción de la orden — `feat/domain-cotizador`

**`cotizador.js` — RN-05 (y la parte de precio de RN-04):**

- Entrada: servicios seleccionados del catálogo (objetos completos de `catalogo_servicios`) y `{ esGarantia }`.
- Todos los cálculos en **centavos enteros** (`Math.round(pesos * 100)`) y se regresan en pesos (D-07).
- Por servicio: `costoManoObra = esGarantia ? 0 : servicio.costoManoObra`; `costoRefaccion = servicio.costoRefaccionBase` (D-03).
- `costoTotal = Σ manoObra + Σ refacciones`. **No existe forma de editar tarifas** desde la UI: siempre se recalcula desde el catálogo.
- `requiereAnticipo = !esGarantia && costoTotal > CONFIG.REGLAS.ANTICIPO_UMBRAL`.
- `anticipoMinimo = requiereAnticipo ? ceil(costoTotal × 0.30) : 0` (redondeo hacia arriba al centavo).
- `validarAnticipo(cotizacion, anticipoPagado)`: `anticipoPagado` entre `anticipoMinimo` y `costoTotal`; `saldoPendiente = costoTotal - anticipoPagado`.

**`orden.js`:**

- `generarFolio(ahoraMs)`: `'TFC-' + AAMMDD + '-' + HHMM + '-' + 4 caracteres de crypto.randomUUID()` en mayúsculas. Único sin red y legible para el cliente.
- `crear(datosAsistente)`: arma la `OrdenServicio` completa de [modelo-de-datos › OrdenServicio (outbox_ordenes)](../02-arquitectura/modelo-de-datos.md#ordenservicio-outbox_ordenes) con `estatusReparacion: 'recibido'`, `estatusSync: 'pendiente'`, `fechaRecepcion: Date.now()`.

**Aceptación (casos para la consola):**

| Caso | Resultado esperado |
|---|---|
| Servicios por $1,500.00 exactos | `requiereAnticipo: false` (la regla dice **mayor** a $1,500) |
| Servicios por $1,650.00 | `anticipoMinimo: 495.00` |
| $1,650.00 con `esGarantia: true` | Mano de obra $0.00, `requiereAnticipo: false` |
| Anticipo $400 sobre $1,650 | `validarAnticipo` → inválido con mensaje |
| 0.1 + 0.2 en precios | Sin errores de redondeo (centavos) |

### T4.2 · Reglas de negocio y estatus — `feat/domain-reglas-estatus`

**`reglas-negocio.js`:**

- `validarEvidencia(fotos)` — RN-01: entre `FOTOS_MIN` y `FOTOS_MAX`.
- `determinarGarantia(entregasPrevias, ahoraMs)` — RN-04: de las entregas (las da `DBHelper.buscarEntregasPorSerie`), tomar la más reciente; si `ahoraMs - fecha < GARANTIA_DIAS × 86 400 000` → `{ esGarantia: true, folioOrigen }`.
- `validarUbicacion(tipoRecepcion, geo)` — RN-03: si es `domicilio`, debe existir `geo`; si `geo.alerta`, `notaAclaratoria` no vacía; si `metodo === 'manual'`, calle y colonia.
- `validarOrdenCompleta(orden)`: ejecuta todas las validaciones (incluye `Cotizador.validarAnticipo`) y regresa **todos** los errores juntos, no solo el primero.
- `esRecepcionEditable(orden)` — RN-07: `orden.estatusSync !== 'sincronizado'`.

**`estatus.js`:**

- `LISTA = ['recibido', 'diagnostico', 'reparado', 'entregado']`, `siguiente(actual)`.
- `validarTransicion(orden, nuevo, datos)`: solo se permite el siguiente (D-05). Para `entregado` — **RN-06**: `orden.saldoPendiente - (datos.pagoRecibido || 0) === 0` **y** `datos.pruebaFuncional.confirmada === true`.

**Aceptación:** entrega a los 29 días → garantía; a los 31 → no; `recibido → reparado` → inválido; `reparado → entregado` con saldo → inválido con mensaje claro.

### T4.3 · Asistente de recepción — `feat/recepcion-asistente`

Vista `#/recepcion` con los 6 pasos de [arquitectura-cliente › Asistente de recepción (#/recepcion)](../02-arquitectura/arquitectura-cliente.md#asistente-de-recepción-recepcion). El estado del asistente vive en un objeto en memoria (nada de `localStorage`).

- **Paso 1 – Cliente y técnico:** buscar en `clientes_frecuentes` por nombre o teléfono; o capturar cliente nuevo (`idCliente` temporal `'CLI-' + uuid`, `latitudDomicilio/longitudDomicilio: null`). Técnicos activos desde `ApiClient.obtenerTecnicos()` (viene de Cache API offline). Elegir `tipoRecepcion`.
- **Paso 2 – Equipo:** al salir del campo `numeroSerie` → `DBHelper.buscarEntregasPorSerie` → `ReglasNegocio.determinarGarantia` → si aplica, aviso visible *"Reingreso por garantía (orden TFC-...). Mano de obra $0.00"*. Accesorios como casillas + "otro". Condición estética obligatoria.
- **Paso 3:** montar `PasoEvidencia` (I3). Mientras no exista, un marcador que regrese una foto falsa.
- **Paso 4:** montar `PasoUbicacion` (I3) solo si es domicilio; si no, saltarlo.
- **Paso 6 – Confirmación** (el 5 es T4.4): resumen, `validarOrdenCompleta`, lista de errores si los hay.
- "Siguiente" valida el paso actual; "Atrás" no pierde datos; `desmontar()` desmonta el paso activo (apaga la cámara).

### T4.4 · Cotización y confirmación — `feat/recepcion-cotizacion`

- **Paso 5:** catálogo desde IndexedDB (`DBHelper.obtenerTodos('catalogo_servicios')`) con buscador; agregar/quitar servicios; tabla con mano de obra, refacción y `aplicaGarantia`; totales **solo lectura**; campo `anticipoPagado` (visible/obligatorio cuando `requiereAnticipo`, con el mínimo sugerido); saldo automático.
- **Confirmar:** `Orden.crear` → `validarOrdenCompleta` → `OutboxService.registrarOrden` → toast con folio y estado (*"Orden TFC-... guardada sin conexión; se enviará automáticamente"* / *"...sincronizada"*) → limpiar asistente → `#/bandeja`.
- Botón de confirmar deshabilitado mientras se procesa (evita doble envío por doble toque).

**Aceptación (hito M2):** el guion de la demo de [guion-de-defensa › Guion de la demostración (5 minutos)](../06-calidad/guion-de-defensa.md#guion-de-la-demostración-5-minutos) corre completo en Modo Avión.

### T4.5 · Detalle de orden y cambio de estatus — `feat/estatus-detalle-orden`

- Vista `#/orden/:folio`: buscar primero en IndexedDB; si no está, `ApiClient.obtenerOrden(folio)` (Network First).
- Datos de recepción (fotos, serie, coordenadas, cotización) **en solo lectura**; si está `sincronizado`, mostrar "Datos de recepción bloqueados (RN-07)".
- Botón "Avanzar a <siguiente estatus>". Para `entregado`: formulario con `pagoRecibido` (prellenado con el saldo), casilla **"Prueba funcional realizada"** + observaciones → `Estatus.validarTransicion` → `OutboxService.registrarCambioEstatus(movimiento)` con `idMovimiento: crypto.randomUUID()`.
- Historial de movimientos (`bitacora_taller` por `por_folio`) con su `estatusSync`.

**Aceptación:** no hay ningún control que permita editar fotos, serie o coordenadas; entregar con saldo o sin prueba funcional muestra el motivo y no crea movimiento.

### T4.6 · Panel de taller — `feat/taller-panel`

- Datos: `ApiClient.obtenerHistorialOrdenes({ limite: 50 })` (Network First; offline sale de caché) **unidos** con las órdenes locales de `outbox_ordenes` (sin duplicar por folio). Si todo falla, solo locales y un aviso "Datos sin conexión".
- `metricas.js` (puras):
  - `cargaPorEstatus` → tarjetas: recibidos / en diagnóstico / reparados / entregados (**carga de trabajo entrante**, falla 4 del planteamiento).
  - `refaccionesRequeridas` → servicios con refacción en órdenes no entregadas, agrupados y contados.
  - `tiempoPromedioAtencionHoras` → promedio de `fechaEntrega - fechaRecepcion` de las entregadas (global y por tipo de equipo).
  - `fallasRecurrentes(ordenes, 5)` → servicios más cotizados y tipos de equipo más frecuentes.
- Barras hechas con CSS (`width: N%`). **Sin librerías de gráficas.**
- Tabla de historial con enlace a `#/orden/:folio`.

### T4.7 · Matriz de pruebas de reglas

Ejecutar la [matriz por regla](../06-calidad/matriz-de-pruebas.md#matriz-de-pruebas-por-regla-de-negocio), registrar resultados y abrir `fix/...` para lo que falle (si el error está en el módulo de otro integrante, abre Issue y asígnaselo).

---

## Errores típicos

- Calcular con flotantes (`0.1 + 0.2 !== 0.3`) → usar centavos.
- Escribir reglas en la vista en lugar de en `domain/` → no se pueden probar ni reutilizar, y la API no tiene contra qué compararlas.
- `innerHTML` con texto que escribió el usuario (nombre, falla) → usar `textContent`.
- Olvidar `desmontar()` del paso de cámara al salir del asistente → el sensor queda encendido.
- Permitir doble toque en "Confirmar" → dos órdenes con folios distintos para el mismo equipo.

## Preparación para la defensa

| Pregunta probable | Qué señalar |
|---|---|
| ¿Cómo se calcula el total y el anticipo? | `Cotizador.calcular`: suma desde el catálogo en centavos, umbral `> 1500` y `ceil(total × 0.30)`; garantía excluye anticipo. |
| ¿Cómo detectas un reingreso por garantía? | Paso 2 → `buscarEntregasPorSerie` (índice `por_numeroSerie` de `bitacora_taller`) → `determinarGarantia` (< 30 días). Explicar que las entregas del servidor llegan por `guardarEntregasServidor`. |
| ¿Por qué no se puede entregar con saldo? | `Estatus.validarTransicion` (RN-06) + la API lo re-valida (422). |
| ¿Por qué un cambio de estatus es un movimiento nuevo y no una edición? | RN-07: la recepción sincronizada es evidencia de auditoría; el movimiento se encola y sincroniza como transacción independiente. |
| ¿Por qué el dominio son funciones puras? | Se prueban en consola sin DOM ni BD, y la misma lógica se puede auditar contra la validación del servidor. |
| Modificación en vivo: "el anticipo ahora es 40 % arriba de $2,000" | `CONFIG.REGLAS.ANTICIPO_PORCENTAJE` y `ANTICIPO_UMBRAL` + subir `VERSION` (y avisar al administrador de la API para su validación). |
