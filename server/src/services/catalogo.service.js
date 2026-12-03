'use strict';

const catalogoRepository = require('../repositories/catalogo.repository');

function listar() {
  return catalogoRepository.obtenerTodos();
}

module.exports = { listar: listar };
