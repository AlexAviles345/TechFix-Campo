# Service Worker y estrategias de caché

Diseño de `client/sw.js`. Dueño: Integrante 1 (el bloque `sync` es del Integrante 3). Los contenedores también se describen en [modelo-de-datos › Cache API](./modelo-de-datos.md#cache-api).

T1.4 implementa el App Shell y la caché TTL de catálogos. El historial y el detalle se consultan mediante `ApiClient`, pero su estrategia Network First con FIFO corresponde a T1.5 y sigue pendiente.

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
 ├─ mismo origen (App Shell) ──────────────▶ Cache First; si es navegación sin red → ./index.html
 ├─ API /catalogo-servicios|/tecnicos|/clientes ▶ cacheFirstConTTL(req, ttl)
 ├─ API /ordenes… ─────────────────────────▶ networkFirstFIFO(req)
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
            cache.put(request, estampada.clone());
            return estampada;
          });
        })
        .catch(function () {
          return enCache || respuestaSinConexion();              // D-08: vencida antes que nada
        });
    });
  });
}

function networkFirstFIFO(request) {
  return fetch(request)
    .then(function (red) {
      if (!red.ok) return red;
      return estampar(red).then(function (estampada) {
        return caches.open(CACHE_HISTORIAL).then(function (cache) {
          return cache.put(request, estampada.clone())
            .then(function () { return limpiarFIFO(CACHE_HISTORIAL, CONFIG.HISTORIAL_LIMITE_FIFO); })
            .then(function () { return estampada; });
        });
      });
    })
    .catch(function () {
      return caches.match(request).then(function (enCache) {
        return enCache || respuestaSinConexion();
      });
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
