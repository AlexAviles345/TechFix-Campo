'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

// DOM mínimo para accionar los controles de la vista real sin dependencias.
// El navegador se comprueba aparte; aquí se ejercitan estados y promesas.
class Nodo {
  constructor(etiqueta, texto) {
    this.tagName = etiqueta;
    this.children = [];
    this.eventos = {};
    this.atributos = {};
    this.style = {};
    this.className = '';
    this.value = '';
    this._texto = texto || '';
    this.classList = { add: (clase) => { this.className += ' ' + clase; } };
  }
  append(...nodos) { this.children.push(...nodos); }
  replaceChildren(...nodos) { this.children = nodos; this._texto = ''; }
  setAttribute(nombre, valor) { this.atributos[nombre] = valor; }
  removeAttribute(nombre) { delete this.atributos[nombre]; }
  addEventListener(tipo, callback) { (this.eventos[tipo] ||= []).push(callback); }
  emitir(tipo) { return Promise.all((this.eventos[tipo] || []).map(fn => fn({ target: this }))); }
  focus() {}
  get textContent() { return this._texto + this.children.map(n => n.textContent).join(''); }
  set textContent(valor) { this._texto = String(valor); this.children = []; }
}

function cargar(opciones) {
  const ajustes = opciones || {};
  const raiz = new Nodo('main');
  const avisos = [];
  const envios = [];
  const rutas = [];
  const outbox = {
    registrarOrden: orden => {
      envios.push(JSON.parse(JSON.stringify(orden)));
      return Promise.resolve({ folio: orden.folioOrden, estatusSync: 'pendiente' });
    }
  };
  const componentes = { evidencia: null, ubicacion: null, camaraApagada: 0 };
  const db = {
    clientes: [],
    obtenerTodos: function () { return Promise.resolve(this.clientes); },
    buscarEntregasPorSerie: function () { return Promise.resolve([]); }
  };
  const api = {
    obtenerTecnicos: () => Promise.resolve([{ idTecnico: 'TEC-01', nombre: 'Técnico', activo: true },
      { idTecnico: 'TEC-04', nombre: 'Inactivo', activo: false }]),
    hidratarCatalogosLocales: () => Promise.resolve()
  };
  const contexto = {
    console, Promise, crypto: ajustes.crypto || webcrypto,
    self: { location: { hostname: 'localhost' } },
    document: {
      readyState: 'complete', createElement: etiqueta => new Nodo(etiqueta),
      createTextNode: texto => new Nodo('#text', texto),
      getElementById: () => null
    },
    window: { scrollTo() {}, confirm: () => true, addEventListener() {}, matchMedia: () => ({ matches: false }) },
    navigator: { onLine: true, userAgent: 'Chromium' },
    DBHelper: db, ApiClient: api, OutboxService: outbox,
    Router: { ir: ruta => rutas.push(ruta) },
    UI: { moneda: n => '$' + n.toFixed(2), toast: texto => avisos.push(texto), cargando() {}, listo() {} },
    PasoEvidencia: {
      montar: (nodo, config) => { componentes.evidencia = config; },
      desmontar: () => { componentes.camaraApagada++; }
    },
    PasoUbicacion: {
      montar: (nodo, config) => { componentes.ubicacion = config; config.alCambiar(null); },
      desmontar() {}
    }
  };
  vm.createContext(contexto);
  function cargarArchivo(archivo) {
    vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../../../client', archivo), 'utf8'), contexto);
  }
  ['js/config.js', 'js/domain/cotizador.js', 'js/domain/orden.js',
    'js/domain/reglas-negocio.js', 'js/ui/vista-recepcion.js'].forEach(cargarArchivo);
  const vista = vm.runInContext('VistaRecepcion', contexto);
  function nodos(nodo = raiz) { return [nodo, ...nodo.children.flatMap(hijo => nodos(hijo))]; }
  function buscar(predicado) {
    const nodo = nodos().find(predicado);
    if (!nodo) throw new Error('No se encontró el control solicitado');
    return nodo;
  }
  const h = {
    vista, raiz, db, api, avisos, componentes, outbox, envios, rutas,
    campo: id => buscar(n => n.id === id),
    clase: clase => buscar(n => n.className.split(' ').includes(clase)),
    boton: texto => buscar(n => n.tagName === 'button' && n.textContent === texto),
    escribir: (id, valor, evento = 'input') => {
      const nodo = h.campo(id); nodo.value = valor; return nodo.emitir(evento);
    },
    elegir: (nombre, valor) => {
      const nodo = buscar(n => n.name === nombre && n.value === valor);
      nodo.checked = true; return nodo.emitir('change');
    },
    cargarApp: () => {
      contexto.Router = { registrar() {}, iniciar() {} };
      cargarArchivo('js/app.js');
    }
  };
  if (ajustes.clientes) db.clientes = ajustes.clientes;
  vista.montar(raiz);
  return h;
}

const vaciar = () => new Promise(resolve => setImmediate(resolve));
function pendiente() {
  let resolver, rechazar;
  const promesa = new Promise((resolve, reject) => { resolver = resolve; rechazar = reject; });
  return { promesa, resolver, rechazar };
}

module.exports = { cargar, vaciar, pendiente, Nodo };
