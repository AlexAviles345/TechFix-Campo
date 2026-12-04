'use strict';

const assert = require('node:assert/strict');
const nodeTest = require('node:test');
const crearApp = require('../src/app');
const ordenesRepository = require('../src/modules/ordenes/ordenes.repository');
const clientesRepository = require('../src/modules/clientes/clientes.repository');
const repositoriosMemoria = require('./support/repositorios-memoria');

let servidor;
let baseUrl;

function crearOrdenValida(folio) {
  return {
    folioOrden: folio,
    idCliente: 'CLI-TEST-01',
    cliente: {
      idCliente: 'CLI-TEST-01',
      nombreCompleto: 'Cliente de Prueba',
      telefono: '7770000000',
      direccion: 'Calle Pruebas 10, Col. Centro',
      latitudDomicilio: null,
      longitudDomicilio: null,
      clienteFrecuente: false
    },
    idTecnicoAsignado: 'TEC-02',
    tipoRecepcion: 'domicilio',
    equipo: {
      numeroSerie: 'SERIE-' + folio,
      tipoEquipo: 'telefonia',
      marca: 'Marca prueba',
      modelo: 'Modelo prueba',
      fallaReportada: 'Pantalla dañada',
      accesoriosRecibidos: ['funda'],
      condicionEstetica: 'Golpe en la esquina',
      fotosEvidenciaBase64: ['data:image/jpeg;base64,/9j/2Q==']
    },
    esGarantia: false,
    folioGarantiaOrigen: null,
    serviciosCotizados: [
      {
        codigoServicio: 'SRV-TEL-PANT',
        descripcion: 'Cambio de pantalla de smartphone',
        costoManoObra: 450,
        costoRefaccion: 1200,
        tiempoEstimadoHoras: 2,
        aplicaGarantia: true
      }
    ],
    costoTotal: 1650,
    anticipoPagado: 495,
    saldoPendiente: 1155,
    estatusReparacion: 'recibido',
    geolocalizacionRecepcion: {
      metodo: 'manual',
      latitud: null,
      longitud: null,
      precisionMetros: null,
      timestamp: Date.now(),
      distanciaDomicilioMetros: null,
      alerta: null,
      notaAclaratoria: '',
      referenciaManual: {
        calle: 'Calle Pruebas',
        colonia: 'Centro',
        referencia: 'Portón azul'
      }
    },
    pruebaFuncional: null,
    fechaRecepcion: Date.now(),
    fechaEntrega: null,
    estatusSync: 'pendiente',
    motivoRechazo: null,
    fechaSincronizacion: null
  };
}

function publicarOrden(orden) {
  return fetch(baseUrl + '/api/v1/ordenes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(orden)
  });
}

nodeTest.before(function () {
  process.env.CORS_ORIGINS = 'http://localhost:8080';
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

nodeTest.test('POST /ordenes crea una recepción, limpia campos locales y registra al cliente', function () {
  const orden = crearOrdenValida('TFC-TEST-A2-0001');
  return publicarOrden(orden)
    .then(function (respuesta) {
      assert.equal(respuesta.status, 201);
      return respuesta.json();
    })
    .then(function (cuerpo) {
      assert.equal(cuerpo.data.folioOrden, orden.folioOrden);
      return Promise.all([ordenesRepository.obtenerTodos(), clientesRepository.obtenerTodos()]);
    })
    .then(function (resultados) {
      const guardada = resultados[0].find(function (item) { return item.folioOrden === orden.folioOrden; });
      assert.ok(guardada);
      assert.equal(guardada.estatusSync, undefined);
      assert.deepEqual(guardada.movimientos, []);
      assert.ok(resultados[1].find(function (cliente) { return cliente.idCliente === orden.idCliente; }));
    });
});

nodeTest.test('POST /ordenes es idempotente y detecta folios reutilizados', function () {
  const orden = crearOrdenValida('TFC-TEST-A2-0002');
  return publicarOrden(orden)
    .then(function (respuesta) { assert.equal(respuesta.status, 201); return publicarOrden(orden); })
    .then(function (respuesta) { assert.equal(respuesta.status, 200); return ordenesRepository.obtenerTodos(); })
    .then(function (ordenes) {
      assert.equal(ordenes.filter(function (item) { return item.folioOrden === orden.folioOrden; }).length, 1);
      const conflicto = crearOrdenValida(orden.folioOrden);
      conflicto.fechaRecepcion = orden.fechaRecepcion;
      conflicto.equipo.numeroSerie = 'OTRA-SERIE';
      return publicarOrden(conflicto);
    })
    .then(function (respuesta) {
      assert.equal(respuesta.status, 409);
      return respuesta.json();
    })
    .then(function (cuerpo) { assert.equal(cuerpo.errorCode, 'FOLIO_CONFLICTO'); });
});

nodeTest.test('RN-01 rechaza órdenes sin evidencia fotográfica', function () {
  const orden = crearOrdenValida('TFC-TEST-A2-RN01');
  orden.equipo.fotosEvidenciaBase64 = [];
  return publicarOrden(orden)
    .then(function (respuesta) { assert.equal(respuesta.status, 422); return respuesta.json(); })
    .then(function (cuerpo) { assert.equal(cuerpo.errorCode, 'RN-01'); });
});

nodeTest.test('VALIDACION agrupa los detalles por campo sin exponer trazas', function () {
  return publicarOrden({})
    .then(function (respuesta) {
      assert.equal(respuesta.status, 400);
      return respuesta.json();
    })
    .then(function (cuerpo) {
      assert.equal(cuerpo.error, true);
      assert.equal(cuerpo.errorCode, 'VALIDACION');
      assert.ok(Array.isArray(cuerpo.errors.folioOrden));
      assert.equal(cuerpo.errors.folioOrden[0], 'folioOrden es obligatorio.');
      assert.equal(Object.prototype.hasOwnProperty.call(cuerpo, 'stack'), false);
    });
});

nodeTest.test('RN-03 exige calle y colonia en el Plan B manual', function () {
  const orden = crearOrdenValida('TFC-TEST-A2-RN03');
  orden.geolocalizacionRecepcion.referenciaManual.calle = '';
  return publicarOrden(orden)
    .then(function (respuesta) { assert.equal(respuesta.status, 422); return respuesta.json(); })
    .then(function (cuerpo) { assert.equal(cuerpo.errorCode, 'RN-03'); });
});

nodeTest.test('RN-05 exige anticipo de 30 por ciento cuando el total supera 1500', function () {
  const orden = crearOrdenValida('TFC-TEST-A2-RN05');
  orden.anticipoPagado = 400;
  orden.saldoPendiente = 1250;
  return publicarOrden(orden)
    .then(function (respuesta) { assert.equal(respuesta.status, 422); return respuesta.json(); })
    .then(function (cuerpo) { assert.equal(cuerpo.errorCode, 'RN-05'); });
});

nodeTest.test('la API rechaza una orden nueva que no inicia en recibido', function () {
  const orden = crearOrdenValida('TFC-TEST-A2-ESTATUS');
  orden.estatusReparacion = 'diagnostico';
  return publicarOrden(orden)
    .then(function (respuesta) { assert.equal(respuesta.status, 422); return respuesta.json(); })
    .then(function (cuerpo) { assert.equal(cuerpo.errorCode, 'VALIDACION'); });
});
