# Visión y alcance

## El problema (resumen de la actividad)

Un técnico recibe equipos en domicilios, sótanos o zonas industriales **sin señal**. Hoy eso provoca cuatro fallas:

| # | Falla actual | Qué la resuelve en TechFix Campo |
|---|---|---|
| 1 | Disputas por daños estéticos previos | Evidencia fotográfica obligatoria y comprimida (RN-01, RN-02) |
| 2 | Órdenes perdidas y diagnósticos incompletos | Orden digital con accesorios, falla reportada y condición estética, guardada offline en IndexedDB (patrón Outbox) |
| 3 | Sin trazabilidad de visitas a domicilio ni de garantías | Validación GPS con Plan B manual (RN-03) y detección automática de reingreso por garantía (RN-04) |
| 4 | El taller no conoce la carga entrante | Background Sync que sube las órdenes en cuanto hay red + panel de taller con métricas |

## Alcance (lo que SÍ se construye)

1. **PWA instalable** (Android con `beforeinstallprompt`, iOS con guía manual) con App Shell responsivo.
2. **Service Worker** con tres estrategias: App Shell `Cache First`, catálogos `Cache First` con TTL (`x-sw-timestamp`) e historial `Network First` con caché dinámica FIFO de 25 registros.
3. **IndexedDB** con 4 Object Stores (`catalogo_servicios`, `clientes_frecuentes`, `outbox_ordenes`, `bitacora_taller`) a través de un mini-wrapper promisificado propio.
4. **Patrón Outbox**: si el `POST` falla, la orden queda `pendiente` en IndexedDB.
5. **Background Sync** (`sync` en `sw.js`) con notificación a pestañas vía `postMessage` y respaldo con evento `online` **solo** cuando no existe `SyncManager` (Safari/iOS).
6. **Módulos de hardware reutilizables**: `camera-helper.js` y `geo-helper.js` con pre-permiso ético y apagado del sensor.
7. **Lógica de negocio**: las 7 reglas (RN-01…RN-07), cotizador, flujo de estatus de reparación y panel de métricas de taller.
8. **API REST propia** (carpeta `server/`) que hace el administrador del repositorio.
9. **Despliegue** en GitHub Pages y **README** de entrega con el esquema de Object Stores y las estrategias de caché.

## Fuera de alcance (NO se construye)

Para no salirnos de la actividad, **no** se implementa nada de lo siguiente aunque "se vea bonito":

- Inicio de sesión / autenticación de técnicos (el técnico se elige de la lista de `Tecnicos`).
- Notificaciones Push (la actividad pide notificaciones **a pantalla** mediante `postMessage`, no Push API).
- Mapas interactivos o librerías de mapas.
- Firma digital, impresión de tickets, PDF, envío de correos/SMS.
- Pagos en línea (el anticipo solo se **registra**, no se cobra).
- Edición de tarifas del catálogo desde la PWA (RN-05 lo prohíbe).
- Cualquier framework, bundler (Vite/Webpack) o librería en el cliente.

## Glosario

| Término | Significado en este proyecto |
|---|---|
| **App Shell** | HTML, CSS, JS e iconos mínimos para pintar la interfaz sin red. Se precachean en `install`. |
| **Outbox** | Bandeja de salida local: órdenes y movimientos que no se han podido enviar a la API. |
| **Movimiento** | Un cambio de `estatusReparacion` de una orden. Se guarda en `bitacora_taller` y se sincroniza como transacción nueva (RN-07). |
| **Pre-permiso** | Tarjeta propia de la app que explica para qué se usará la cámara o el GPS **antes** de invocar la API nativa. |
| **Plan B manual** | Captura de calle/colonia cuando el GPS falla, tarda o el permiso fue denegado. |
| **TTL** | Tiempo de vida de una respuesta en Cache API, medido con la cabecera inyectada `x-sw-timestamp`. |
| **FIFO** | Política de la caché dinámica del historial: al pasar de 25 entradas se borra la más antigua. |
| **Folio** | Identificador único de la orden (`folioOrden`), generado en el teléfono para poder trabajar offline. |

Los huecos de la actividad y cómo se resolvieron están en [decisiones-de-interpretacion](./decisiones-de-interpretacion.md).
