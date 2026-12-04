'use strict';

const fs = require('fs');
const path = require('path');
const catalogoRepository = require('../../src/modules/catalogo/catalogo.repository');
const tecnicosRepository = require('../../src/modules/tecnicos/tecnicos.repository');
const clientesRepository = require('../../src/modules/clientes/clientes.repository');
const ordenesRepository = require('../../src/modules/ordenes/ordenes.repository');

let datos;

function clonar(valor) {
  return JSON.parse(JSON.stringify(valor));
}

function leerSemilla(nombre) {
  return JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../data/seed', nombre + '.json'), 'utf8'));
}

function instalarDobles() {
  catalogoRepository.obtenerTodos = function () { return Promise.resolve(clonar(datos.catalogo)); };
  tecnicosRepository.obtenerTodos = function () { return Promise.resolve(clonar(datos.tecnicos)); };
  clientesRepository.obtenerTodos = function () { return Promise.resolve(clonar(datos.clientes)); };
  clientesRepository.upsert = function (cliente) {
    const indice = datos.clientes.findIndex(function (actual) { return actual.idCliente === cliente.idCliente; });
    if (indice === -1) datos.clientes.push(clonar(cliente));
    else datos.clientes[indice] = clonar(cliente);
    return Promise.resolve(clonar(cliente));
  };

  ordenesRepository.obtenerTodos = function () { return Promise.resolve(clonar(datos.ordenes)); };
  ordenesRepository.buscarPorFolio = function (folio) {
    const orden = datos.ordenes.find(function (actual) { return actual.folioOrden === folio; });
    return Promise.resolve(orden ? clonar(orden) : undefined);
  };
  ordenesRepository.registrar = function (orden, validarNuevaOrden) {
    const existente = datos.ordenes.find(function (actual) { return actual.folioOrden === orden.folioOrden; });
    if (existente) return Promise.resolve({ creada: false, orden: clonar(existente) });
    validarNuevaOrden();
    datos.ordenes.push(clonar(orden));
    return clientesRepository.upsert(orden.cliente).then(function () {
      return { creada: true, orden: clonar(orden) };
    });
  };
  ordenesRepository.registrarMovimiento = function (folio, movimiento, validarYAplicar) {
    const orden = datos.ordenes.find(function (actual) { return actual.folioOrden === folio; });
    if (!orden) return Promise.resolve({ tipo: 'no_encontrada' });
    const existente = datos.ordenes.reduce(function (encontrado, actual) {
      return encontrado || (actual.movimientos || []).find(function (item) {
        return item.idMovimiento === movimiento.idMovimiento;
      });
    }, undefined);
    if (existente) {
      return Promise.resolve({
        tipo: existente.folioOrden === folio ? 'existente' : 'conflicto_movimiento',
        orden: clonar(orden),
        movimiento: clonar(existente)
      });
    }
    validarYAplicar(orden);
    if (!Array.isArray(orden.movimientos)) orden.movimientos = [];
    orden.movimientos.push(clonar(movimiento));
    return Promise.resolve({ tipo: 'creado', orden: clonar(orden), movimiento: clonar(movimiento) });
  };
}

function inicializar() {
  datos = {
    catalogo: leerSemilla('catalogo-servicios'),
    tecnicos: leerSemilla('tecnicos'),
    clientes: leerSemilla('clientes'),
    ordenes: leerSemilla('ordenes')
  };
  instalarDobles();
  return Promise.resolve();
}

module.exports = { inicializar: inicializar };
