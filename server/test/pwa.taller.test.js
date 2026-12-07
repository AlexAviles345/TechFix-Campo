'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { Nodo, vaciar, pendiente } = require('./support/contexto-recepcion');

function crear() {
  const raiz = new Nodo('main'), window = new EventTarget();
  window.matchMedia = () => ({ matches: false });
  const db = { obtenerTodos: () => Promise.resolve([]) };
  const api = { obtenerHistorialOrdenes: () => Promise.resolve([]), hidratarCatalogosLocales: () => Promise.resolve() };
  let alSincronizar;
  const contexto = { console, Promise, window, self: { location: { hostname: 'localhost' } },
    navigator: { onLine: true, userAgent: 'Chromium' },
    document: { readyState: 'complete', getElementById: () => null,
      createElement: tipo => new Nodo(tipo), createTextNode: texto => new Nodo('#text', texto) },
    DBHelper: db, ApiClient: api, Router: { registrar() {}, iniciar() {} },
    SyncCliente: { iniciar: opciones => { alSincronizar = opciones.alSincronizar; } },
    UI: { moneda: numero => '$' + Number(numero).toFixed(2), fecha: ms => String(ms), toast() {} } };
  vm.createContext(contexto);
  function cargar(archivo) { vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../../client', archivo), 'utf8'), contexto); }
  ['js/config.js', 'js/domain/estatus.js', 'js/domain/metricas.js', 'js/ui/vista-taller.js'].forEach(cargar);
  const { Metricas, VistaTaller } = vm.runInContext('({ Metricas, VistaTaller })', contexto);
  return { raiz, db, api, contexto, window, metricas: Metricas, vista: VistaTaller,
    montar: () => VistaTaller.montar(raiz), cargarApp: () => cargar('js/app.js'),
    sincronizar: () => alSincronizar(),
    nodos: function recorrer(nodo = raiz) { return [nodo, ...nodo.children.flatMap(hijo => recorrer(hijo))]; } };
}

const orden = (cambios = {}) => Object.assign({ folioOrden: 'TFC-A', estatusReparacion: 'recibido',
  fechaRecepcion: 3600000, equipo: { tipoEquipo: 'computo' }, serviciosCotizados: [] }, cambios);
const json = valor => JSON.parse(JSON.stringify(valor));

test('Métricas: fechas nulas, vacías o ajenas al contrato no inventan tiempos desde 1970', () => {
  const h = crear();
  const invalidas = [null, '', false, undefined, -1, '3600000'].map(fecha => orden({ estatusReparacion: 'entregado', fechaRecepcion: fecha, fechaEntrega: 7200000 }));
  invalidas.push(orden({ estatusReparacion: 'entregado', fechaRecepcion: 7200000, fechaEntrega: 3600000 }));
  const resultado = h.metricas.tiempoPromedioAtencionHoras(invalidas.concat(orden({ estatusReparacion: 'entregado', fechaEntrega: 10800000 })));
  assert.equal(resultado.entregadas, 1); assert.equal(resultado.global, 2); assert.equal(resultado.porTipoEquipo.computo, 2);
});

test('Métricas: refacciones por código suman centavos y excluyen entregadas/rechazadas', () => {
  const h = crear(), conCosto = costo => orden({ serviciosCotizados: [{ codigoServicio: 'A', descripcion: 'Pieza', costoRefaccion: costo }] });
  const datos = [conCosto(0.1), conCosto(0.2), Object.assign(conCosto(10), { estatusSync: 'rechazado' }),
    Object.assign(conCosto(10), { estatusReparacion: 'entregado' })];
  const original = JSON.stringify(datos);
  assert.deepEqual(json(h.metricas.refaccionesRequeridas(datos)), [{ codigoServicio: 'A', descripcion: 'Pieza', cantidad: 2, costoRefaccionTotal: 0.3 }]);
  assert.equal(JSON.stringify(datos), original);
});

test('Métricas: los grupos aceptan códigos que coinciden con propiedades de Object', () => {
  const h = crear(), datos = [orden({ serviciosCotizados: [{ codigoServicio: 'constructor', descripcion: 'Servicio', costoRefaccion: 5 }] })];
  assert.equal(h.metricas.refaccionesRequeridas(datos)[0].cantidad, 1);
  assert.equal(h.metricas.fallasRecurrentes(datos).servicios[0].cantidad, 1);
});

test('Métricas: conteos, top estable, entradas vacías y no mutación', () => {
  const h = crear(), datos = [orden({ serviciosCotizados: [{ codigoServicio: 'B', descripcion: 'Beta' }] }),
    orden({ folioOrden: 'TFC-B', serviciosCotizados: [{ codigoServicio: 'A', descripcion: 'Alfa' }] }), orden({ estatusSync: 'rechazado' })];
  const antes = JSON.stringify(datos);
  assert.equal(h.metricas.cargaPorEstatus(datos).total, 2);
  assert.equal(h.metricas.fallasRecurrentes(datos, 1).servicios[0].codigoServicio, 'A');
  assert.equal(h.metricas.tiempoPromedioAtencionHoras([]).global, null);
  assert.equal(h.metricas.cargaPorEstatus(null).total, 0);
  assert.equal(JSON.stringify(datos), antes);
});

test('Panel: combina por folio y conserva el estatus más avanzado sin duplicar', () => {
  const h = crear();
  h.api.obtenerHistorialOrdenes = () => Promise.resolve([orden()]);
  h.db.obtenerTodos = () => Promise.resolve([orden({ estatusReparacion: 'reparado' })]);
  return h.montar().then(() => {
    const enlaces = h.nodos().filter(n => n.tagName === 'a');
    assert.equal(enlaces.length, 1); assert.equal(enlaces[0].href, '#/orden/TFC-A');
    assert.match(h.raiz.textContent, /Reparado/);
    h.db.obtenerTodos = () => Promise.resolve([orden({ estatusReparacion: 'entregado', estatusSync: 'rechazado' })]);
    return h.vista.refrescar();
  }).then(() => {
    const tabla = h.nodos().find(n => n.className === 'taller__tabla');
    assert.match(tabla.textContent, /Recibido/);
    assert.doesNotMatch(tabla.textContent, /Rechazada/);
  });
});

test('Panel: avisa que faltan las órdenes locales si falla IndexedDB', () => {
  const h = crear(); h.api.obtenerHistorialOrdenes = () => Promise.resolve([orden()]);
  h.db.obtenerTodos = () => Promise.reject(new Error('IndexedDB inaccesible'));
  return h.montar().then(() => {
    assert.match(h.raiz.textContent, /No se pudieron leer las órdenes de este dispositivo/);
  });
});

test('Panel: si fallan las dos fuentes no presenta ceros como carga real', () => {
  const h = crear(); h.api.obtenerHistorialOrdenes = () => Promise.reject(new Error('Sin API'));
  h.db.obtenerTodos = () => Promise.reject(new Error('Sin IndexedDB'));
  return h.montar().then(() => {
    assert.match(h.raiz.textContent, /No hay fuentes de datos disponibles/);
    assert.doesNotMatch(h.raiz.textContent, /Carga de trabajo/);
  });
});

test('Panel: conserva locales sin API y la sincronización actualiza sus insignias', () => {
  const h = crear(); let estado = 'pendiente';
  h.api.obtenerHistorialOrdenes = () => Promise.reject(new Error('Sin API'));
  h.db.obtenerTodos = () => Promise.resolve([orden({ estatusSync: estado })]);
  return h.montar().then(() => {
    assert.match(h.raiz.textContent, /Datos sin conexión/); assert.match(h.raiz.textContent, /Pendiente/);
    h.cargarApp(); estado = 'sincronizado'; h.sincronizar();
    return vaciar();
  }).then(() => {
    assert.match(h.raiz.textContent, /Sincronizada/);
    assert.doesNotMatch(h.raiz.textContent, /Pendiente/);
  });
});

test('Panel: una respuesta tardía no sustituye una consulta más reciente', () => {
  const h = crear(), vieja = pendiente();
  h.api.obtenerHistorialOrdenes = () => vieja.promesa; const carga = h.montar();
  h.api.obtenerHistorialOrdenes = () => Promise.resolve([orden({ folioOrden: 'TFC-NUEVA' })]);
  return h.vista.refrescar().then(() => {
    vieja.resolver([orden({ folioOrden: 'TFC-VIEJA' })]);
    return carga;
  }).then(() => {
    assert.match(h.raiz.textContent, /TFC-NUEVA/); assert.doesNotMatch(h.raiz.textContent, /TFC-VIEJA/);
  });
});

test('Panel: desmontar elimina el listener de online', () => {
  const h = crear(); let llamadas = 0;
  h.api.obtenerHistorialOrdenes = () => { llamadas++; return Promise.resolve([]); };
  return h.montar().then(() => {
    h.window.dispatchEvent(new Event('online'));
    return vaciar();
  }).then(() => {
    assert.equal(llamadas, 2);
    h.vista.desmontar(); h.window.dispatchEvent(new Event('online'));
    return vaciar();
  }).then(() => assert.equal(llamadas, 2));
});
