'use strict';

importScripts('./js/config.js', './js/helpers/db-helper.js', './js/helpers/sync-helper.js');

const VERSION = 'v12';
const CACHE_SHELL = 'techfix-shell-' + VERSION;
const CACHE_DATOS = 'techfix-datos-v1';
const CACHE_HISTORIAL = 'techfix-historial-v1';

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
  './js/services/sync-cliente.js',
  './js/services/outbox-service.js',
  './js/domain/orden.js',
  './js/domain/cotizador.js',
  './js/domain/reglas-negocio.js',
  './js/domain/estatus.js',
  './js/ui/ui-helpers.js',
  './js/ui/router.js',
  './js/ui/paso-evidencia.js',
  './js/ui/paso-ubicacion.js',
  './js/ui/vista-bandeja.js',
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

self.addEventListener('fetch', function (evento) {
  const request = evento.request;
  const url = new URL(request.url);

  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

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
