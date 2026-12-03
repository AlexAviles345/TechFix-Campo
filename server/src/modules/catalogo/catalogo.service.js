'use strict';

const catalogoRepository = require('./catalogo.repository');

function listar() {
  return catalogoRepository.obtenerTodos();
}

module.exports = { listar: listar };
