'use strict';

const jsonRepository = require('./json.repository');

function obtenerTodos() {
  return jsonRepository.leer('ordenes');
}

function registrar(orden, validarNuevaOrden) {
  return jsonRepository.actualizar('ordenes', function (ordenes) {
    const existente = ordenes.find(function (actual) { return actual.folioOrden === orden.folioOrden; });
    if (existente) return { creada: false, orden: existente };

    validarNuevaOrden();
    ordenes.push(orden);
    return { creada: true, orden: orden };
  });
}

function buscarPorFolio(folio) {
  return obtenerTodos().then(function (ordenes) {
    return ordenes.find(function (orden) { return orden.folioOrden === folio; });
  });
}

function registrarMovimiento(folio, movimiento, validarYAplicar) {
  return jsonRepository.actualizar('ordenes', function (ordenes) {
    const orden = ordenes.find(function (actual) { return actual.folioOrden === folio; });
    if (!orden) return { tipo: 'no_encontrada' };

    const movimientos = Array.isArray(orden.movimientos) ? orden.movimientos : [];
    orden.movimientos = movimientos;
    const existente = movimientos.find(function (actual) {
      return actual.idMovimiento === movimiento.idMovimiento;
    });
    if (existente) return { tipo: 'existente', orden: orden, movimiento: existente };

    validarYAplicar(orden);
    movimientos.push(movimiento);
    return { tipo: 'creado', orden: orden, movimiento: movimiento };
  });
}

module.exports = {
  obtenerTodos: obtenerTodos,
  registrar: registrar,
  buscarPorFolio: buscarPorFolio,
  registrarMovimiento: registrarMovimiento
};
