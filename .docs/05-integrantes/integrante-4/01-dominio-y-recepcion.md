# I4 · De los datos capturados a una recepción válida

[Ruta de estudio](./README.md) · Siguiente: [detalle y taller](./02-detalle-estatus-y-taller.md)

## 1. Separación entre reglas y pantallas

La vista obtiene datos y muestra errores; el dominio decide cálculos y validez sin escribir en IndexedDB ni hacer `fetch`. `Cotizador`, `ReglasNegocio`, `Estatus` y `Metricas` permiten probar resultados a partir de entradas controladas.

La factoría `Orden` también usa reloj y aleatoriedad para la identidad; no conviene llamar estrictamente pura a la generación de folios. El parámetro `ahoraMs` permite controlar la fecha al probar.

## 2. Cómo calcula `Cotizador`

En [cotizador.js](../../../client/js/domain/cotizador.js), los servicios llegan como objetos del catálogo. El usuario elige servicios, no escribe una tarifa base.

1. `aCentavos()` redondea cada importe a entero.
2. `calcular()` copia cada servicio a `serviciosCotizados`, usando `costoRefaccionBase` como costo de refacción de la copia.
3. En garantía, pone la mano de obra de todos los servicios en cero y conserva el costo de refacciones (D-03).
4. Suma mano de obra y refacciones en centavos.
5. Exige anticipo si no hay garantía y el total es **mayor** que el umbral.
6. Calcula el mínimo con `Math.ceil(totalCentavos * porcentaje)` y devuelve importes en pesos.

| Entrada | Resultado |
|---|---|
| Total $1,500 exactos | No exige anticipo |
| Total $1,650 sin garantía | Mínimo $495; con ese anticipo, saldo $1,155 |
| Ese total con anticipo de $400 | Inválido |
| Servicios en garantía | Mano de obra cero; refacciones normales y sin anticipo obligatorio |

`validarAnticipo()` trata vacío como cero, rechaza importes no finitos/negativos y anticipos mayores al total. El mínimo se aplica cuando la cotización lo requiere. La decisión D-03 está documentada y debe confirmarse con el docente; no se añadió al enunciado original.

## 3. Las reglas antes de crear la identidad

Abre [reglas-negocio.js](../../../client/js/domain/reglas-negocio.js).

| Método | Qué comprueba |
|---|---|
| `validarEvidencia` | Entre 1 y 3 data URLs JPEG, con mensajes distintos por falta/exceso |
| `determinarGarantia` | Entrega previa más reciente, no futura, dentro de la ventana configurada |
| `validarUbicacion` | Datos válidos de GPS o manual para domicilio; nota cuando hay alerta |
| `validarBorrador` | Datos de recepción y coherencia de cotización, sin exigir folio |
| `validarOrdenCompleta` | Las mismas validaciones más presencia del folio |
| `esRecepcionEditable` | Informa si la recepción todavía no está sincronizada |

La garantía se obtiene de la bitácora local por número de serie. El cálculo actual compara milisegundos con `GARANTIA_DIAS * 86400000`, usando desigualdad estricta: a los 30 días exactos ya no aplica. Una entrega futura se ignora y no debe ocultar una entrega pasada válida.

El validador integral acumula errores de cliente, técnico, equipo, ubicación y cotización. Recalcula importes y saldo: no acepta un total incoherente solo porque la vista lo muestre. Está diseñado para una recepción nueva en `recibido`, no para revalidar arbitrariamente una orden ya entregada.

La validación de un prefijo JPEG no demuestra por sí sola que una foto se tomó en vivo: ese requisito se cumple a través del flujo de cámara y sus pruebas. La compresión pertenece al helper de I3.

## 4. Borrador, orden y folio

En [orden.js](../../../client/js/domain/orden.js):

- `preparar(datosAsistente)` copia datos, recalcula cotización y construye un borrador con `folioOrden: null`.
- `crear(datosAsistente)` prepara, llama `validarBorrador()` y, si falla, lanza `RECEPCION_INVALIDA` con los errores.
- Solo después de validar asigna `generarFolio(orden.fechaRecepcion)`.

El folio combina fecha/hora local y sufijo aleatorio. Se produce sin pedir un identificador al servidor, lo que permite trabajar offline. La API distingue reintentos de un mismo registro de un conflicto de identidad; un sufijo aleatorio no debe explicarse como una prueba matemática de imposibilidad de colisión.

El resumen usa `preparar()`, por lo que mostrarlo no consume folios. Reintentar una escritura fallida reutiliza `ordenEnCurso`, no vuelve a crear otra recepción.

## 5. Cómo leer el asistente grande sin perderse

En [vista-recepcion.js](../../../client/js/ui/vista-recepcion.js), empieza por `estadoInicial`, `datosAsistente`, `validarPaso`, `siguiente`, `confirmar` y `desmontar`. Después estudia cada grupo de renderizado.

| Paso lógico | Datos y colaboración |
|---|---|
| 1 · Cliente y técnico | Clientes locales, búsqueda normalizada, cliente nuevo y técnicos activos desde ApiClient |
| 2 · Equipo | Serie, tipo, marca/modelo, falla, accesorios, condición y consulta de garantía |
| 3 · Evidencia | Monta `PasoEvidencia` y conserva sus fotos con `alCambiar` |
| 4 · Ubicación | Monta `PasoUbicacion` solo en domicilio; taller salta este paso |
| 5 · Cotización | Catálogo local, selección sin duplicados, tarifas de solo lectura y anticipo |
| 6 · Confirmación | Borrador, errores acumulados, revisión final y Outbox |

Los números internos son seis; en recepción en taller se muestran cinco pasos activos porque se omite ubicación. `pasosActivos()` y `actualizarProgreso()` traducen esa diferencia.

El borrador vive en memoria del módulo y puede conservarse al cambiar de vista. Todavía no es persistente por el simple hecho de que haya fotos en miniatura. `desmontar()` libera los componentes de hardware e invalida respuestas tardías, sin anunciar un guardado que no ocurrió.

## 6. Consultas de garantía y catálogo sin carreras

`verificarGarantia()` conserva serie, generación y promesa de la consulta. Si ya hay consulta de esa misma serie, la comparte. Una respuesta tardía de otra serie o de una vista anterior no reemplaza el estado actual.

`validarPaso(2)` espera la comprobación; si el usuario cambió de serie, puede necesitar esperar la nueva. Si la bitácora falla, se informa del error y se bloquea el avance: no se supone silenciosamente «sin garantía».

`cargarCatalogo()` recupera objetos vigentes y actualiza la selección. Si un servicio desapareció o falló la lectura, se debe revisar la cotización. `refrescarClientes()` permite incorporar datos hidratados sin destruir innecesariamente controles y texto capturado.

## 7. Confirmación final, paso a paso

`confirmar()` activa `guardando` antes de cualquier promesa para bloquear dobles toques. Si no existe una orden en curso:

1. Vuelve a cargar catálogo y verificar garantía.
2. Prepara y valida un borrador sin folio, incluyendo controles del asistente.
3. Compara cotización y garantía con lo que el usuario vio. Si cambiaron, reconstruye el resumen y pide otra confirmación.
4. Crea la orden validada y guarda su identidad en `ordenEnCurso`.
5. Llama `OutboxService.registrarOrden()`.

Con resultado, muestra estado, limpia el asistente y navega a bandeja cuando corresponde. Si falla la escritura local, mantiene la orden y bloquea editarla para que el reintento conserve folio, fecha y datos. `finally` libera indicadores y botones.

Si el usuario salió de la vista mientras se guardaba, el resultado no debe navegar ni dibujar sobre otra recepción de forma incorrecta. Las comprobaciones de generación y vista actual atienden ese caso; la persistencia confirmada sigue siendo responsabilidad de I2.
