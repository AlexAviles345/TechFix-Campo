# Service Worker y estrategias de caché

Diseño de `client/sw.js`. Dueño: Integrante 1 (el bloque `sync` es del Integrante 3). Los contenedores también se describen en [modelo-de-datos › Cache API](./modelo-de-datos.md#cache-api).

El SW implementa App Shell Cache First, catálogos con TTL (T1.4) e historial/detalle Network First con FIFO (T1.5). `ApiClient.obtenerHistorialOrdenes(filtros)` y `obtenerOrden(folio)` usan esta última estrategia sin cambiar sus contratos.

Listas y detalles comparten un máximo de 25 respuestas en `techfix-historial-v1`, con la URL completa (incluidos filtros) como llave. Cada respuesta de red correcta se estampa con `x-sw-timestamp`. `Cache.put()` reinserta una consulta actualizada al final; leerla desde caché sin red no cambia el orden. `limpiarFIFO()` elimina `keys()[0]` recursivamente hasta cumplir el límite. Las escrituras y limpiezas se serializan para evitar expulsiones inconsistentes ante consultas simultáneas.

Sólo un fallo de conexión activa el fallback a la misma consulta guardada. Un HTTP 4xx/5xx conserva su estado y no reemplaza la copia anterior. Sin red ni copia se devuelve 503 JSON. Un fallo de Cache Storage no impide entregar una respuesta de red correcta. Nunca se recuperan órdenes desde la caché de catálogos o del App Shell.

`ApiClient.hidratarCatalogosLocales()` se ejecuta al abrir la app sin bloquear las vistas. En la primera visita se repite al recibir `controllerchange`, porque las consultas anteriores a `clients.claim()` aún no pasan por el SW. El catálogo se reemplaza en una transacción; los clientes se actualizan por llave para conservar clientes nuevos locales. Las entregas de los últimos 30 días se copian a la bitácora para RN-04 (hasta 100 por consulta, límite actual de la API). Se conserva lo local si falla la red.

## Contenedores de Cache API

| Contenedor | Contenido | Estrategia | Límite |
|---|---|---|---|
| `techfix-shell-vN` | `index.html`, CSS, **todos** los JS, `manifest.json`, iconos | Cache First (precache en `install`) | — |
| `techfix-datos-v1` | `GET /catalogo-servicios`, `/tecnicos`, `/clientes` | Cache First con TTL (`x-sw-timestamp`) | TTL 12 h / 24 h / 24 h |
| `techfix-historial-v1` | `GET /ordenes`, `/ordenes/:folio` | Network First con fallback a caché | **25 entradas, FIFO** |

## Enrutador del evento `fetch`

```text
petición
 ├─ método ≠ GET ──────────────────────────▶ no se intercepta (Network Only; si falla, el .catch del cliente encola)
 ├─ API /catalogo-servicios|/tecnicos|/clientes ▶ cacheFirstConTTL(req, ttl)
 ├─ API /ordenes o /ordenes/:folio ────────▶ networkFirstFIFO(req)
 ├─ otra ruta de la API ──────────────────▶ no se intercepta
 ├─ mismo origen (App Shell) ──────────────▶ Cache First; si es navegación sin red → ./index.html
 └─ otro origen ───────────────────────────▶ no se intercepta
```

## Pseudocódigo de referencia

```javascript
function cacheFirstConTTL(request, ttlMs) {
  return caches.open(CACHE_DATOS).then(function (cache) {
    return cache.match(request).then(function (enCache) {
      if (enCache && esFresca(enCache, ttlMs)) return enCache;
      return fetch(request)
        .then(function (red) {
          if (!red.ok) return enCache || red;
          return estampar(red).then(function (estampada) {      // inyecta x-sw-timestamp
            return cache.put(request, estampada.clone()).then(function () { return estampada; });
          });
        })
        .catch(function () {
          return enCache || respuestaSinConexion(request);       // D-08: vencida antes que nada
        });
    });
  });
}

function networkFirstFIFO(request) {
  return fetch(request).then(function (red) {
    if (!red.ok) return red;
    return estampar(red.clone()).then(function (estampada) {
      // guardarHistorial encola put + limpiarFIFO como una operación secuencial.
      return guardarHistorial(request, estampada)
        .catch(function () { /* conservar la respuesta aunque falle el almacenamiento */ })
        .then(function () { return estampada; });
    }).catch(function () { return red; });
  }, function () {
    return caches.open(CACHE_HISTORIAL).then(function (cache) { return cache.match(request); })
      .then(function (enCache) { return enCache || respuestaSinConexion(request); })
      .catch(function () { return respuestaSinConexion(request); });
  });
}
```

`respuestaSinConexion(request)` regresa `new Response(JSON.stringify({ error: true, statusCode: 503, timestamp: Date.now(), path: new URL(request.url).pathname, method: request.method, message: 'Sin conexión.', errorCode: 'SIN_CONEXION', details: [] }), { status: 503, headers: { 'Content-Type': 'application/json' } })`.

## Ciclo de vida

- `install`: `caches.open(CACHE_SHELL).then(c => c.addAll(APP_SHELL)).then(() => self.skipWaiting())`.
- `activate`: borrar todo contenedor que no esté en la lista blanca `[CACHE_SHELL, CACHE_DATOS, CACHE_HISTORIAL]` y luego `self.clients.claim()`.
- `sync` (I3): si `event.tag === CONFIG.SYNC_TAG` → `event.waitUntil(SyncHelper.sincronizarOutbox().then(notificar).catch(err => { notificarFallo(); throw err; }))`. El `throw` es lo que hace que el navegador reprograme el reintento.

## Regla de oro del versionado

> **Cualquier PR que agregue, renombre o modifique un archivo del App Shell debe (1) agregarlo a `APP_SHELL` y (2) subir `VERSION` en `sw.js`.** El navegador compara `sw.js` byte por byte: si `sw.js` no cambia, los usuarios se quedan con el código viejo en caché.

Si un archivo de `APP_SHELL` no existe, `addAll` falla y **el Service Worker entero no se instala**. Revisa rutas antes de subir.
