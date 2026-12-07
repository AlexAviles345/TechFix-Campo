'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto').webcrypto;

const raiz = path.resolve(__dirname, '../..');
const contexto = { self: { location: { hostname: 'localhost' } }, crypto };
vm.createContext(contexto);
['config', 'domain/cotizador', 'domain/orden', 'domain/reglas-negocio', 'domain/estatus'].forEach(function (nombre) {
  vm.runInContext(fs.readFileSync(path.join(raiz, 'client/js', nombre + '.js'), 'utf8'), contexto);
});
const modulos = vm.runInContext('({ ReglasNegocio, Estatus, Orden, Cotizador })', contexto);
const R = modulos.ReglasNegocio;
const E = modulos.Estatus;
const AHORA = Date.UTC(2026, 11, 6);
const DIA = 86400000;
const FOTO = 'data:image/jpeg;base64,/9j/2Q==';

function ordenValida() {
  const orden = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/seed/ordenes.json'), 'utf8'))[0];
  Object.assign(orden, { estatusReparacion: 'recibido', saldoPendiente: 1155,
    pruebaFuncional: null, fechaEntrega: null, fechaRecepcion: AHORA });
  return orden;
}

test.test('RN-01 exige de una a tres fotografias JPEG', function () {
  [1, 2, 3].forEach(function (cantidad) { assert.equal(R.validarEvidencia(Array(cantidad).fill(FOTO)).valida, true); });
  [null, [], Array(4).fill(FOTO), ['data:image/png;base64,AA'], [null]].forEach(function (fotos) {
    assert.equal(R.validarEvidencia(fotos).valida, false);
  });
  // P-01: el motivo sin fotos es el de la matriz de pruebas.
  assert.match(R.validarEvidencia([]).mensaje, /^Se requiere al menos 1 fotografía/);
  assert.match(R.validarEvidencia(Array(4).fill(FOTO)).mensaje, /como máximo 3 fotografías/);
});

test.test('RN-03: precision de 50 m valida; 80 m, negativos y coordenadas imposibles invalidos', function () {
  const gps = { metodo: 'gps', latitud: 18.92, longitud: -99.23, precisionMetros: 50 };
  assert.equal(R.validarUbicacion('domicilio', gps).valida, true);
  [{ precisionMetros: 80 }, { precisionMetros: -1 }, { precisionMetros: NaN },
    { latitud: 91 }, { latitud: -91 }, { longitud: 181 }, { longitud: -181 }].forEach(function (cambio) {
    assert.equal(R.validarUbicacion('domicilio', Object.assign({}, gps, cambio)).valida, false);
  });
  assert.equal(R.validarUbicacion('domicilio', { metodo: 'gps', latitud: 90, longitud: -180, precisionMetros: 0 }).valida, true);
});

test.test('RN-03: nota obligatoria en discrepancia, Plan B con calle y colonia, taller sin GPS', function () {
  const geo = { metodo: 'gps', latitud: 18, longitud: -99, precisionMetros: 10, alerta: 'ubicacion_discrepante' };
  assert.equal(R.validarUbicacion('domicilio', geo).valida, false);
  geo.notaAclaratoria = 'Acceso por otra calle';
  assert.equal(R.validarUbicacion('domicilio', geo).valida, true);
  assert.equal(R.validarUbicacion('domicilio', null).valida, false);
  assert.equal(R.validarUbicacion('taller', null).valida, true);
  assert.equal(R.validarUbicacion('domicilio', { metodo: 'manual', referenciaManual: { calle: 'A', colonia: ' ' } }).valida, false);
  assert.equal(R.validarUbicacion('domicilio', { metodo: 'manual', referenciaManual: { calle: 'A', colonia: 'B' } }).valida, true);
});

test.test('RN-04: 29 dias con garantia; 30 y 31 sin garantia; entrega futura ignorada', function () {
  [29, 30, 31].forEach(function (dias) {
    assert.equal(R.determinarGarantia([{ fecha: AHORA - dias * DIA, folioOrden: 'A' }], AHORA).esGarantia, dias < 30);
  });
  assert.equal(R.determinarGarantia([{ fecha: AHORA + DIA, folioOrden: 'FUTURA' }], AHORA).esGarantia, false);
  assert.equal(R.determinarGarantia([], AHORA).esGarantia, false);
  assert.equal(R.determinarGarantia([{ fecha: AHORA }], NaN).esGarantia, false);
});

test.test('RN-04 selecciona la entrega pasada mas reciente sin mutar los datos', function () {
  const entregas = [{ fecha: AHORA + DIA, folioOrden: 'FUTURA' },
    { fecha: AHORA - 20 * DIA, folioOrden: 'ANTERIOR' },
    { fecha: AHORA - DIA, folioOrden: 'RECIENTE' }];
  const original = JSON.stringify(entregas);
  assert.equal(R.determinarGarantia(entregas, AHORA).folioOrigen, 'RECIENTE');
  assert.equal(JSON.stringify(entregas), original);
});

test.test('Validacion integral acepta la orden valida y acumula errores de captura', function () {
  const orden = ordenValida();
  const original = JSON.stringify(orden);
  assert.equal(R.validarOrdenCompleta(orden).valida, true);
  assert.equal(JSON.stringify(orden), original);
  assert.ok(R.validarBorrador(modulos.Orden.preparar({})).errores.length > 3);
  orden.serviciosCotizados = [null];
  orden.cliente.telefono = '';
  const resultado = R.validarOrdenCompleta(orden);
  assert.equal(resultado.valida, false);
  assert.ok(resultado.errores.some(function (error) { return error.includes('servicio'); }));
  assert.ok(resultado.errores.some(function (error) { return error.includes('teléfono'); }));
});

test.test('Orden: valida antes de generar folio y conserva el borrador sin identidad', function () {
  const base = ordenValida();
  const datos = { cliente: base.cliente, idTecnicoAsignado: base.idTecnicoAsignado,
    tipoRecepcion: base.tipoRecepcion, equipo: base.equipo, garantia: { esGarantia: false },
    geolocalizacionRecepcion: base.geolocalizacionRecepcion, anticipoPagado: base.anticipoPagado, ahoraMs: AHORA,
    servicios: base.serviciosCotizados.map(function (s) {
      return Object.assign({}, s, { costoRefaccionBase: s.costoRefaccion });
    }) };
  const nativo = contexto.crypto;
  let folios = 0;
  contexto.crypto = { randomUUID: function () { folios++; return nativo.randomUUID(); } };
  try {
    const borrador = modulos.Orden.preparar(datos);
    assert.equal(borrador.folioOrden, null);
    assert.equal(R.validarBorrador(borrador).valida, true);
    assert.equal(R.validarOrdenCompleta(borrador).valida, false);
    assert.equal(folios, 0);
    [function (d) { d.equipo.fotosEvidenciaBase64 = []; },
      function (d) { d.equipo.numeroSerie = ''; },
      function (d) { d.anticipoPagado = 0; },
      function (d) { d.tipoRecepcion = 'domicilio'; d.geolocalizacionRecepcion = null; }]
      .forEach(function (invalidar) {
        const invalido = JSON.parse(JSON.stringify(datos)); invalidar(invalido);
        assert.throws(function () { modulos.Orden.crear(invalido); }, function (error) {
          return error.codigo === 'RECEPCION_INVALIDA' && error.errores.length > 0;
        });
        assert.equal(folios, 0);
      });
    const orden = modulos.Orden.crear(datos);
    assert.equal(R.validarOrdenCompleta(orden).valida, true);
    assert.equal(folios, 1);
    assert.equal(borrador.folioOrden, null);
  } finally {
    contexto.crypto = nativo;
  }
});

test.test('Validacion integral rechaza estructuras que la API rechazaria', function () {
  const cambios = [
    function (o) { delete o.cliente.clienteFrecuente; },
    function (o) { o.equipo.accesoriosRecibidos = null; },
    function (o) { o.serviciosCotizados = [null]; },
    function (o) { o.serviciosCotizados[0].costoManoObra = -50; o.serviciosCotizados[0].costoRefaccion = 1700; },
    function (o) { o.costoTotal = NaN; },
    function (o) { o.anticipoPagado = -1; },
    function (o) { o.saldoPendiente = '1155'; },
    function (o) { o.esGarantia = 'false'; },
    function (o) { o.folioOrden = ''; },
    function (o) { o.fechaRecepcion = 'ayer'; }
  ];
  cambios.forEach(function (cambiar) {
    const orden = ordenValida(); cambiar(orden);
    assert.equal(R.validarOrdenCompleta(orden).valida, false);
  });
});

test.test('RN-05 rechaza totales, saldos y anticipos incoherentes y mano de obra en garantia', function () {
  [['costoTotal', 1], ['saldoPendiente', 0], ['anticipoPagado', 400]].forEach(function (dato) {
    const orden = ordenValida(); orden[dato[0]] = dato[1];
    assert.equal(R.validarOrdenCompleta(orden).valida, false);
  });
  const orden = ordenValida(); orden.esGarantia = true;
  assert.equal(R.validarOrdenCompleta(orden).valida, false);
  orden.serviciosCotizados[0].costoManoObra = 0;
  orden.costoTotal = 1200; orden.anticipoPagado = 0; orden.saldoPendiente = 1200;
  assert.equal(R.validarOrdenCompleta(orden).valida, true);
});

test.test('D-05 solo permite avanzar al siguiente estatus y conserva el estado de la orden', function () {
  const lista = ['recibido', 'diagnostico', 'reparado', 'entregado'];
  assert.equal(Object.isFrozen(E.LISTA), true);
  lista.forEach(function (actual, i) {
    lista.forEach(function (nuevo, j) {
      const orden = { estatusReparacion: actual, saldoPendiente: 0 };
      assert.equal(E.validarTransicion(orden, nuevo, { pruebaFuncional: { confirmada: true } }).valida, j === i + 1);
      assert.equal(orden.estatusReparacion, actual);
    });
  });
  assert.equal(E.siguiente('entregado'), null);
  assert.equal(E.siguiente('desconocido'), null);
});

test.test('RN-06 exige liquidacion exacta y prueba funcional y rechaza sobrepago', function () {
  const orden = { estatusReparacion: 'reparado', saldoPendiente: 1155 };
  assert.equal(E.validarTransicion(orden, 'entregado', {}).valida, false);
  assert.equal(E.validarTransicion(orden, 'entregado', { pagoRecibido: 1155 }).valida, false);
  [1154.99, 1155.01, -1, NaN].forEach(function (pago) {
    assert.equal(E.validarTransicion(orden, 'entregado', { pagoRecibido: pago, pruebaFuncional: { confirmada: true } }).valida, false);
  });
  assert.equal(E.validarTransicion(orden, 'entregado', { pagoRecibido: 1155, pruebaFuncional: { confirmada: true } }).valida, true);
  assert.equal(E.validarTransicion({ estatusReparacion: 'reparado', saldoPendiente: 0.3 }, 'entregado',
    { pagoRecibido: 0.3, pruebaFuncional: { confirmada: true } }).valida, true);
});

test.test('RN-07 no permite editar la recepcion sincronizada', function () {
  assert.equal(R.esRecepcionEditable({ estatusSync: 'sincronizado' }), false);
  assert.equal(R.esRecepcionEditable({ estatusSync: 'pendiente' }), true);
  assert.equal(R.esRecepcionEditable({ estatusSync: 'rechazado' }), true);
  assert.equal(R.esRecepcionEditable(null), false);
});
