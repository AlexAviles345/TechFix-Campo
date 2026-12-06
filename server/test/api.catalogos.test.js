'use strict';

const assert = require('node:assert/strict');
const nodeTest = require('node:test');
const crearApp = require('../src/app');
const repositoriosMemoria = require('./support/repositorios-memoria');

let servidor;
let baseUrl;

nodeTest.before(function () {
  process.env.CORS_ORIGINS = 'http://localhost:8080,https://AlexAviles345.github.io';
  return repositoriosMemoria.inicializar()
    .then(function () {
      return new Promise(function (resolve) {
        servidor = crearApp().listen(0, '127.0.0.1', function () {
          baseUrl = 'http://127.0.0.1:' + servidor.address().port;
          resolve();
        });
      });
    });
});

nodeTest.after(function () {
  return new Promise(function (resolve, reject) {
    servidor.close(function (error) {
      if (error) reject(error);
      else resolve();
    });
  });
});

nodeTest.test('GET /salud informa que el servicio está disponible', function () {
  return fetch(baseUrl + '/api/v1/salud')
    .then(function (respuesta) {
      assert.equal(respuesta.status, 200);
      return respuesta.json();
    })
    .then(function (cuerpo) {
      assert.equal(cuerpo.error, false);
      assert.equal(cuerpo.statusCode, 200);
      assert.equal(cuerpo.message, 'API disponible.');
      assert.equal(cuerpo.data.estado, 'ok');
      assert.equal(typeof cuerpo.data.hora, 'number');
    });
});

nodeTest.test('GET /catalogo-servicios entrega los ocho servicios semilla', function () {
  return fetch(baseUrl + '/api/v1/catalogo-servicios')
    .then(function (respuesta) { return respuesta.json(); })
    .then(function (cuerpo) {
      assert.equal(cuerpo.error, false);
      assert.equal(cuerpo.statusCode, 200);
      assert.equal(cuerpo.data.length, 8);
      assert.equal(cuerpo.data.some(function (servicio) { return servicio.costoManoObra + servicio.costoRefaccionBase > 1500; }), true);
    });
});

nodeTest.test('GET /tecnicos?activo=true excluye al técnico inactivo', function () {
  return fetch(baseUrl + '/api/v1/tecnicos?activo=true')
    .then(function (respuesta) { return respuesta.json(); })
    .then(function (cuerpo) {
      assert.equal(cuerpo.data.length, 3);
      assert.equal(cuerpo.data.every(function (tecnico) { return tecnico.activo; }), true);
    });
});

nodeTest.test('GET /clientes?frecuente=true filtra clientes frecuentes', function () {
  return fetch(baseUrl + '/api/v1/clientes?frecuente=true')
    .then(function (respuesta) { return respuesta.json(); })
    .then(function (cuerpo) {
      assert.equal(cuerpo.data.length, 2);
      assert.equal(cuerpo.data.every(function (cliente) { return cliente.clienteFrecuente; }), true);
    });
});

nodeTest.test('los filtros booleanos inválidos regresan VALIDACION', function () {
  return fetch(baseUrl + '/api/v1/tecnicos?activo=si')
    .then(function (respuesta) {
      assert.equal(respuesta.status, 400);
      return respuesta.json();
    })
    .then(function (cuerpo) {
      assert.equal(cuerpo.error, true);
      assert.equal(cuerpo.statusCode, 400);
      assert.equal(cuerpo.errorCode, 'VALIDACION');
      assert.equal(cuerpo.path, '/api/v1/tecnicos');
      assert.equal(cuerpo.method, 'GET');
      assert.equal(typeof cuerpo.timestamp, 'number');
      assert.equal(cuerpo.errors.general[0], 'El filtro activo debe ser true o false.');
      assert.equal(Object.prototype.hasOwnProperty.call(cuerpo, 'stack'), false);
    });
});

nodeTest.test('Swagger publica la interfaz y el contrato OpenAPI', function () {
  return Promise.all([
    fetch(baseUrl + '/api-docs/').then(function (respuesta) {
      assert.equal(respuesta.status, 200);
      return respuesta.text();
    }),
    fetch(baseUrl + '/api-docs.json').then(function (respuesta) { return respuesta.json(); })
  ]).then(function (resultados) {
    assert.match(resultados[0], /TechFix Campo API/);
    assert.equal(resultados[1].openapi, '3.0.3');
    assert.equal(resultados[1].info.version, '1.1.0');
    assert.ok(resultados[1].paths['/api/v1/ordenes']);
    assert.ok(resultados[1].components.schemas.RespuestaError.required.includes('errorCode'));
    assert.equal(resultados[1].components.schemas.RespuestaError.properties.stack, undefined);
  });
});

nodeTest.test('CORS acepta el origen local configurado', function () {
  return fetch(baseUrl + '/api/v1/salud', { headers: { Origin: 'http://localhost:8080' } })
    .then(function (respuesta) {
      assert.equal(respuesta.headers.get('access-control-allow-origin'), 'http://localhost:8080');
    });
});

nodeTest.test('CORS acepta Pages normalizado aunque la configuración tenga mayúsculas', function () {
  const origen = 'https://alexaviles345.github.io';
  return fetch(baseUrl + '/api/v1/catalogo-servicios', { headers: { Origin: origen } })
    .then(function (respuesta) {
      assert.equal(respuesta.status, 200);
      assert.equal(respuesta.headers.get('access-control-allow-origin'), origen);
      return fetch(baseUrl + '/api/v1/ordenes', {
        method: 'OPTIONS',
        headers: {
          Origin: origen,
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'content-type'
        }
      });
    })
    .then(function (respuesta) {
      assert.equal(respuesta.status, 204);
      assert.equal(respuesta.headers.get('access-control-allow-origin'), origen);
    });
});

nodeTest.test('CORS sigue rechazando otros hosts, esquemas y puertos', function () {
  return Promise.all([
    'https://otro.github.io',
    'http://alexaviles345.github.io',
    'https://alexaviles345.github.io:8443'
  ].map(function (origen) {
    return fetch(baseUrl + '/api/v1/salud', { headers: { Origin: origen } })
      .then(function (respuesta) {
        assert.equal(respuesta.status, 403);
        assert.equal(respuesta.headers.get('access-control-allow-origin'), null);
      });
  }));
});
