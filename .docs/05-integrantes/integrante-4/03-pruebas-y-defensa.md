# I4 · Casos de negocio, regresiones y defensa

[Ruta de estudio](./README.md) · [Matriz oficial del proyecto](../../06-calidad/matriz-de-pruebas.md)

## 1. Qué ejecutar y qué leer

Desde `server/`:

```bash
npm run check:async
node --test test/pwa.negocio.test.js test/pwa.recepcion.test.js test/pwa.orden.test.js test/pwa.taller.test.js
```

| Suite | Qué debes localizar |
|---|---|
| [Negocio](../../../server/test/pwa.negocio.test.js) | Límites de garantía/anticipo, acumulación de errores, borrador sin folio y rechazo antes de generar identidad |
| [Recepción](../../../server/test/pwa.recepcion.test.js) | Cambios de serie, fallos de garantía, catálogo actualizado, doble toque y reintentos |
| [Detalle](../../../server/test/pwa.orden.test.js) | Entrega inválida, movimiento estable, salida de vista y copia concurrente |
| [Taller](../../../server/test/pwa.taller.test.js) | Métricas, fechas, centavos, duplicados, fuentes caídas y consultas antiguas |

Las pruebas de vistas usan DOM y servicios simulados. La [matriz de navegador](../../../server/test/browser/matriz-reglas.cjs) recorre P-01…P-21 con UI, SW, IndexedDB y Outbox reales, cámara/GPS simulados. Consulta sus instrucciones para preparar el entorno. No sustituyas las pruebas físicas por esa evidencia.

## 2. Ejercicios sin guardar ni enviar registros

En la consola de la PWA puedes usar objetos sintéticos para probar las funciones de dominio. Este ejemplo no escribe en la base ni llama a la API:

```javascript
const serviciosEnsayo = [{
  codigoServicio: 'ENSAYO', descripcion: 'Servicio de práctica',
  costoManoObra: 450, costoRefaccionBase: 1200,
  tiempoEstimadoHoras: 2, aplicaGarantia: true
}];
const cotizacionEnsayo = Cotizador.calcular(serviciosEnsayo, { esGarantia: false });
console.log(cotizacionEnsayo.costoTotal, cotizacionEnsayo.anticipoMinimo);
console.log(Cotizador.validarAnticipo(cotizacionEnsayo, 400));
console.log(Cotizador.validarAnticipo(cotizacionEnsayo, 495));
console.log(Cotizador.calcular(serviciosEnsayo, { esGarantia: true }));
```

Esperado: total 1650, mínimo 495; anticipo 400 inválido y 495 válido con saldo 1155. En garantía, total 1200 y mano de obra cero, según D-03.

Prueba también `Estatus.validarTransicion` con objetos sintéticos: recibido → reparado debe rechazarse; reparado → entregado necesita pago que liquide y prueba funcional confirmada. No necesitas generar movimientos persistentes para explicar esos cálculos.

## 3. Casos que debes ensayar desde la interfaz

Usa un perfil y una API de prueba para los casos que creen o cambien registros.

| Escenario | Qué debe ocurrir |
|---|---|
| Confirmar sin fotos o intentar una cuarta | Bloqueo por mínimo/máximo; mensajes de RN-01 |
| Taller frente a domicilio | Se omite ubicación en taller; domicilio exige GPS válido o manual |
| Entrega previa hace 29 días frente a 30 exactos | Garantía solo dentro de la ventana estricta |
| Total 1500 frente a 1650 | Sin anticipo obligatorio en el primero; mínimo 495 en el segundo |
| Cambiar de serie durante consulta pendiente | No aplica la garantía de la serie anterior |
| Fallar consulta de garantía | Bloquea avance con opción de reintento |
| Actualizar precio antes de confirmar | Pide revisar el resumen; no genera una orden con lo anterior sin advertir |
| Fallar escritura y reintentar | Misma identidad y datos; no duplica por regenerar folio/UUID |
| Entregar con saldo o sin prueba | Explica motivo y no registra el movimiento inválido |
| Panel sin una o ambas fuentes | Advierte parcialidad o falta de datos; no inventa un taller vacío |

Para cada caso busca el nombre de la prueba que lo respalda y explica la diferencia entre bloqueo de UI, validador del dominio, transacción local y validación de la API.

## 4. Preguntas de defensa

| Pregunta | Qué debes explicar y señalar |
|---|---|
| ¿Por qué centavos enteros? | Evita errores de representación decimal en sumas y comparaciones. `Cotizador` y `Estatus`. |
| ¿Cuándo se genera el folio? | Después de validar un borrador; el resumen no lo genera. `Orden.preparar`/`crear`. |
| ¿Cómo se detecta garantía sin red? | Entregas hidratadas en bitácora, índice por serie y cálculo temporal. |
| ¿Garantía significa refacciones gratis? | La decisión actual D-03 deja mano de obra cero y cobra refacciones; requiere confirmar interpretación. |
| ¿Por qué revalidar antes del movimiento? | El estado local pudo cambiar mientras se consultaba o se completaba el formulario. `guardarCambio`. |
| ¿Por qué no editar directamente la recepción? | RN-07 conserva evidencia; cada avance es otro registro con estado de envío. |
| ¿La gráfica incluye toda la empresa? | Resume las fuentes consultadas y locales; el listado remoto está limitado. `cargarDatos`. |
| ¿Qué son fallas recurrentes aquí? | Frecuencia de servicios y tipos de equipo; no inferencia del texto libre. `fallasRecurrentes`. |

## 5. Guion individual y modificación de práctica

En 90 segundos reparte: cotización/garantía (25), validación y folio (20), estatus y recepción protegida (25), métricas y evidencia (20). Para la demo conjunta ensaya recepción, confirmación y panel con los demás integrantes.

Como ejercicio local, localiza cómo cambiar el porcentaje/umbral de anticipo. Explica que habría que coordinar `CONFIG`, validación de API, pruebas y documentación; subir `VERSION` si cambia el cliente precargado. Restaura las reglas exigidas después del ensayo. No basta con modificar una etiqueta visible para cambiar una regla.
