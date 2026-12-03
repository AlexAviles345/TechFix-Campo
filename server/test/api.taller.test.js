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

function peticionJson(ruta, metodo, cuerpo) {
  const opciones = { method: metodo, headers: { 'Content-Type': 'application/json' } };
  if (cuerpo !== undefined) opciones.body = JSON.stringify(cuerpo);
  return fetch(baseUrl + ruta, opciones);
}

function crearOrdenTaller(folio) {
  return {
    folioOrden: folio,
    idCliente: 'CLI-TALLER-01',
    cliente: {
      idCliente: 'CLI-TALLER-01',
      nombreCompleto: 'Cliente Taller',
      telefono: '7771111111',
      direccion: 'Calle Taller 20',
      latitudDomicilio: null,
      longitudDomicilio: null,
      clienteFrecuente: false
    },
    idTecnicoAsignado: 'TEC-01',
    tipoRecepcion: 'taller',
    equipo: {
      numeroSerie: 'SERIE-TALLER-01',
      tipoEquipo: 'computo',
      marca: 'Lenovo',
      modelo: 'ThinkPad',
      fallaReportada: 'No inicia el sistema',
      accesoriosRecibidos: ['cargador'],
      condicionEstetica: 'Desgaste normal',
      fotosEvidenciaBase64: ['data:image/jpeg;base64,/9j/2Q==']
    },
    esGarantia: false,
    folioGarantiaOrigen: null,
    serviciosCotizados: [
      {
        codigoServicio: 'SRV-COMP-DIAG',
        descripcion: 'Diagnóstico integral de equipo de cómputo',
        costoManoObra: 350,
        costoRefaccion: 0,
        tiempoEstimadoHoras: 2,
        aplicaGarantia: true
      }
    ],
    costoTotal: 350,
    anticipoPagado: 0,
    saldoPendiente: 350,
    estatusReparacion: 'recibido',
    geolocalizacionRecepcion: null,
    pruebaFuncional: null,
    fechaRecepcion: Date.now(),
    fechaEntrega: null
  };
}

function crearMovimiento(id, folio, anterior, nuevo, pago, prueba) {
  return {
    idMovimiento: id,
    folioOrden: folio,
    numeroSerie: 'SERIE-TALLER-01',
    estatusAnterior: anterior,
    estatusNuevo: nuevo,
    fecha: Date.now(),
    idTecnico: 'TEC-01',
    pagoRecibido: pago,
    pruebaFuncional: prueba || null,
    nota: '',
    origen: 'local',
    estatusSync: 'pendiente'
  };
}

nodeTest.before(function () {
  process.env.CORS_ORIGINS = 'http://localhost:8080';
  return fs.promises.mkdtemp(path.join(os.tmpdir(), 'techfix-api-taller-'))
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

nodeTest.test('GET /ordenes aplica filtros, límite y elimina las fotografías del listado', function () {
  return fetch(baseUrl + '/api/v1/ordenes?estatus=entregado&limite=1')
    .then(function (respuesta) { assert.equal(respuesta.status, 200); return respuesta.json(); })
    .then(function (cuerpo) {
      assert.equal(cuerpo.data.length, 1);
      assert.equal(cuerpo.data[0].estatusReparacion, 'entregado');
      assert.equal(cuerpo.data[0].equipo.fotosEvidenciaBase64, undefined);
      assert.equal(cuerpo.data[0].equipo.totalFotos, 1);
      assert.equal(cuerpo.data[0].movimientos, undefined);
    });
});

nodeTest.test('GET /ordenes rechaza límites mayores a 100', function () {
  return fetch(baseUrl + '/api/v1/ordenes?limite=101')
    .then(function (respuesta) { assert.equal(respuesta.status, 400); return respuesta.json(); })
    .then(function (cuerpo) { assert.equal(cuerpo.error.codigo, 'VALIDACION'); });
});

nodeTest.test('GET /ordenes/:folio entrega fotos y movimientos, y responde 404 si no existe', function () {
  return fetch(baseUrl + '/api/v1/ordenes/TFC-261120-1530-SEED')
    .then(function (respuesta) { assert.equal(respuesta.status, 200); return respuesta.json(); })
    .then(function (cuerpo) {
      assert.equal(cuerpo.data.equipo.fotosEvidenciaBase64.length, 1);
      assert.equal(cuerpo.data.movimientos.length, 3);
      return fetch(baseUrl + '/api/v1/ordenes/NO-EXISTE');
    })
    .then(function (respuesta) { assert.equal(respuesta.status, 404); return respuesta.json(); })
    .then(function (cuerpo) { assert.equal(cuerpo.error.codigo, 'NO_ENCONTRADO'); });
});

nodeTest.test('los movimientos son idempotentes, secuenciales y aplican RN-06', function () {
  const folio = 'TFC-TEST-A4-TALLER';
  const diagnostico = crearMovimiento('MOV-A4-01', folio, 'recibido', 'diagnostico', 0);
  const salto = crearMovimiento('MOV-A4-SALTO', folio, 'diagnostico', 'entregado', 350, { confirmada: true, fecha: Date.now(), observaciones: '' });
  const reparado = crearMovimiento('MOV-A4-02', folio, 'diagnostico', 'reparado', 0);
  const entregaConSaldo = crearMovimiento('MOV-A4-SALDO', folio, 'reparado', 'entregado', 349, { confirmada: true, fecha: Date.now(), observaciones: '' });
  const entregaSinPrueba = crearMovimiento('MOV-A4-PRUEBA', folio, 'reparado', 'entregado', 350, { confirmada: false, fecha: Date.now(), observaciones: '' });
  const entrega = crearMovimiento('MOV-A4-03', folio, 'reparado', 'entregado', 350, { confirmada: true, fecha: Date.now(), observaciones: 'Equipo funcional' });

  return peticionJson('/api/v1/ordenes', 'POST', crearOrdenTaller(folio))
    .then(function (respuesta) { assert.equal(respuesta.status, 201); return peticionJson('/api/v1/ordenes/' + folio + '/movimientos', 'POST', diagnostico); })
    .then(function (respuesta) { assert.equal(respuesta.status, 201); return peticionJson('/api/v1/ordenes/' + folio + '/movimientos', 'POST', diagnostico); })
    .then(function (respuesta) { assert.equal(respuesta.status, 200); return peticionJson('/api/v1/ordenes/' + folio + '/movimientos', 'POST', salto); })
    .then(function (respuesta) { assert.equal(respuesta.status, 409); return respuesta.json(); })
    .then(function (cuerpo) { assert.equal(cuerpo.error.codigo, 'TRANSICION_INVALIDA'); return peticionJson('/api/v1/ordenes/' + folio + '/movimientos', 'POST', reparado); })
    .then(function (respuesta) { assert.equal(respuesta.status, 201); return peticionJson('/api/v1/ordenes/' + folio + '/movimientos', 'POST', entregaConSaldo); })
    .then(function (respuesta) { assert.equal(respuesta.status, 422); return respuesta.json(); })
    .then(function (cuerpo) { assert.equal(cuerpo.error.codigo, 'RN-06'); return peticionJson('/api/v1/ordenes/' + folio + '/movimientos', 'POST', entregaSinPrueba); })
    .then(function (respuesta) { assert.equal(respuesta.status, 422); return respuesta.json(); })
    .then(function (cuerpo) { assert.equal(cuerpo.error.codigo, 'RN-06'); return peticionJson('/api/v1/ordenes/' + folio + '/movimientos', 'POST', entrega); })
    .then(function (respuesta) { assert.equal(respuesta.status, 201); return fetch(baseUrl + '/api/v1/ordenes/' + folio); })
    .then(function (respuesta) { return respuesta.json(); })
    .then(function (cuerpo) {
      assert.equal(cuerpo.data.estatusReparacion, 'entregado');
      assert.equal(cuerpo.data.saldoPendiente, 0);
      assert.equal(cuerpo.data.pruebaFuncional.confirmada, true);
      assert.equal(cuerpo.data.movimientos.length, 3);
    });
});

nodeTest.test('RN-07 bloquea edición y eliminación sin interceptar OPTIONS', function () {
  return peticionJson('/api/v1/ordenes/TFC-261120-1530-SEED', 'PATCH', { equipo: { numeroSerie: 'ALTERADA' } })
    .then(function (respuesta) {
      assert.equal(respuesta.status, 405);
      assert.equal(respuesta.headers.get('allow'), 'GET');
      return respuesta.json();
    })
    .then(function (cuerpo) {
      assert.equal(cuerpo.error.codigo, 'RN-07');
      return fetch(baseUrl + '/api/v1/ordenes', {
        method: 'OPTIONS',
        headers: {
          Origin: 'http://localhost:8080',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'content-type'
        }
      });
    })
    .then(function (respuesta) { assert.equal(respuesta.status, 204); });
});
