# Modelo de datos

Este documento es la fuente de verdad de **nombres de campos**. Cliente y API usan exactamente los mismos nombres (los de la actividad, más los agregados marcados con ➕).

Convenciones (ver D-07 en [decisiones-de-interpretacion](../01-producto/decisiones-de-interpretacion.md)): fechas en **epoch ms** (`Number`), dinero en pesos con 2 decimales (cálculos internos en centavos).

## Dónde vive cada entidad

| Entidad | Cache API | IndexedDB | Origen de los datos |
|---|---|---|---|
| `Clientes` | `techfix-datos-v1` (TTL 24 h) | `clientes_frecuentes` | API `GET /clientes` + clientes nuevos capturados en campo |
| `Tecnicos` | `techfix-datos-v1` (TTL 24 h) | — | API `GET /tecnicos` |
| `CatalogoServicios` | `techfix-datos-v1` (TTL 12 h) | `catalogo_servicios` | API `GET /catalogo-servicios` |
| `Equipos` | — | dentro de `outbox_ordenes` (campo `equipo`) | Captura en campo |
| `OrdenServicio` | `techfix-historial-v1` (Network First, FIFO 25) para consultas | `outbox_ordenes` | Captura en campo / API `GET /ordenes` |
| ➕ `Movimiento` (cambio de estatus) | — | `bitacora_taller` | Panel de orden / API historial |

¿Por qué catálogo en **las dos**? Cache API guarda la *respuesta HTTP* (lo que pide la actividad con TTL); IndexedDB guarda los *objetos* para que el cotizador los consulte por código sin red. `ApiClient.hidratarCatalogosLocales()` copia de una a otra al arrancar.

## Entidades

### Cliente

```javascript
{
  idCliente: 'CLI-0007',              // Generado por la API; en campo: 'CLI-' + 8 caracteres de crypto.randomUUID()
  nombreCompleto: 'María López Ruiz',
  telefono: '7771234567',
  direccion: 'Av. Morelos 120, Col. Centro, Cuernavaca',
  latitudDomicilio: 18.9218,          // Puede ser null si no se conoce → RN-03 no puede comparar distancia
  longitudDomicilio: -99.2347,
  clienteFrecuente: true
}
```

### Técnico

```javascript
{ idTecnico: 'TEC-01', nombre: 'Luis Pérez', especialidad: 'computo', activo: true }
// especialidad: 'computo' | 'telefonia' | 'linea_blanca'
```

### Servicio del catálogo

```javascript
{
  codigoServicio: 'SRV-PANT-01',
  descripcion: 'Cambio de pantalla smartphone',
  costoManoObra: 450.00,
  costoRefaccionBase: 1200.00,
  tiempoEstimadoHoras: 2,
  aplicaGarantia: true
}
```

### Equipo (embebido en la orden)

```javascript
{
  numeroSerie: 'R58N123ABC',
  tipoEquipo: 'telefonia',            // misma lista que especialidad del técnico
  marca: 'Samsung',
  modelo: 'A54',
  fallaReportada: 'No enciende después de caída',
  accesoriosRecibidos: ['cargador', 'funda'],
  condicionEstetica: 'Rayón en esquina superior derecha',
  fotosEvidenciaBase64: ['data:image/jpeg;base64,...']   // 1..3 — [0] frontal, [1] trasera, [2] detalle de daño
}
```

### OrdenServicio (`outbox_ordenes`)

```javascript
{
  folioOrden: 'TFC-261203-1432-A7K2',  // keyPath. Se genera en el teléfono (Orden.generarFolio)
  idCliente: 'CLI-0007',
  cliente: { /* copia del Cliente */ },  // ➕ D-06: permite dar de alta clientes nuevos al sincronizar
  idTecnicoAsignado: 'TEC-01',
  tipoRecepcion: 'domicilio',            // ➕ 'taller' | 'domicilio' (activa RN-03)
  equipo: { /* Equipo */ },
  esGarantia: false,                     // ➕ RN-04
  folioGarantiaOrigen: null,             // ➕ RN-04: folio de la entrega previa
  serviciosCotizados: [                  // copia de precios al momento de cotizar
    { codigoServicio, descripcion, costoManoObra, costoRefaccion, tiempoEstimadoHoras, aplicaGarantia }
  ],
  costoTotal: 1650.00,
  anticipoPagado: 495.00,
  saldoPendiente: 1155.00,
  estatusReparacion: 'recibido',         // 'recibido' | 'diagnostico' | 'reparado' | 'entregado'
  geolocalizacionRecepcion: {            // null si tipoRecepcion === 'taller'
    metodo: 'gps',                       // 'gps' | 'manual'
    latitud: 18.9220, longitud: -99.2350, precisionMetros: 12, timestamp: 1764772320000,
    distanciaDomicilioMetros: 38,
    alerta: null,                        // 'ubicacion_discrepante' | null
    notaAclaratoria: '',                 // obligatoria si alerta !== null
    referenciaManual: null               // Plan B: { calle, colonia, referencia }
  },
  pruebaFuncional: null,                 // ➕ RN-06: { confirmada: true, observaciones, fecha }
  fechaRecepcion: 1764772320000,         // ➕
  fechaEntrega: null,                    // ➕
  estatusSync: 'pendiente',              // 'pendiente' | 'sincronizado' | 'rechazado'
  motivoRechazo: null,                   // ➕ mensaje de la API cuando es 'rechazado'
  fechaSincronizacion: null              // ➕
}
```

### Movimiento (`bitacora_taller`) ➕

Cada cambio de `estatusReparacion` es una **transacción nueva en cola** (RN-07). Nunca se edita la orden sincronizada directamente.

```javascript
{
  idMovimiento: '3f2c9a1e-...',          // keyPath, crypto.randomUUID() → idempotencia en la API
  folioOrden: 'TFC-261203-1432-A7K2',
  numeroSerie: 'R58N123ABC',             // copiado para el índice de RN-04
  estatusAnterior: 'reparado',
  estatusNuevo: 'entregado',
  fecha: 1765377120000,
  idTecnico: 'TEC-01',
  pagoRecibido: 1155.00,                 // liquidación (RN-06)
  pruebaFuncional: { confirmada: true, observaciones: 'Enciende y carga', fecha: 1765377100000 },
  nota: '',
  origen: 'local',                       // 'local' | 'servidor' (hidratado desde el historial)
  estatusSync: 'pendiente',
  motivoRechazo: null,
  fechaSincronizacion: null
}
```

## Esquema de IndexedDB

Base: `techfix-campo-db`, versión `1`.

| Object Store | keyPath | Índices | Uso |
|---|---|---|---|
| `catalogo_servicios` | `codigoServicio` | — | Cotizador offline. Se reemplaza completo al hidratar. |
| `clientes_frecuentes` | `idCliente` | `por_telefono` (`telefono`) | Búsqueda de cliente en el paso 1. Upsert al guardar una orden. |
| `outbox_ordenes` | `folioOrden` | `por_estatusSync` (`estatusSync`) · `por_numeroSerie` (`equipo.numeroSerie`) | Órdenes de recepción y su ciclo de sincronización. |
| `bitacora_taller` | `idMovimiento` | `por_folio` (`folioOrden`) · `por_numeroSerie` (`numeroSerie`) · `por_estatusSync` (`estatusSync`) | Cambios de estatus en cola + historial de entregas para RN-04. |

```javascript
request.onupgradeneeded = function (event) {
  const db = event.target.result;
  const viejo = event.oldVersion;      // 0 la primera vez
  if (viejo < 1) {
    db.createObjectStore('catalogo_servicios', { keyPath: 'codigoServicio' });
    const clientes = db.createObjectStore('clientes_frecuentes', { keyPath: 'idCliente' });
    clientes.createIndex('por_telefono', 'telefono');
    const ordenes = db.createObjectStore('outbox_ordenes', { keyPath: 'folioOrden' });
    ordenes.createIndex('por_estatusSync', 'estatusSync');
    ordenes.createIndex('por_numeroSerie', 'equipo.numeroSerie');
    const bitacora = db.createObjectStore('bitacora_taller', { keyPath: 'idMovimiento' });
    bitacora.createIndex('por_folio', 'folioOrden');
    bitacora.createIndex('por_numeroSerie', 'numeroSerie');
    bitacora.createIndex('por_estatusSync', 'estatusSync');
  }
  // if (viejo < 2) { ... migración futura ... }   ← ver 08-refactorizacion
};
```

### Transacciones multi-store (pregunta típica de la defensa)

| Operación | Stores en la misma transacción | Por qué juntos |
|---|---|---|
| `guardarOrdenNueva` | `outbox_ordenes` + `clientes_frecuentes` | Si falla una escritura, no queda una orden con un cliente inexistente ni viceversa. |
| `registrarMovimiento` | `bitacora_taller` + `outbox_ordenes` | El movimiento y el nuevo `estatusReparacion` de la orden quedan consistentes. |
| `reemplazarTodos` | un store (`clear` + `put`) | El catálogo nunca queda a medias. |

La promesa se resuelve en `tx.oncomplete` (todo se escribió en disco) y se rechaza en `tx.onerror` / `tx.onabort`. Si una operación de la transacción falla, **IndexedDB revierte todas**.

## Ciclo de vida de sincronización (`estatusSync`)

```text
            Confirmar orden / cambio de estatus
                         │
                 SyncHelper.enviar…()
          ┌──────────────┼──────────────────────┐
     2xx  │         red caída / 5xx         4xx │
          ▼              ▼                      ▼
   sincronizado      pendiente  ───────▶   rechazado
   (RN-07: bloqueo)     │      4xx al        (se muestra motivoRechazo;
                        │      reintentar     no se reintenta)
                        │
       evento 'sync' (SyncManager) o 'online' (Safari/iOS)
                        │
                 2xx ───┴──▶ sincronizado
```

| Respuesta de la API | Clasificación | Acción local |
|---|---|---|
| `fetch` rechaza (sin red) | `red` | Queda `pendiente`; se reintenta |
| `5xx`, `408`, `429` | `servidor` | Queda `pendiente`; se reintenta |
| `200` / `201` (incluye folio duplicado idempotente) | éxito | `sincronizado` + `fechaSincronizacion` |
| Otros `4xx` (`400`, `409`, `422`) | `rechazo` | `rechazado` + `motivoRechazo` |

Un movimiento **no** se envía mientras su orden siga `pendiente` (la API no la conocería). Por eso `sincronizarOutbox()` envía primero órdenes y después movimientos.

## RN-07: campos protegidos

Cuando `estatusSync === 'sincronizado'`, `DBHelper.actualizarOrden()` rechaza cualquier cambio a:

`folioOrden`, `idCliente`, `cliente`, `idTecnicoAsignado`, `tipoRecepcion`, `equipo` (incluye `numeroSerie` y `fotosEvidenciaBase64`), `geolocalizacionRecepcion`, `serviciosCotizados`, `costoTotal`, `esGarantia`, `folioGarantiaOrigen`, `fechaRecepcion`.

Solo pueden cambiar, y **únicamente a través de `registrarMovimiento()`**: `estatusReparacion`, `saldoPendiente`, `pruebaFuncional`, `fechaEntrega`.

## Cache API

| Contenedor | Llave | Cabecera inyectada | Expulsión |
|---|---|---|---|
| `techfix-shell-vN` | URL relativa del archivo | — | Al cambiar `VERSION`, `activate` borra el contenedor anterior |
| `techfix-datos-v1` | URL completa de la API | `x-sw-timestamp` | Por TTL al consultar (se sobrescribe) |
| `techfix-historial-v1` | URL completa con *query string* | `x-sw-timestamp` | FIFO al pasar de 25 entradas (`keys()[0]` es la más vieja) |

Las respuestas de `fetch()` son inmutables: para inyectar `x-sw-timestamp` se lee el cuerpo con `.blob()` y se construye un `new Response(blob, { status, statusText, headers })` (práctica 4.2).

## Datos semilla

La API carga datos iniciales desde `server/data/seed/` (ver [arquitectura-servidor › Datos semilla](../03-api/arquitectura-servidor.md#datos-semilla)). Para que la demo sea creíble, la semilla debe incluir:

- Al menos 8 servicios del catálogo, con alguno cuyo total supere $1,500 (para demostrar RN-05) y alguno con `aplicaGarantia: false`.
- 3 o 4 técnicos de distintas especialidades (uno con `activo: false` para probar el filtro).
- Clientes frecuentes con coordenadas reales de domicilio (uno cercano y uno lejano al lugar de la demo, para RN-03).
- Una orden `entregado` hace menos de 30 días con un `numeroSerie` conocido (para demostrar RN-04 tecleando esa serie). Llega a `bitacora_taller` del teléfono mediante `ApiClient.hidratarCatalogosLocales()` → `DBHelper.guardarEntregasServidor()`, así que el teléfono debe abrir la app **con red** al menos una vez antes de la demo.
- Una orden `entregado` hace **más** de 30 días (para demostrar que ya no aplica garantía).
