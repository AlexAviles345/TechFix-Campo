# Arquitectura del cliente (PWA)

> Documentos relacionados: [contratos-de-modulos](./contratos-de-modulos.md) (firmas de cada módulo) · [service-worker-y-cache](./service-worker-y-cache.md) (`sw.js` y estrategias de caché) · [modelo-de-datos](./modelo-de-datos.md).

Documento de referencia al programar. Define **dónde va cada cosa**, **en qué orden se carga** y **qué funciones expone cada módulo** (contratos). Si cambias un contrato, sigue [guia-de-refactorizacion](../04-proceso/guia-de-refactorizacion.md).

## Capas

```text
┌──────────────────────────────────────────────────────────────┐
│ ui/        Vistas, pasos del asistente, router, toasts       │  Toca el DOM
├──────────────────────────────────────────────────────────────┤
│ domain/    Reglas RN-01..RN-07, cotizador, estatus, métricas │  Funciones puras: sin DOM,
│                                                              │  sin IndexedDB, sin fetch
├──────────────────────────────────────────────────────────────┤
│ services/  api-client (GET), outbox-service, sync-cliente    │  Orquestan helpers
├──────────────────────────────────────────────────────────────┤
│ helpers/   db-helper, sync-helper, camera-helper, geo-helper │  Envuelven APIs del navegador
│                                                              │  en new Promise()
└──────────────────────────────────────────────────────────────┘
        config.js (constantes compartidas) · sw.js (Service Worker)
```

**Reglas de dependencia**

- `ui/` puede usar todo lo de abajo. Nadie de abajo usa `ui/`.
- `domain/` **no** usa nada salvo `CONFIG`. Recibe datos por parámetro y regresa resultados. Así se prueba desde la consola y se explica fácil en la defensa.
- `config.js`, `db-helper.js` y `sync-helper.js` son **worker-safe**: se cargan también en `sw.js` con `importScripts()`, así que **prohibido** usar `window`, `document`, `localStorage` o `alert` dentro de ellos. Para referirse al ámbito global usa `self` (existe en ambos contextos).

## Estructura de archivos y dueños

```text
client/
├── index.html                    I1  App Shell + contenedores de vistas + orden de <script>
├── manifest.json                 I1
├── sw.js                         I1  (I3 agrega solo el bloque 'sync' y notificarClientes)
├── css/
│   ├── base.css                  I1  Variables (colores, espaciado), reset, tipografía
│   ├── layout.css                I1  Header, navegación inferior, <main>, responsivo
│   └── componentes.css           I1  Tarjetas, botones, formularios, badges, toasts
│                                     (cada integrante puede agregar sus clases al final, en su sección)
├── icons/
│   ├── icon-192.png              I1  192x192 exactos
│   └── icon-512.png              I1  512x512 exactos
└── js/
    ├── config.js                 I1  CONFIG global (worker-safe)
    ├── app.js                    I1  Arranque: registro SW, instalación, router, badge de red
    ├── helpers/
    │   ├── db-helper.js          I2  Mini-wrapper IndexedDB (worker-safe)
    │   ├── sync-helper.js        I3  Motor de sincronización (worker-safe)
    │   ├── camera-helper.js      I3
    │   └── geo-helper.js         I3
    ├── services/
    │   ├── api-client.js         I1  GET a la API + hidratación de catálogos en IndexedDB
    │   ├── outbox-service.js     I2  registrarOrden / registrarCambioEstatus (patrón Outbox)
    │   └── sync-cliente.js       I3  Lado ventana: registrar 'sync', escuchar postMessage, fallback 'online'
    ├── domain/
    │   ├── orden.js              I4  Construcción de la orden y folio
    │   ├── cotizador.js          I4  RN-05 (+ costo $0 de mano de obra en garantía, RN-04)
    │   ├── reglas-negocio.js     I4  RN-01, RN-03 (nota), RN-04, RN-07 + validación integral
    │   ├── estatus.js            I4  Transiciones y RN-06
    │   └── metricas.js           I4  Cálculos del panel de taller
    └── ui/
        ├── router.js             I1  Router por hash
        ├── ui-helpers.js         I1  Toasts, cargando, formato de moneda/fecha
        ├── vista-recepcion.js    I4  Asistente de recepción (orquesta los pasos)
        ├── paso-evidencia.js     I3  Paso de fotos (pre-permiso + cámara)
        ├── paso-ubicacion.js     I3  Paso de GPS (pre-permiso + Plan B manual)
        ├── vista-bandeja.js      I2  Bandeja de salida (pendiente / sincronizado / rechazado)
        ├── vista-orden.js        I4  Detalle de orden y cambio de estatus
        └── vista-taller.js       I4  Panel de métricas e historial
```

## Patrón de módulo (sin frameworks, sin ES Modules)

Se usan **scripts clásicos** (como en las prácticas), porque `importScripts()` del Service Worker no carga ES Modules y el soporte de *module workers* en Safari es inconsistente. Para no llenar el ámbito global de funciones sueltas, **cada archivo expone un solo objeto**:

```javascript
// js/helpers/geo-helper.js
const GeoHelper = (function () {
  'use strict';

  function obtenerUbicacionActual(opciones) {
    return new Promise(function (resolve, reject) { /* ... */ });
  }

  // Funciones privadas: no se exportan
  function traducirError(error) { /* ... */ }

  return {
    obtenerUbicacionActual: obtenerUbicacionActual
  };
})();
```

Nombres globales reservados: `CONFIG`, `DBHelper`, `SyncHelper`, `CameraHelper`, `GeoHelper`, `ApiClient`, `OutboxService`, `SyncCliente`, `Orden`, `Cotizador`, `ReglasNegocio`, `Estatus`, `Metricas`, `Router`, `UI`, `VistaRecepcion`, `PasoEvidencia`, `PasoUbicacion`, `VistaBandeja`, `VistaOrden`, `VistaTaller`.

## Orden de carga en `index.html`

El orden importa: un archivo solo puede usar objetos de archivos cargados antes.

```html
<!-- Al final del <body> -->
<script src="./js/config.js"></script>
<script src="./js/helpers/db-helper.js"></script>
<script src="./js/helpers/sync-helper.js"></script>
<script src="./js/helpers/camera-helper.js"></script>
<script src="./js/helpers/geo-helper.js"></script>
<script src="./js/services/api-client.js"></script>
<script src="./js/services/sync-cliente.js"></script>
<script src="./js/services/outbox-service.js"></script>
<script src="./js/domain/orden.js"></script>
<script src="./js/domain/cotizador.js"></script>
<script src="./js/domain/reglas-negocio.js"></script>
<script src="./js/domain/estatus.js"></script>
<script src="./js/domain/metricas.js"></script>
<script src="./js/ui/ui-helpers.js"></script>
<script src="./js/ui/router.js"></script>
<script src="./js/ui/paso-evidencia.js"></script>
<script src="./js/ui/paso-ubicacion.js"></script>
<script src="./js/ui/vista-recepcion.js"></script>
<script src="./js/ui/vista-bandeja.js"></script>
<script src="./js/ui/vista-orden.js"></script>
<script src="./js/ui/vista-taller.js"></script>
<script src="./js/app.js"></script>  <!-- siempre al final -->
```

Y en `sw.js`:

```javascript
importScripts('./js/config.js', './js/helpers/db-helper.js', './js/helpers/sync-helper.js');
```

## `index.html` (App Shell)

Requisitos de la actividad (sección 4.A) que debe cumplir el `<head>`:

```html
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="theme-color" content="#...">
<link rel="manifest" href="./manifest.json">
<link rel="apple-touch-icon" href="./icons/icon-192.png">
<link rel="stylesheet" href="./css/base.css">
<link rel="stylesheet" href="./css/layout.css">
<link rel="stylesheet" href="./css/componentes.css">
```

Estructura del `<body>`:

```text
<header>    Nombre de la app · badge de red (En línea / Sin conexión) · botón Instalar (hidden)
<div id="instrucciones-ios" hidden>  Compartir → Agregar a inicio
<main id="vista">                    El router monta aquí la vista activa
<nav>       Recepción · Bandeja · Taller   (navegación inferior en móvil)
<div id="toasts" role="status" aria-live="polite">   Notificaciones a pantalla
```

El `<video>` de la cámara **no** vive en el shell; lo crea `paso-evidencia.js` con `autoplay playsinline muted` (los tres atributos son obligatorios para iOS).

## Router y vistas

Router por *hash* (no requiere configuración en GitHub Pages y siempre carga `index.html`):

| Ruta | Vista | Dueño |
|---|---|---|
| `#/recepcion` (por defecto) | Asistente de recepción | I4 |
| `#/bandeja` | Bandeja de salida | I2 |
| `#/orden/:folio` | Detalle y cambio de estatus | I4 |
| `#/taller` | Panel de métricas e historial | I4 |

Cada vista implementa `montar(contenedor, params)` y `desmontar()`. **`desmontar()` es obligatorio** cuando la vista usa hardware: si el usuario cambia de pestaña con la cámara encendida, el router llama `desmontar()` y la vista ejecuta `CameraHelper.detenerCamara()`.

### Asistente de recepción (`#/recepcion`)

| Paso | Contenido | Reglas | Quién lo construye |
|---|---|---|---|
| 1. Cliente y técnico | Buscar cliente frecuente (IndexedDB) o capturar uno nuevo · elegir técnico · tipo de recepción (`taller` / `domicilio`) | — | I4 |
| 2. Equipo | `numeroSerie` (al salir del campo se dispara RN-04), tipo, marca, modelo, falla, accesorios, condición estética | RN-04 | I4 |
| 3. Evidencia | Pre-permiso → cámara → capturar 1 a 3 fotos (frontal, trasera, detalle) | RN-01, RN-02 | I3 (`PasoEvidencia`) |
| 4. Ubicación | Solo si es `domicilio`: pre-permiso → GPS → distancia/precisión → nota si discrepa · Plan B manual | RN-03 | I3 (`PasoUbicacion`) + I4 (exige la nota) |
| 5. Cotización | Elegir servicios del catálogo (sin editar tarifas) · total automático · anticipo | RN-04, RN-05 | I4 |
| 6. Confirmación | Resumen · `ReglasNegocio.validarOrdenCompleta()` · generar folio · `OutboxService.registrarOrden()` | Todas | I4 |

## Compatibilidad multiplataforma

| Tema | Android / Chrome | iOS / Safari | Dónde se resuelve |
|---|---|---|---|
| Instalación | `beforeinstallprompt` → botón propio | No existe el evento → mostrar `#instrucciones-ios` si `esIOS && !standalone` | `app.js` (I1) |
| Icono | `manifest.json` | `<link rel="apple-touch-icon">` | `index.html` (I1) |
| Cámara | `getUserMedia` | Igual + `autoplay playsinline muted` obligatorios; `track.stop()` antes de cambiar de lente o da `NotReadableError` | `camera-helper.js` (I3) |
| GPS | Funciona con clic o sin él | Solo como respuesta directa a un clic | `paso-ubicacion.js` (I3) |
| Permisos | Compartidos con Chrome | Safari y la PWA instalada tienen permisos **separados** | Pre-permiso siempre (I3) |
| Background Sync | `SyncManager` existe → evento `sync` aun con la app cerrada | No existe → fallback `online` + intento al abrir | `sync-cliente.js` (I3) |
| Datos locales | Persisten | Safari borra IndexedDB tras 7 días sin uso **si no está instalada** → por eso se guía a instalar | `app.js` (I1) |

Siempre **detección de características** (`'SyncManager' in window`, `'geolocation' in navigator`…). La única excepción aceptada es detectar iOS por `userAgent` para la guía de instalación, porque no hay una característica que detectar.

## Buenas prácticas obligatorias

- Insertar texto del usuario con `textContent`, no con `innerHTML` (evita inyección de HTML).
- Toda cadena de promesas termina en `.catch()` que informe al usuario con `UI.toast(...)`.
- Dentro de un `.then()`, si se llama a otra función que regresa promesa, **se hace `return`** (si no, la cadena no espera).
- En IndexedDB se resuelve en `tx.oncomplete`, no en `request.onsuccess` (el dato no está garantizado en disco antes).
- No usar `localStorage` (síncrono e inaccesible desde el Service Worker).
