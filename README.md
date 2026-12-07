# TechFix-Campo

PWA para recepción de equipos en campo y trazabilidad de reparaciones, con almacenamiento local y sincronización al recuperar la conexión. El cliente usa JavaScript Vanilla y promesas explícitas, sin frameworks ni librerías de PWA o IndexedDB.

- **PWA:** https://alexaviles345.github.io/TechFix-Campo/
- **API:** https://techfix-campo.duckdns.org/api/v1
- **Swagger:** https://techfix-campo.duckdns.org/api-docs/
- **Especificación:** [actividad inicial](.docs/actividad_Inicial.md).

El App Shell, el asistente de recepción con cotización y confirmación, la bandeja, el detalle con cambios de estatus, el panel de taller y los módulos de persistencia, sincronización, hardware, reglas y caché están integrados. La estabilización, las pruebas físicas y la preparación de la defensa siguen el [plan de trabajo](.docs/04-proceso/plan-de-trabajo.md).

## Ejecutar en local

Desde la raíz del repositorio:

```bash
npx http-server ./client -p 8080 -c-1
```

Abrir `http://localhost:8080`. El Service Worker requiere un contexto seguro: HTTPS en producción o localhost en desarrollo. `file://` no permite probar la PWA. Para teléfonos físicos, usar la URL HTTPS de GitHub Pages.

La API local se ejecuta por separado en `http://localhost:3000/api/v1`, siguiendo [server/README.md](server/README.md). `client/js/config.js` selecciona esa URL en localhost/127.0.0.1 y la API HTTPS en producción. Sólo `client/` se publica en Pages; la API y MySQL se despliegan en EC2 mediante Jenkins.

## Estrategias de caché

`client/sw.js` separa tres contenedores de Cache API:

| Contenedor | Recursos | Estrategia | Vigencia o límite |
|---|---|---|---|
| `techfix-shell-vN` | HTML, CSS, todos los módulos JS, manifest e iconos | Cache First; precaché durante `install` | Una versión del shell; `activate` elimina las versiones anteriores |
| `techfix-datos-v1` | `GET /catalogo-servicios`, `/tecnicos`, `/clientes`, incluidos sus filtros | Cache First con TTL | Servicios: 12 h; técnicos y clientes: 24 h |
| `techfix-historial-v1` | `GET /ordenes` y `/ordenes/:folio`, incluidos sus filtros | Network First con fallback a la misma URL guardada | 25 respuestas compartidas entre listas y detalles, bajo FIFO |

Una entrada de historial representa una **respuesta HTTP**, que puede contener una lista de órdenes o un detalle. El límite de 25 no limita la cantidad de órdenes de MySQL o IndexedDB.

### Catálogos y TTL

El SW reconstruye cada respuesta correcta con `x-sw-timestamp`, usando el instante en que se recibió. Dentro del TTL responde desde caché; al vencerlo intenta renovar desde la API. Si falla la conexión o la API no devuelve una respuesta correcta, conserva la copia disponible aunque esté vencida (decisión D-08). Sin conexión ni copia, devuelve un error JSON con HTTP 503.

`ApiClient.hidratarCatalogosLocales()` se ejecuta al arrancar sin bloquear la interfaz: copia los servicios a `catalogo_servicios`, actualiza clientes por llave y guarda entregas recientes en `bitacora_taller` para detectar garantías. Los clientes capturados localmente se conservan. En la primera visita repite la hidratación al recibir control del SW, para llenar la caché también cuando las primeras consultas precedieron a su activación.

### Historial y FIFO

Cada consulta intenta obtener datos actuales de la red, aunque ya tenga una copia. Las respuestas correctas se estampan y guardan usando como llave la URL completa. Si falla la conexión, se recupera únicamente la misma consulta; una URL nueva, con otros filtros o expulsada por FIFO devuelve HTTP 503 si no hay red.

Después de guardar, `limpiarFIFO()` consulta `cache.keys()` y elimina la primera llave recursivamente hasta quedar en 25 entradas. `Cache.put()` reinserta al final una consulta renovada; leerla desde caché offline conserva su posición. Guardar y limpiar se ejecutan en secuencia para coordinar consultas simultáneas.

Los HTTP 4xx/5xx conservan su estado y no reemplazan la copia anterior. Un fallo de cuota o de Cache Storage no impide entregar una respuesta de red correcta.

### App Shell, rutas y actualizaciones

El SW se registra como `./sw.js` y controla `/TechFix-Campo/` en Pages. Las rutas del manifest, los scripts, estilos e iconos son relativas. Una navegación sin red recupera `./index.html`; el router usa hashes para evitar rutas 404 en Pages.

Al modificar un recurso del App Shell:

1. Actualizar `APP_SHELL` si se agrega, mueve o elimina un archivo.
2. Subir `VERSION` en `sw.js` dentro del mismo PR.
3. Comprobar la actualización con la versión anterior instalada, además de una instalación limpia.

`install` precarga el shell y llama a `skipWaiting()`; `activate` conserva el shell vigente, los catálogos y el historial, elimina contenedores anteriores y ejecuta `clients.claim()`.

Los métodos distintos de GET no se guardan en Cache API. Las órdenes y movimientos pendientes se conservan en IndexedDB y se envían mediante el Outbox y Background Sync, con respaldo en navegadores sin esa API. La limpieza FIFO del historial no borra esas transacciones. El [modelo de datos](.docs/02-arquitectura/modelo-de-datos.md) describe los cuatro Object Stores, índices y transacciones.

## Esquema de Object Stores

La base local es `techfix-campo-db`, versión `1`. `DBHelper.abrirDB()` crea sus cuatro stores e índices en `onupgradeneeded`. Los índices no son únicos; las claves primarias identifican cada registro sin autoincremento.

| Object Store | Clave primaria (`keyPath`) | Índices | Contenido y uso offline |
|---|---|---|---|
| `catalogo_servicios` | `codigoServicio` | Ninguno | Tarifas y refacciones para el cotizador. La hidratación reemplaza el catálogo en una sola transacción. |
| `clientes_frecuentes` | `idCliente` | `por_telefono` → `telefono` | Clientes descargados y capturados en campo. Se actualizan por clave sin borrar clientes locales. |
| `outbox_ordenes` | `folioOrden` | `por_estatusSync` → `estatusSync`; `por_numeroSerie` → `equipo.numeroSerie` | Recepciones con cliente, equipo, fotos JPEG comprimidas, cotización y ubicación. El folio se asigna después de validar la recepción. |
| `bitacora_taller` | `idMovimiento` | `por_folio` → `folioOrden`; `por_numeroSerie` → `numeroSerie`; `por_estatusSync` → `estatusSync` | Movimientos de reparación y entregas descargadas para consultar garantías por número de serie. |

Los técnicos se conservan en Cache API con TTL de 24 horas; no requieren un quinto store. El equipo viaja dentro de la orden. Cada movimiento usa su propia clave para que un reintento de envío no duplique el cambio en el servidor.

`guardarOrdenNueva()` escribe la orden y su cliente dentro de una transacción `readwrite` sobre `outbox_ordenes` y `clientes_frecuentes`. `registrarMovimiento()` escribe el movimiento y actualiza el estado operativo en una transacción sobre `bitacora_taller` y `outbox_ordenes`, respetando RN-07. `reemplazarTodos()` ejecuta `clear` y los `put` del catálogo dentro de la misma transacción: si falla, se conserva el catálogo anterior. Las promesas se resuelven en `tx.oncomplete`, y se rechazan en `tx.onerror` o `tx.onabort`; el éxito de un `put` aislado todavía no confirma toda la operación.

Las órdenes y movimientos pasan por `pendiente`, `sincronizado` o `rechazado`. Un fallo de red conserva el registro pendiente; un envío correcto lo marca sincronizado y un rechazo definitivo de la API conserva su motivo para mostrarlo. Las órdenes se envían antes que sus movimientos. Las fotos, serie y coordenadas originales de una recepción sincronizada quedan protegidas; los cambios de estatus se encolan como movimientos nuevos.

### Comprobar persistencia al reiniciar

Esta comprobación se hace en un perfil de prueba, sin borrar sus datos entre pasos:

1. Abrir la PWA con red y esperar a que termine la hidratación de catálogos y clientes.
2. Activar Offline, completar una recepción y anotar su folio. Verificar en DevTools → Application → IndexedDB que la orden esté `pendiente` en `outbox_ordenes`, con su cliente en `clientes_frecuentes`.
3. Cerrar todas las ventanas de ese perfil y volver a abrir la PWA con el mismo perfil, todavía sin conexión. Comprobar que el catálogo, el cliente, la orden y sus fotos siguen disponibles y que el folio y el estado pendiente no cambiaron.
4. Recuperar la conexión y comprobar el envío de la misma orden. En navegadores sin Background Sync, reabrir la app para activar el respaldo. Esta prueba de persistencia no sustituye la prueba física de sincronización con la app cerrada.

El esquema detallado y los atributos están en el [modelo de datos](.docs/02-arquitectura/modelo-de-datos.md); los resultados de reinicio en navegador y las pruebas físicas se registran en [calidad](.docs/06-calidad/pruebas-en-dispositivos.md).

## Verificación

Desde `server/`:

```bash
npm ci
npm test
npm run test:pwa
npm run check:async
```

Las pruebas HTTP usan repositorios en memoria; las de PWA cargan los módulos reales del cliente con dobles de las APIs del navegador. Las comprobaciones de instalación, alcance y almacenamiento también se realizan en navegador. Consultar la [auditoría de la PWA](.docs/06-calidad/auditoria-pwa.md) y la [matriz de pruebas](.docs/06-calidad/matriz-de-pruebas.md).

## Documentación

Para estudiar el código y preparar la defensa, consulta las [guías detalladas por integrante](.docs/05-integrantes/README.md): cada carpeta incluye archivos de consulta, explicación de funciones y flujos, ejercicios y preguntas de evaluación.

- [Índice y arquitectura](.docs/README.md).
- [Contrato de módulos](.docs/02-arquitectura/contratos-de-modulos.md).
- [Service Worker y caché](.docs/02-arquitectura/service-worker-y-cache.md).
- [Despliegue EC2, Jenkins y Nginx](.docs/03-api/despliegue-ec2-jenkins-nginx.md).
- [Pruebas en dispositivos físicos](.docs/06-calidad/pruebas-en-dispositivos.md).
