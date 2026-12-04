# TechFix Campo – Plataforma PWA de Recepción, Diagnóstico en Sitio y Trazabilidad de Reparaciones

**Asignatura:** Desarrollo de Aplicaciones Web Progresivas (PWA)

**Modalidad:** Equipo de 4 Integrantes (Desarrollo Integral Offline-First)

**Restricciones Arquitectónicas No Negociables:**

1. **100% JavaScript Vanilla:** Prohibido el uso de frameworks (React, Angular, Vue) y librerías externas para PWA o base de datos (`Workbox`, `Dexie`, `PouchDB`, `idb`).
2. **Cero `async / await`:** Toda la asincronía debe construirse y consumirse mediante `new Promise()`, `.then()`, `.catch()` y `Promise.all()`.
3. **Producción en GitHub Pages:** Despliegue funcional bajo HTTPS con rutas relativas (`./`) verificable tanto en computadora como en dispositivos móviles físicos (Android e iOS).

## 1. Planteamiento del Problema y Alcance Ampliado (4 Integrantes)

Las empresas dedicadas al soporte técnico y reparación de equipos electrónicos y electrodomésticos realizan recepciones en domicilios de clientes, sótanos de oficinas o zonas industriales donde la conectividad móvil es inestable o nula. Su operación actual presenta cuatro fallas críticas:

1. **Disputas por daños estéticos previos:** Al no documentar visualmente el estado físico en el momento de la recepción, los clientes reclaman golpes, pantallas estrelladas o piezas faltantes asumiendo que ocurrieron durante el traslado al taller.
2. **Pérdida de órdenes y diagnósticos incompletos:** El registro en notas físicas provoca extravío de accesorios (cargadores, cables, fundas) y omisiones en las fallas reportadas.
3. **Falta de trazabilidad en garantías y visitas a domicilio:** No existe certeza de si el técnico acudió realmente al domicilio del cliente cuando reporta que *"no se encontró al propietario"*, ni control sobre equipos reingresados por garantía.
4. **Desconexión entre recepción y taller:** Los técnicos en taller desconocen la carga de trabajo entrante y las refacciones requeridas hasta que la unidad móvil regresa físicamente al centro de servicio.

### Alcance Funcional del Sistema (4 Módulos / Responsabilidades)

Para justificar el trabajo colaborativo de **4 integrantes**, el sistema debe cubrir el ciclo completo desde la recepción en sitio hasta la entrega y reporte operativo, distribuido en cuatro frentes técnicos:

- **Integrante 1 – Arquitectura Base, Cache API e Instalabilidad:** Diseño del *App Shell* responsivo, configuración de `manifest.json` (con detección y guía manual para iOS), estrategias de caché diferenciadas (`Cache First` con TTL para catálogo de tarifas/refacciones y `Network First` para estatus de órdenes) y control de cuota FIFO.
- **Integrante 2 – Motor de Persistencia (`IndexedDB` + Patrón Outbox Multi-Store):** Diseño del mini-wrapper promisificado con múltiples *Object Stores* (`catalogo_servicios`, `clientes_frecuentes`, `outbox_ordenes`, `bitacora_taller`) y gestión de ciclo de vida de transacciones (`pendiente`, `sincronizado`, `rechazado`).
- **Integrante 3 – Sincronización en Segundo Plano y Módulos de Hardware:** Implementación de *Background Sync API* (`sync` en `sw.js`), notificaciones a pantalla mediante `postMessage`, respaldo controlado con evento `online` para Safari/iOS, y construcción de los módulos reutilizables `camera-helper.js` (evidencia física del equipo) y `geo-helper.js` (comprobación de visita domiciliaria) con UX de Pre-Permiso ético.
- **Integrante 4 – Lógica de Negocio, Cotizador de Servicios y Panel de Taller:** Implementación del motor de reglas de cotización (mano de obra + refacciones + cálculo de anticipos/garantías), flujo de cambio de estatus de reparación y tablero de métricas de tiempos de atención y fallas recurrentes.

## 2. Objetos de Negocio y Estructura de Datos

El sistema debe gestionar cinco entidades principales sincronizadas entre el almacenamiento local (IndexedDB) y una API REST simulada o propia:

| **Entidad** | **Almacenamiento Local** | **Atributos Clave** |
| --- | --- | --- |
| **`Clientes`** | Cache API (TTL 24h) + IndexedDB | `idCliente`, `nombreCompleto`, `telefono`, `direccion`, `latitudDomicilio`, `longitudDomicilio`, `clienteFrecuente` |
| **`Tecnicos`** | Cache API (TTL 24h) | `idTecnico`, `nombre`, `especialidad` (`computo` | `telefonia` | `linea_blanca`), `activo` |
| **`CatalogoServicios`** | Cache API (TTL 12h) + IndexedDB | `codigoServicio`, `descripcion`, `costoManoObra`, `costoRefaccionBase`, `tiempoEstimadoHoras`, `aplicaGarantia` |
| **`Equipos`** | IndexedDB (`outbox_ordenes`) | `numeroSerie`, `tipoEquipo`, `marca`, `modelo`, `fallaReportada`, `accesoriosRecibidos[]`, `condicionEstetica`, `fotosEvidenciaBase64[]` (mín. 1, máx. 3) |
| **`OrdenServicio`** | IndexedDB (`outbox_ordenes`) | `folioOrden`, `idCliente`, `idTecnicoAsignado`, `equipo`, `serviciosCotizados[]`, `costoTotal`, `anticipoPagado`, `saldoPendiente`, `estatusReparacion` (`recibido` | `diagnostico` | `reparado` | `entregado`), `geolocalizacionRecepcion`, `estatusSync` (`pendiente` | `sincronizado`)    |

## 3. Reglas de Negocio Obligatorias

La aplicación debe validar y hacer cumplir estas **7 reglas de negocio** antes de permitir generar el folio de recepción o actualizar una orden:

1. **RN-01 (Evidencia Fotográfica Obligatoria de Recepción):** Ninguna orden de servicio puede registrarse si no incluye al menos **1 fotografía física del equipo** capturada en vivo mediante `camera-helper.js` (y máximo **3 fotografías**: frontal, trasera y detalle de daño), explicando previamente al cliente que la imagen protege el estado estético de su equipo.
2. **RN-02 (Optimización y Compresión de Evidencias):** Cada fotografía capturada debe procesarse en un elemento `<canvas>` oculto para redimensionarse a un ancho máximo de **800 px** en formato JPEG (`calidad: 0.7`) antes de guardarse en IndexedDB, evitando desbordar la cuota de almacenamiento offline.
3. **RN-03 (Validación de Visita Domiciliaria por GPS):** Cuando el servicio sea marcado como *"Recepción a Domicilio"*, el sistema invocará `geo-helper.js` para registrar las coordenadas de atención. Si la precisión satelital es válida (`accuracy <= 50m`) y la distancia respecto al domicilio registrado supera los **200 metros**, se marcará la alerta `ubicacion_discrepante` y se exigirá una nota aclaratoria. Si falla el GPS o se deniega el permiso, deberá activarse el *Plan B manual* (captura de referencia de calle/colonia).
4. **RN-04 (Detección Automática de Reingreso por Garantía):** Al ingresar el `numeroSerie` de un equipo, el sistema consultará la bitácora local en IndexedDB. Si existe una orden previa con estatus `'entregado'` para ese mismo número de serie con menos de **30 días naturales**, el sistema activará automáticamente la bandera `esGarantia: true` y fijará el costo de mano de obra en **$0.00**.
5. **RN-05 (Cálculo de Cotización y Regla de Anticipo Mínimo):** El `costoTotal` se calculará sumando automáticamente los servicios y refacciones seleccionados desde `CatalogoServicios` (sin permitir edición manual de tarifas base). Si `costoTotal > $1,500.00` y no es garantía, el sistema exigirá registrar un `anticipoPagado` de al menos el **30%** del total antes de cerrar la orden, calculando automáticamente el `saldoPendiente`.
6. **RN-06 (Bloqueo de Entrega sin Liquidación ni Evidencia de Salida):** Una orden no puede cambiar su estatus a `'entregado'` si `saldoPendiente > 0` o si no se ha registrado la confirmación de prueba funcional del equipo.
7. **RN-07 (Integridad de Órdenes Sincronizadas):** Una vez que la orden en IndexedDB pasa de `'pendiente'` a `'sincronizado'`, los datos de recepción original (fotos iniciales, número de serie y coordenadas de ingreso) quedan bloqueados contra edición para garantizar auditoría; únicamente podrá actualizarse su `estatusReparacion` mediante una nueva transacción en cola.

## 4. Requisitos Técnicos de Arquitectura PWA

### A. Instalabilidad y Soporte Multiplataforma (`manifest.json` e `index.html`)

- Manifiesto web completo con `display: "standalone"`, `start_url: "./index.html"`, `scope: "./"` e iconos PNG exactos de `192x192` y `512x512`.
- Manejo de `beforeinstallprompt` para instalación asistida en Android/Chrome.
- Compatibilidad explícita con **iOS/Safari**: detección de dispositivo para mostrar instrucciones manuales (*Compartir $\rightarrow$ Agregar a inicio*), etiqueta `<link rel="apple-touch-icon">`, y atributos `autoplay playsinline muted` en el `<video>` de cámara para evitar que WebKit secuestre el visor en pantalla completa.

### B. Estrategias de Caché y Gestión de Almacenamiento (`sw.js`)

- **App Shell (`Cache First`):** Precaché de vistas, estilos, iconos y todos los módulos JS (`db-helper.js`, `camera-helper.js`, `geo-helper.js`, `app.js`).
- **Catálogo de Servicios y Técnicos (`Cache First` con TTL):** Validación de frescura mediante cabecera personalizada `x-sw-timestamp`.
- **Consultas de Historial (`Network First` con Fallback a Caché):** Prioriza datos frescos del servidor cuando hay red y responde desde caché dinámica (limitada a **25 registros** bajo política FIFO) cuando el técnico está offline.

### C. Persistencia Transaccional y Background Sync (`IndexedDB` + `sw.js`)

- Uso exclusivo de promesas explícitas (`new Promise`) manejando `onupgradeneeded`, `tx.oncomplete` y `tx.onerror`.
- Encolado de órdenes nuevas y cambios de estatus en IndexedDB (`estado: 'pendiente'`) ante fallos de red (`fetch().catch()`).
- Sincronización automática en segundo plano mediante `self.addEventListener('sync')` incluso con la aplicación cerrada, notificación a pestañas activas con `postMessage`, y respaldo condicional mediante `window.addEventListener('online')` exclusivamente cuando `!('SyncManager' in window)` (Safari/iOS).

### D. Módulos Éticos de Hardware (`camera-helper.js` y `geo-helper.js`)

- Cero solicitudes automáticas de permisos al cargar la página.
- Pantallas/tarjetas de **Pre-Permiso UX** explicando el motivo de uso antes de invocar `getUserMedia()` o `getCurrentPosition()`.
- Apagado explícito del hardware (`track.stop()`) inmediatamente después de capturar la fotografía o al alternar entre cámara trasera y frontal.

## 5. Entregables del Equipo y Protocolo de Defensa Final

### Entregables Obligatorios

1. **Repositorio Público en GitHub:** Código modular en Vanilla JS, historial de commits que refleje la contribución real de los **4 integrantes** y `README.md` explicando el esquema de *Object Stores* y las estrategias de caché implementadas.
2. **Despliegue Vivo en GitHub Pages:** URL pública HTTPS 100% operativa y auditable en Chrome DevTools sin errores de rutas relativas.

### Dinámica de Evaluación Presencial (Defensa en Equipo e Individual)

La evaluación se realizará conectando la laptop del equipo al proyector y probando en vivo la PWA instalada en un **teléfono móvil (Android o iPhone)**:

1. **Demostración de Flujo Completo (5 minutos – Todo el equipo):**
    - Instalación de la PWA en el teléfono móvil y activación de **Modo Avión** físico.
    - Recepción de un equipo en campo aplicando las reglas de negocio: captura de evidencia fotográfica con pre-permiso y compresión, validación GPS/manual, detección de garantía o cálculo de anticipo del 30% y encolado offline en IndexedDB.
    - Cierre total de la PWA, desactivación del Modo Avión y demostración de la sincronización automática vía *Background Sync*.
2. **Interrogatorio Técnico Individual (90 segundos por integrante):**
    - Cada integrante defenderá el módulo asignado y responderá una pregunta de diagnóstico o modificación en vivo sobre el código (por ejemplo: explicar la compresión con `<canvas>`, el manejo de `tx.oncomplete` en transacciones múltiples, la prevención de condiciones de carrera entre `sync` y `online`, o el funcionamiento de `playsinline` en iOS).