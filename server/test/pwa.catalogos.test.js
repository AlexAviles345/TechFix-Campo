'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const cliente = path.resolve(__dirname, '../../client');
const AHORA = 1800000000000;
const BASE_API = 'https://techfix-campo.duckdns.org/api/v1';

function cargar(opciones) {
  const ajustes = opciones || {};
  const respuestas = new Map();
  const eventos = {};
  const llamadas = [];
  const guardados = [];
  const cache = {
    match: function (request) {
      const respuesta = respuestas.get(request.url);
      return Promise.resolve(respuesta && respuesta.clone());
    },
    put: function (request, respuesta) {
      if (ajustes.sinCuota) return Promise.reject(new Error('Cuota agotada.'));
      respuestas.set(request.url, respuesta.clone());
      return Promise.resolve();
    }
  };
  const contexto = {
    URL, URLSearchParams, Request, Response, Headers, Promise,
    Date: { now: function () { return AHORA; } },
    console: { warn: function () {} },
    self: {
      location: { hostname: 'app.example', origin: 'https://app.example' },
      addEventListener: function (tipo, callback) { eventos[tipo] = callback; }
    },
    importScripts: function () {},
    caches: { open: function () { return Promise.resolve(cache); } },
    fetch: function (request) {
      const url = typeof request === 'string' ? request : request.url;
      llamadas.push(url);
      if (ajustes.sinRed) return Promise.reject(new Error('Sin red.'));
      if (ajustes.responder) return ajustes.responder(url);
      return Promise.resolve(new Response(JSON.stringify({ error: false, data: [] }), {
        headers: { 'Content-Type': 'application/json' }
      }));
    },
    DBHelper: {
      reemplazarTodos: function (store, datos) { guardados.push({ store, datos }); return Promise.resolve(); },
      guardar: function (store, datos) { guardados.push({ store, datos }); return Promise.resolve(); },
      guardarEntregasServidor: function (datos) { guardados.push({ entregas: datos }); return Promise.resolve(); }
    }
  };
  vm.createContext(contexto);
  ['js/config.js', 'js/services/api-client.js', 'sw.js'].forEach(function (archivo) {
    vm.runInContext(fs.readFileSync(path.join(cliente, archivo), 'utf8'), contexto);
  });
  const modulos = vm.runInContext('({ ApiClient, CONFIG })', contexto);
  return { contexto, respuestas, eventos, llamadas, guardados, api: modulos.ApiClient, config: modulos.CONFIG };
}

function respuestaGuardada(edad) {
  return new Response(JSON.stringify({ error: false, data: ['guardado'] }), {
    headers: { 'x-sw-timestamp': String(AHORA - edad) }
  });
}

test.test('TTL considera vencido el limite exacto y descarta fechas futuras o ausentes', function () {
  const entorno = cargar();
  const ttl = entorno.config.TTL_MS.CATALOGO;
  assert.equal(entorno.contexto.esFresca(respuestaGuardada(ttl - 1), ttl), true);
  assert.equal(entorno.contexto.esFresca(respuestaGuardada(ttl), ttl), false);
  assert.equal(entorno.contexto.esFresca(respuestaGuardada(-1), ttl), false);
  assert.equal(entorno.contexto.esFresca(new Response('{}'), ttl), false);
});

test.test('Cache First devuelve la copia fresca sin consultar la red', function () {
  const e = cargar();
  const request = new Request(BASE_API + '/catalogo-servicios');
  e.respuestas.set(request.url, respuestaGuardada(1000));
  return e.contexto.cacheFirstConTTL(request, e.config.TTL_MS.CATALOGO)
    .then(function (respuesta) { return respuesta.json(); })
    .then(function (cuerpo) {
      assert.deepEqual(cuerpo.data, ['guardado']);
      assert.equal(e.llamadas.length, 0);
    });
});

test.test('Una copia vencida se renueva con timestamp y conserva el cuerpo para ambos consumidores', function () {
  const e = cargar();
  const request = new Request(BASE_API + '/catalogo-servicios');
  e.respuestas.set(request.url, respuestaGuardada(e.config.TTL_MS.CATALOGO));
  return e.contexto.cacheFirstConTTL(request, e.config.TTL_MS.CATALOGO)
    .then(function (respuesta) {
      assert.equal(respuesta.headers.get('x-sw-timestamp'), String(AHORA));
      return Promise.all([respuesta.json(), e.respuestas.get(request.url).json()]);
    })
    .then(function (cuerpos) {
      assert.deepEqual(cuerpos[0], cuerpos[1]);
      assert.equal(e.llamadas.length, 1);
    });
});

test.test('Sin red se permite una copia vencida; sin copia se devuelve 503 JSON', function () {
  const e = cargar({ sinRed: true });
  const guardado = new Request(BASE_API + '/clientes');
  e.respuestas.set(guardado.url, respuestaGuardada(25 * 3600000));
  return e.contexto.cacheFirstConTTL(guardado, e.config.TTL_MS.CLIENTES)
    .then(function (respuesta) {
      assert.equal(respuesta.status, 200);
      return e.contexto.cacheFirstConTTL(new Request(BASE_API + '/tecnicos'), e.config.TTL_MS.TECNICOS);
    })
    .then(function (respuesta) {
      assert.equal(respuesta.status, 503);
      return respuesta.json();
    })
    .then(function (cuerpo) { assert.equal(cuerpo.errorCode, 'SIN_CONEXION'); });
});

test.test('Una respuesta 500 no reemplaza la copia guardada', function () {
  const e = cargar({ responder: function () { return Promise.resolve(new Response('{}', { status: 500 })); } });
  const request = new Request(BASE_API + '/catalogo-servicios');
  e.respuestas.set(request.url, respuestaGuardada(25 * 3600000));
  return e.contexto.cacheFirstConTTL(request, e.config.TTL_MS.CATALOGO)
    .then(function (respuesta) { return respuesta.json(); })
    .then(function (cuerpo) { assert.deepEqual(cuerpo.data, ['guardado']); });
});

test.test('Agotar la cuota de cache no impide entregar una respuesta de red correcta', function () {
  const e = cargar({ sinCuota: true });
  return e.contexto.cacheFirstConTTL(new Request(BASE_API + '/catalogo-servicios'), e.config.TTL_MS.CATALOGO)
    .then(function (respuesta) { assert.equal(respuesta.status, 200); return respuesta.json(); })
    .then(function (cuerpo) { assert.equal(cuerpo.error, false); });
});

test.test('El router TTL distingue query strings y omite POST, historial y otros origenes', function () {
  const e = cargar();
  function interceptar(url, metodo) {
    let respuesta;
    e.eventos.fetch({ request: new Request(url, { method: metodo || 'GET' }), respondWith: function (promesa) { respuesta = promesa; } });
    return respuesta;
  }
  assert.equal(interceptar(BASE_API + '/clientes', 'POST'), undefined);
  assert.equal(interceptar(BASE_API + '/ordenes'), undefined);
  assert.equal(interceptar('https://otro.example/api/v1/clientes'), undefined);
  return Promise.all([
    interceptar(BASE_API + '/clientes?frecuente=true'),
    interceptar(BASE_API + '/clientes?frecuente=false')
  ]).then(function () {
    assert.equal(e.respuestas.size, 2);
    assert.ok(Array.from(e.respuestas.keys()).every(function (url) { return url.startsWith(BASE_API); }));
  });
});

test.test('ApiClient devuelve data y codifica filtros y folios', function () {
  const e = cargar();
  return e.api.obtenerHistorialOrdenes({ numeroSerie: 'A&B', desde: 0, limite: undefined })
    .then(function (datos) {
      assert.deepEqual(datos, []);
      const url = new URL(e.llamadas[0]);
      assert.equal(url.searchParams.get('numeroSerie'), 'A&B');
      assert.equal(url.searchParams.get('desde'), '0');
      assert.equal(url.searchParams.has('limite'), false);
      return e.api.obtenerOrden('A/B?#');
    })
    .then(function () { assert.ok(e.llamadas[1].endsWith('/ordenes/A%2FB%3F%23')); });
});

test.test('ApiClient comunica errores HTTP, errores de negocio, JSON invalido y fallos de red', function () {
  const escenarios = [
    { sinRed: true },
    { responder: function () { return Promise.resolve(new Response('no-json')); } },
    { responder: function () { return Promise.resolve(new Response('null')); } },
    { responder: function () { return Promise.resolve(new Response('{}')); } },
    { responder: function () { return Promise.resolve(new Response('{"error":true,"message":"Sin permiso"}', { status: 403 })); } },
    { responder: function () { return Promise.resolve(new Response('{"error":true,"message":"Dato invalido"}')); } }
  ];
  return Promise.all(escenarios.map(function (opciones) {
    return assert.rejects(cargar(opciones).api.obtenerClientes(), function (error) { return typeof error.message === 'string' && error.message.length > 0; });
  }));
});

test.test('Hidratacion usa reemplazo atomico para servicios y upsert para clientes, sin tocar el outbox', function () {
  const e = cargar({ responder: function (url) {
    const datos = url.includes('/clientes') ? [{ idCliente: 'CLI-01' }] : [{ id: 'dato' }];
    return Promise.resolve(new Response(JSON.stringify({ error: false, data: datos })));
  } });
  return e.api.hidratarCatalogosLocales().then(function (resultado) {
    assert.equal(resultado, undefined);
    assert.equal(e.guardados.length, 3);
    assert.ok(e.guardados.some(function (g) { return g.store === e.config.STORES.CATALOGO; }));
    assert.ok(e.guardados.some(function (g) { return g.store === e.config.STORES.CLIENTES; }));
    assert.ok(e.guardados.some(function (g) { return g.entregas; }));
    assert.ok(e.guardados.every(function (g) { return g.store !== e.config.STORES.ORDENES; }));
    const historial = new URL(e.llamadas.find(function (url) { return url.includes('/ordenes'); }));
    assert.equal(historial.searchParams.get('estatus'), 'entregado');
    assert.equal(Number(historial.searchParams.get('desde')), AHORA - 30 * 86400000);
  });
});

test.test('Una hidratacion sin red no inicia escrituras en IndexedDB', function () {
  const e = cargar({ sinRed: true });
  return assert.rejects(e.api.hidratarCatalogosLocales())
    .then(function () { assert.equal(e.guardados.length, 0); });
});
