'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('node:assert/strict');
const nodeTest = require('node:test');
const crearApp = require('../src/app');
const jsonRepository = require('../src/repositories/json.repository');

let directorioTemporal;
let servidor;
let baseUrl;

nodeTest.before(function () {
  process.env.CORS_ORIGINS = 'http://localhost:8080';
  process.env.PUBLIC_API_URL = 'http://localhost:3000';

  return fs.promises.mkdtemp(path.join(os.tmpdir(), 'techfix-api-'))
    .then(function (directorio) {
      directorioTemporal = directorio;
      process.env.DATA_DIR = directorioTemporal;
      return jsonRepository.inicializarDatos();
    })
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
  }).then(function () {
    return fs.promises.rm(directorioTemporal, { recursive: true, force: true });
  });
});

nodeTest.test('GET /salud informa que el servicio está disponible', function () {
  return fetch(baseUrl + '/api/v1/salud')
    .then(function (respuesta) {
      assert.equal(respuesta.status, 200);
      return respuesta.json();
    })
    .then(function (cuerpo) {
      assert.equal(cuerpo.ok, true);
      assert.equal(cuerpo.data.estado, 'ok');
      assert.equal(typeof cuerpo.data.hora, 'number');
    });
});

nodeTest.test('GET /catalogo-servicios entrega los ocho servicios semilla', function () {
  return fetch(baseUrl + '/api/v1/catalogo-servicios')
    .then(function (respuesta) { return respuesta.json(); })
    .then(function (cuerpo) {
      assert.equal(cuerpo.ok, true);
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
    .then(function (cuerpo) { assert.equal(cuerpo.error.codigo, 'VALIDACION'); });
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
    assert.ok(resultados[1].paths['/api/v1/ordenes']);
  });
});

nodeTest.test('CORS acepta el origen local configurado', function () {
  return fetch(baseUrl + '/api/v1/salud', { headers: { Origin: 'http://localhost:8080' } })
    .then(function (respuesta) {
      assert.equal(respuesta.headers.get('access-control-allow-origin'), 'http://localhost:8080');
    });
});
