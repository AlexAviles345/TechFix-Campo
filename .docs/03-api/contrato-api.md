# Contrato de la API REST

> **Responsable:** administrador del repositorio. Los integrantes programan contra este contrato; cambios → Issue con etiqueta `api`. Stack, estructura de `server/`, despliegue y fases en [arquitectura-servidor](./arquitectura-servidor.md).

## Convenciones

- Base: `/api/v1`. JSON en ambos sentidos. Nombres de campos = [modelo-de-datos](../02-arquitectura/modelo-de-datos.md).
- Fechas en epoch ms. Dinero con 2 decimales.
- Respuesta exitosa: `{ "error": false, "statusCode": 200, "message": "Operación exitosa.", "data": ... }`
- Respuesta de error: `{ "error": true, "statusCode": 422, "timestamp": 1764772320000, "path": "/api/v1/ordenes", "method": "POST", "message": "texto para el usuario", "errorCode": "RN-05", "details": [] }`
- `statusCode` siempre coincide con el estado HTTP real. Los errores `VALIDACION` agregan `errors`, agrupado por campo. `meta` queda reservado para respuestas paginadas.

### Códigos HTTP y cómo los interpreta el cliente

| HTTP | Cuándo | El cliente marca |
|---|---|---|
| `200` | GET correcto · POST repetido (idempotente) | `sincronizado` |
| `201` | Creado | `sincronizado` |
| `400` | JSON mal formado o faltan campos (`VALIDACION`) | `rechazado` |
| `404` | Orden inexistente (`NO_ENCONTRADO`) | `rechazado` |
| `405` | Intento de editar datos de recepción (`RN-07`) | `rechazado` |
| `409` | Folio ya usado con otros datos (`FOLIO_CONFLICTO`) · transición inválida (`TRANSICION_INVALIDA`) | `rechazado` |
| `422` | Regla de negocio violada (`RN-01`, `RN-03`, `RN-05`, `RN-06`) | `rechazado` |
| `5xx` | Error del servidor | sigue `pendiente` (se reintenta) |

## Endpoints

### `GET /api/v1/salud`

Verifica que la API responde. La usan la etapa "Comprobar salud" del pipeline de Jenkins y la revisión previa a la defensa.
`200 → { error: false, statusCode: 200, message: 'API disponible.', data: { estado: 'ok', hora: 1764772320000 } }`

### `GET /api/v1/catalogo-servicios`

`200 → data: CatalogoServicios[]`. En el cliente: **Cache First, TTL 12 h**.

### `GET /api/v1/tecnicos?activo=true`

`200 → data: Tecnicos[]`. Sin filtro regresa todos. En el cliente: **Cache First, TTL 24 h**.

### `GET /api/v1/clientes?frecuente=true`

`200 → data: Clientes[]`. En el cliente: **Cache First, TTL 24 h** + copia en `clientes_frecuentes`.

### `GET /api/v1/ordenes`

Historial para el panel de taller y para hidratar RN-04. En el cliente: **Network First, FIFO 25**.

| Query | Ejemplo | Efecto |
|---|---|---|
| `estatus` | `entregado` | Filtra por `estatusReparacion` |
| `numeroSerie` | `R58N123ABC` | Filtra por serie |
| `desde` | `1762180320000` | `fechaRecepcion >= desde` (para `entregado`, usar `fechaEntrega >= desde`) |
| `idTecnico` | `TEC-01` | Filtra por técnico |
| `limite` | `50` (máx. 100) | Cantidad, ordenadas de la más reciente a la más antigua |

`200 → data: OrdenServicio[]` **sin** `equipo.fotosEvidenciaBase64` (se sustituye por `equipo.totalFotos`) para no mandar megas en una lista.

### `GET /api/v1/ordenes/:folio`

`200 → data: OrdenServicio` completa, con fotos y `movimientos: Movimiento[]`. `404` si no existe.

### `POST /api/v1/ordenes`

Crea una orden de recepción. **Idempotente por `folioOrden`.**

Cuerpo: la `OrdenServicio` tal como está en IndexedDB (el servidor ignora `estatusSync`, `motivoRechazo` y `fechaSincronizacion`).

Validaciones del servicio, en este orden:

1. Campos obligatorios presentes y con tipo correcto → `400 VALIDACION`.
2. **Idempotencia:** si `folioOrden` ya existe y coincide `equipo.numeroSerie` + `fechaRecepcion` → `200` con la orden guardada (no se duplica). Si existe con otros datos → `409 FOLIO_CONFLICTO`.
3. **RN-01:** `fotosEvidenciaBase64.length` entre 1 y 3 y cada una empieza con `data:image/jpeg;base64,` → `422 RN-01`.
4. **RN-03:** si `tipoRecepcion === 'domicilio'`: debe venir `geolocalizacionRecepcion`; si `alerta === 'ubicacion_discrepante'`, `notaAclaratoria` no vacía; si `metodo === 'manual'`, `referenciaManual` con calle y colonia → `422 RN-03`.
5. **Consistencia de cotización:** cada `codigoServicio` existe en el catálogo y `costoTotal` = suma de `serviciosCotizados` (con mano de obra en 0 si `esGarantia`). **No** se compara contra el precio actual del catálogo: la orden pudo cotizarse offline con el catálogo anterior → `422 RN-05`.
6. **RN-05:** si `!esGarantia && costoTotal > 1500` → `anticipoPagado >= costoTotal * 0.30`; y siempre `saldoPendiente === costoTotal - anticipoPagado` → `422 RN-05`. Comparar en **centavos enteros** con el mismo redondeo del cliente (`Math.ceil` para el mínimo), o un anticipo correcto puede rechazarse por un error de punto flotante.
7. `estatusReparacion` debe ser `recibido` → `422 VALIDACION`.
8. Upsert del `cliente` embebido por `idCliente` (D-06).

`201 → data: { folioOrden, fechaRegistroServidor }`

### `POST /api/v1/ordenes/:folio/movimientos`

Cambio de estatus como **transacción nueva** (RN-07). **Idempotente por `idMovimiento`.**

Cuerpo: `Movimiento` (ver modelo de datos).

1. Orden inexistente → `404 NO_ENCONTRADO`.
2. `idMovimiento` ya registrado → `200` (no se aplica dos veces).
3. `estatusAnterior` debe ser el estatus actual en el servidor y `estatusNuevo` el siguiente en `recibido → diagnostico → reparado → entregado` → `409 TRANSICION_INVALIDA`.
4. **RN-06:** si `estatusNuevo === 'entregado'`: `saldoPendiente - pagoRecibido === 0` y `pruebaFuncional.confirmada === true` → `422 RN-06`.
5. Aplicar: `estatusReparacion`, `saldoPendiente -= pagoRecibido`, `pruebaFuncional`, `fechaEntrega` (si aplica) y agregar el movimiento al historial.

`201 → data: { idMovimiento, folioOrden, estatusReparacion }`

### RN-07 en el servidor

No existe `PUT`/`PATCH`/`DELETE` sobre `/ordenes/:folio`. Cualquiera de esos métodos responde `405` con `errorCode: 'RN-07'`. La única forma de modificar una orden es `POST .../movimientos`.

## Ejemplos rápidos (curl)

```bash
curl http://localhost:3000/api/v1/salud
curl "http://localhost:3000/api/v1/tecnicos?activo=true"
curl -X POST http://localhost:3000/api/v1/ordenes \
     -H "Content-Type: application/json" \
     -d @orden-ejemplo.json
# Repetir el mismo POST debe dar 200, no 201 (idempotencia)

# Producción (EC2 detrás de Nginx)
curl https://<subdominio>.duckdns.org/api/v1/salud
```

## CORS y seguridad mínima

- `cors({ origin: listaDeCORS_ORIGINS, methods: ['GET', 'POST'] })`. El origen de GitHub Pages es `https://<usuario>.github.io` (sin la ruta del repo).
- `express.json({ limit: '5mb' })`: 3 fotos de ~800 px en JPEG 0.7 rondan 100–250 KB cada una en base64. En producción, Nginx debe tener el mismo límite (`client_max_body_size 5m`). Si no, responde `413` sin cabeceras CORS y el cliente lo confunde con falta de red.
- CORS lo resuelve **solo** Express. Nginx no agrega cabeceras `Access-Control-*`, porque saldrían duplicadas.
- El manejador de `405` (RN-07) no debe interceptar `OPTIONS`: es el *preflight* que el navegador envía antes de cada `POST` con `Content-Type: application/json`.
- Sin autenticación (fuera de alcance), pero nunca devolver trazas de error al cliente: el manejador de errores responde `500 INTERNO` con mensaje genérico, ruta sin query string y registra el detalle únicamente en consola.
