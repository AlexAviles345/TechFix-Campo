'use strict';

const jsonRepository = require('./json.repository');

function obtenerTodos() {
  return jsonRepository.leer('catalogo-servicios');
}

module.exports = { obtenerTodos: obtenerTodos };
