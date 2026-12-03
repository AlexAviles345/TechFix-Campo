'use strict';

const jsonRepository = require('./json.repository');

function obtenerTodos() {
  return jsonRepository.leer('tecnicos');
}

module.exports = { obtenerTodos: obtenerTodos };
