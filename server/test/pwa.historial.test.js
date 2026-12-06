'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { cargar, AHORA, BASE_API } = require('./support/contexto-pwa');

function respuesta(dato) { return new Response(JSON.stringify({ error: false, data: dato })); }
function consulta(numero) { return new Request(BASE_API + '/ordenes?numeroSerie=SERIE-' + numero); }

test.test('Network First consulta siempre la API y renueva una entrada ya guardada', function () {
  let version = 1;
  const e = cargar({ responder: function () { return Promise.resolve(respuesta(version++)); } });
  const request = consulta(1);
  return e.contexto.networkFirstFIFO(request)
    .then(function (red) { return red.json(); })
    .then(function (cuerpo) { assert.equal(cuerpo.data, 1); return e.contexto.networkFirstFIFO(request); })
    .then(function (red) {
      assert.equal(red.headers.get('x-sw-timestamp'), String(AHORA));
      return Promise.all([red.json(), e.historial.get(request.url).clone().json()]);
    })
    .then(function (cuerpos) {
      assert.equal(cuerpos[0].data, 2);
      assert.deepEqual(cuerpos[0], cuerpos[1]);
      assert.equal(e.llamadas.length, 2);
      assert.equal(e.historial.size, 1);
    });
});

test.test('Sin red recupera la misma consulta de historial desde su cache', function () {
  const e = cargar({ sinRed: true });
  const request = consulta(1);
  e.historial.set(request.url, respuesta(['guardada']));
  return e.contexto.networkFirstFIFO(request).then(function (red) { return red.json(); })
    .then(function (cuerpo) { assert.deepEqual(cuerpo.data, ['guardada']); });
});

test.test('Sin red ni copia devuelve 503 JSON sin usar datos de otros contenedores', function () {
  const e = cargar({ sinRed: true });
  const request = consulta(1);
  e.respuestas.set(request.url, respuesta('contenedor incorrecto'));
  return e.contexto.networkFirstFIFO(request).then(function (red) {
    assert.equal(red.status, 503);
    return red.json();
  }).then(function (cuerpo) {
    assert.equal(cuerpo.errorCode, 'SIN_CONEXION');
    assert.equal(cuerpo.path, '/api/v1/ordenes');
  });
});

test.test('FIFO conserva las ultimas 25 inserciones tras 30 consultas simultaneas', function () {
  const e = cargar();
  return Promise.all(Array.from({ length: 30 }, function (_, indice) {
    return e.contexto.networkFirstFIFO(consulta(indice));
  })).then(function () {
    assert.equal(e.historial.size, 25);
    for (let indice = 0; indice < 30; indice++) {
      assert.equal(e.historial.has(consulta(indice).url), indice >= 5);
    }
  });
});

test.test('Una respuesta nueva renueva la insercion de la consulta como hace Cache.put', function () {
  const e = cargar();
  return Promise.all(Array.from({ length: 25 }, function (_, indice) { return e.contexto.networkFirstFIFO(consulta(indice)); }))
    .then(function () { return e.contexto.networkFirstFIFO(consulta(0)); })
    .then(function () { return e.contexto.networkFirstFIFO(consulta(25)); })
    .then(function () {
      assert.equal(e.historial.size, 25);
      assert.equal(e.historial.has(consulta(0).url), true);
      assert.equal(e.historial.has(consulta(1).url), false);
      assert.equal(e.historial.has(consulta(25).url), true);
    });
});

test.test('Leer una consulta offline no renueva su posicion FIFO', function () {
  const opciones = {};
  const e = cargar(opciones);
  return Promise.all(Array.from({ length: 25 }, function (_, indice) { return e.contexto.networkFirstFIFO(consulta(indice)); }))
    .then(function () { opciones.sinRed = true; return e.contexto.networkFirstFIFO(consulta(0)); })
    .then(function () { opciones.sinRed = false; return e.contexto.networkFirstFIFO(consulta(25)); })
    .then(function () {
      assert.equal(e.historial.has(consulta(0).url), false);
      assert.equal(e.historial.has(consulta(1).url), true);
    });
});

test.test('Listas filtradas y detalles comparten el limite de 25 entradas', function () {
  const e = cargar();
  const urls = Array.from({ length: 30 }, function (_, indice) {
    return indice % 2 ? BASE_API + '/ordenes/FOLIO-' + indice : consulta(indice).url;
  });
  return Promise.all(urls.map(function (url) { return e.contexto.networkFirstFIFO(new Request(url)); }))
    .then(function () { assert.equal(e.historial.size, 25); assert.equal(e.historial.has(urls[0]), false); });
});

test.test('La limpieza recursiva reduce una cache antigua sobredimensionada sin borrar catalogos', function () {
  const e = cargar();
  for (let indice = 0; indice < 40; indice++) e.historial.set(consulta(indice).url, respuesta(indice));
  e.respuestas.set(BASE_API + '/clientes', respuesta('clientes'));
  return e.contexto.limpiarFIFO('techfix-historial-v1', 25).then(function () {
    assert.equal(e.historial.size, 25);
    assert.equal(e.historial.has(consulta(14).url), false);
    assert.equal(e.historial.has(consulta(15).url), true);
    assert.equal(e.respuestas.size, 1);
  });
});

test.test('Los errores HTTP conservan su estado y no reemplazan una orden guardada', function () {
  return Promise.all([404, 422, 500].map(function (status) {
    const e = cargar({ responder: function () { return Promise.resolve(new Response('{}', { status })); } });
    const request = consulta(1);
    e.historial.set(request.url, respuesta('anterior'));
    return e.contexto.networkFirstFIFO(request).then(function (red) {
      assert.equal(red.status, status);
      return e.historial.get(request.url).clone().json();
    }).then(function (cuerpo) { assert.equal(cuerpo.data, 'anterior'); });
  }));
});

test.test('Un fallo de cuota no pierde la respuesta de red ni bloquea las siguientes escrituras', function () {
  const opciones = { sinCuota: true };
  const e = cargar(opciones);
  return e.contexto.networkFirstFIFO(consulta(1)).then(function (red) {
    assert.equal(red.status, 200);
    assert.equal(e.historial.size, 0);
    opciones.sinCuota = false;
    return e.contexto.networkFirstFIFO(consulta(2));
  }).then(function (red) { assert.equal(red.status, 200); assert.equal(e.historial.size, 1); });
});

test.test('Cache Storage inaccesible permite la respuesta de red y devuelve 503 si tampoco hay red', function () {
  const e = cargar({ sinCache: true });
  return e.contexto.networkFirstFIFO(consulta(1)).then(function (red) {
    assert.equal(red.status, 200);
    return cargar({ sinCache: true, sinRed: true }).contexto.networkFirstFIFO(consulta(2));
  }).then(function (red) { assert.equal(red.status, 503); });
});

test.test('El router intercepta solo GET de listas y detalles del origen y prefijo correctos', function () {
  const e = cargar();
  function interceptar(url, metodo) {
    let resultado;
    e.eventos.fetch({ request: new Request(url, { method: metodo || 'GET' }), respondWith: function (r) { resultado = r; } });
    return resultado;
  }
  assert.equal(interceptar(BASE_API + '/ordenes', 'POST'), undefined);
  assert.equal(interceptar(BASE_API + '/ordenes/A/movimientos'), undefined);
  assert.equal(interceptar(BASE_API + '/ordenes-falsas'), undefined);
  assert.equal(interceptar('https://otro.example/api/v1/ordenes'), undefined);
  return Promise.all([interceptar(BASE_API + '/ordenes?estatus=entregado'), interceptar(BASE_API + '/ordenes/A%2FB')])
    .then(function () {
      assert.equal(e.historial.size, 2);
      assert.equal(e.respuestas.size, 0);
    });
});
