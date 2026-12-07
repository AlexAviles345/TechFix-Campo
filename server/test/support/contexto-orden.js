'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const { Nodo, vaciar, pendiente } = require('./contexto-recepcion');

function cargar(opciones = {}) {
  const raiz = new Nodo('main'), avisos = [], envios = [], guardadas = new Map();
  const copia = valor => JSON.parse(JSON.stringify(valor));
  const db = {
    obtener: (store, folio) => Promise.resolve(guardadas.has(folio) ? copia(guardadas.get(folio)) : undefined),
    obtenerPorIndice: () => Promise.resolve([]),
    guardar: (store, orden) => { guardadas.set(orden.folioOrden, copia(orden)); return Promise.resolve(); },
    incorporarOrdenServidor: orden => {
      if (!guardadas.has(orden.folioOrden)) guardadas.set(orden.folioOrden, copia(orden));
      return Promise.resolve(copia(guardadas.get(orden.folioOrden)));
    }
  };
  const api = {
    obtenerOrden: folio => Promise.resolve(Object.assign({}, copia(ordenBase()), { folioOrden: folio })),
    obtenerTecnicos: () => Promise.resolve([])
  };
  const outbox = {
    registrarCambioEstatus: movimiento => {
      envios.push(copia(movimiento));
      const orden = guardadas.get(movimiento.folioOrden);
      orden.estatusReparacion = movimiento.estatusNuevo;
      return Promise.resolve({ idMovimiento: movimiento.idMovimiento, estatusSync: 'pendiente' });
    }
  };
  const contexto = {
    console, crypto: webcrypto, Promise, navigator: { onLine: true },
    self: { location: { hostname: 'localhost' } },
    document: { createElement: etiqueta => new Nodo(etiqueta), createTextNode: texto => new Nodo('#text', texto) },
    DBHelper: db, ApiClient: api, OutboxService: outbox,
    UI: { moneda: numero => '$' + Number(numero).toFixed(2), fecha: ms => new Date(ms).toISOString(),
      toast: texto => avisos.push(texto), cargando() {}, listo() {} }
  };
  vm.createContext(contexto);
  ['js/config.js', 'js/domain/cotizador.js', 'js/domain/reglas-negocio.js', 'js/domain/estatus.js', 'js/ui/vista-orden.js']
    .forEach(archivo => vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../../../client', archivo), 'utf8'), contexto));
  const vista = vm.runInContext('VistaOrden', contexto);
  function nodos(nodo = raiz) { return [nodo, ...nodo.children.flatMap(hijo => nodos(hijo))]; }
  function buscar(predicado) {
    const nodo = nodos().find(predicado);
    if (!nodo) throw new Error('Control ausente');
    return nodo;
  }
  if (opciones.orden) guardadas.set(opciones.orden.folioOrden, copia(opciones.orden));
  return { vista, raiz, db, api, outbox, guardadas, avisos, envios,
    montar: (folio = 'TFC-A') => vista.montar(raiz, { folio }),
    campo: id => buscar(n => n.id === id),
    boton: texto => buscar(n => n.tagName === 'button' && n.textContent === texto),
    botones: () => nodos().filter(n => n.tagName === 'button') };
}

function ordenBase(cambios = {}) {
  return Object.assign({ folioOrden: 'TFC-A', equipo: { numeroSerie: 'SERIE-A', fotosEvidenciaBase64: [], accesoriosRecibidos: [] },
    cliente: { nombreCompleto: 'Cliente' }, idTecnicoAsignado: 'TEC-01', tipoRecepcion: 'taller',
    fechaRecepcion: Date.now(), costoTotal: 100, anticipoPagado: 0, saldoPendiente: 100,
    estatusReparacion: 'recibido', estatusSync: 'sincronizado', serviciosCotizados: [] }, cambios);
}

module.exports = { cargar, ordenBase, vaciar, pendiente };
