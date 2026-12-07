'use strict';

importScripts('./js/config.js', './js/helpers/db-helper.js', './js/helpers/sync-helper.js');

const VERSION = 'v26';
const CACHE_SHELL = 'techfix-shell-' + VERSION;
const CACHE_DATOS = 'techfix-datos-v1';
const CACHE_HISTORIAL = 'techfix-historial-v1';
let escrituraHistorial = Promise.resolve();

const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/base.css',
  './css/layout.css',
  './css/componentes.css',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './js/config.js',
  './js/helpers/db-helper.js',
  './js/helpers/sync-helper.js',
  './js/helpers/camera-helper.js',
  './js/helpers/geo-helper.js',
  './js/services/api-client.js',
  './js/services/sync-cliente.js',
  './js/services/outbox-service.js',
  './js/domain/orden.js',
  './js/domain/cotizador.js',
  './js/domain/reglas-negocio.js',
  './js/domain/estatus.js',
  './js/domain/metricas.js',
  './js/ui/ui-helpers.js',
  './js/ui/router.js',
  './js/ui/paso-evidencia.js',
  './js/ui/paso-ubicacion.js',
  './js/ui/vista-recepcion.js',
  './js/ui/vista-bandeja.js',
  './js/ui/vista-orden.js',
  './js/ui/vista-taller.js',
  './js/app.js'
];

self.addEventListener('install', function (evento) {
  evento.waitUntil(
    caches.open(CACHE_SHELL)
      .then(function (cache) {
        return cache.addAll(APP_SHELL);
      })
      .then(function () {
        return self.skipWaiting();
      })
  );
});

self.addEventListener('activate', function (evento) {
  const cachesPermitidos = [CACHE_SHELL, CACHE_DATOS, CACHE_HISTORIAL];

  evento.waitUntil(
    caches.keys()
      .then(function (nombres) {
        return Promise.all(nombres.map(function (nombre) {
          if (cachesPermitidos.indexOf(nombre) !== -1) return Promise.resolve(false);
          return caches.delete(nombre);
        }));
      })
      .then(function () {
        return self.clients.claim();
      })
  );
});

function estampar(respuesta) {
  const headers = new Headers(respuesta.headers);
  headers.set('x-sw-timestamp', String(Date.now()));
  return respuesta.blob().then(function (cuerpo) {
    return new Response(cuerpo, { status: respuesta.status, statusText: respuesta.statusText, headers: headers });
  });
}

function esFresca(respuesta, ttlMs) {
  const timestamp = Number(respuesta.headers.get('x-sw-timestamp'));
  const edad = Date.now() - timestamp;
  return timestamp > 0 && edad >= 0 && edad < ttlMs;
}

function respuestaSinConexion(request) {
  return new Response(JSON.stringify({
    error: true, statusCode: 503, timestamp: Date.now(),
    path: new URL(request.url).pathname, method: request.method,
    message: 'Sin conexión y sin una copia guardada de estos datos.',
    errorCode: 'SIN_CONEXION', details: []
  }), { status: 503, headers: { 'Content-Type': 'application/json' } });
}

function cacheFirstConTTL(request, ttlMs) {
  return caches.open(CACHE_DATOS).then(function (cache) {
    return cache.match(request).then(function (enCache) {
      if (enCache && esFresca(enCache, ttlMs)) return enCache;
      return fetch(request).then(function (red) {
        if (!red.ok) return enCache || red;
        return estampar(red.clone()).then(function (estampada) {
          return cache.put(request, estampada.clone())
            .catch(function (error) { console.warn('[TechFix] No se pudo guardar la caché de datos.', error.message); })
            .then(function () { return estampada; });
        }).catch(function () { return red; });
      }).catch(function () { return enCache || respuestaSinConexion(request); });
    });
  }).catch(function () {
    // La red debe seguir funcionando aunque Cache Storage no esté disponible.
    return fetch(request).catch(function () { return respuestaSinConexion(request); });
  });
}

function limpiarFIFO(nombre, maximo) {
  return caches.open(nombre).then(function (cache) {
    return cache.keys().then(function (llaves) {
      if (llaves.length <= maximo) return;
      return cache.delete(llaves[0]).then(function () {
        return limpiarFIFO(nombre, maximo);
      });
    });
  });
}

function guardarHistorial(request, respuesta) {
  // Las consultas salen a la red en paralelo, pero guardar y expulsar deben
  // ir juntos: dos limpiezas simultáneas podrían borrar la misma entrada.
  const escritura = escrituraHistorial.then(function () {
    return caches.open(CACHE_HISTORIAL).then(function (cache) {
      return cache.put(request, respuesta.clone());
    }).then(function () {
      return limpiarFIFO(CACHE_HISTORIAL, CONFIG.HISTORIAL_LIMITE_FIFO);
    });
  });
  escrituraHistorial = escritura.catch(function () { return undefined; });
  return escritura;
}

function networkFirstFIFO(request) {
  return fetch(request).then(function (red) {
    // Un 404/4xx/5xx conserva su estado real; no se guarda como historial
    // ni se oculta mostrando una orden vieja en su lugar.
    if (!red.ok) return red;
    return estampar(red.clone()).then(function (estampada) {
      return guardarHistorial(request, estampada)
        .catch(function (error) { console.warn('[TechFix] No se pudo guardar el historial.', error.message); })
        .then(function () { return estampada; });
    }).catch(function () { return red; });
  }, function () {
    return caches.open(CACHE_HISTORIAL).then(function (cache) {
      return cache.match(request);
    }).then(function (guardada) {
      return guardada || respuestaSinConexion(request);
    }).catch(function () { return respuestaSinConexion(request); });
  });
}

self.addEventListener('fetch', function (evento) {
  const request = evento.request;
  const url = new URL(request.url);

  if (request.method !== 'GET') return;

  const api = new URL(CONFIG.API_BASE_URL);
  const base = api.pathname.replace(/\/$/, '');
  const esAPI = url.origin === api.origin && (url.pathname === base || url.pathname.indexOf(base + '/') === 0);
  if (esAPI) {
    const ruta = url.pathname.slice(base.length).replace(/\/$/, '');
    const ttl = {
      '/catalogo-servicios': CONFIG.TTL_MS.CATALOGO,
      '/tecnicos': CONFIG.TTL_MS.TECNICOS,
      '/clientes': CONFIG.TTL_MS.CLIENTES
    };
    if (Object.prototype.hasOwnProperty.call(ttl, ruta)) {
      evento.respondWith(cacheFirstConTTL(request, ttl[ruta]));
    } else if (ruta === '/ordenes' || /^\/ordenes\/[^/]+$/.test(ruta)) {
      evento.respondWith(networkFirstFIFO(request));
    }
    // Sólo se interceptan catálogos, listas de órdenes y detalles de orden.
    return;
  }
  if (url.origin !== self.location.origin) return;

  evento.respondWith(
    caches.open(CACHE_SHELL)
      .then(function (cache) {
        return cache.match(request)
          .then(function (respuestaCache) {
            if (respuestaCache) return respuestaCache;

            return fetch(request)
              .then(function (respuestaRed) {
                if (!respuestaRed || !respuestaRed.ok) return respuestaRed;
                return cache.put(request, respuestaRed.clone())
                  .then(function () {
                    return respuestaRed;
                  });
              })
              .catch(function (error) {
                if (request.mode === 'navigate') {
                  return cache.match('./index.html');
                }
                throw error;
              });
          });
      })
  );
});

// === SYNC (Integrante 3) ===
self.addEventListener('sync', function (evento) {
  if (evento.tag !== CONFIG.SYNC_TAG) return;

  evento.waitUntil(
    SyncHelper.sincronizarOutbox()
      .then(function (resumen) {
        return notificarClientes(CONFIG.MENSAJES_SW.SYNC_COMPLETADO, resumen);
      })
      .catch(function (error) {
        return notificarClientes(CONFIG.MENSAJES_SW.SYNC_FALLIDO, {
          mensaje: error.message,
          resumen: error.resumen || null
        }).then(function () {
          throw error;   // relanzar: el navegador reintenta el sync más tarde
        });
      })
  );
});

function notificarClientes(tipo, datos) {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then(function (clientes) {
      clientes.forEach(function (cliente) {
        cliente.postMessage({ tipo: tipo, datos: datos, timestamp: Date.now() });
      });
    });
}
// === FIN SYNC ===
