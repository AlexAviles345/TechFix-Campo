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

module.exports = {
  obtenerTodos: obtenerTodos,
  registrar: registrar
};
