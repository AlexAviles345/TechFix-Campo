'use strict';

const tecnicosRepository = require('../repositories/tecnicos.repository');

function listar(filtroActivo) {
  return tecnicosRepository.obtenerTodos().then(function (tecnicos) {
    if (typeof filtroActivo !== 'boolean') return tecnicos;
    return tecnicos.filter(function (tecnico) { return tecnico.activo === filtroActivo; });
  });
}

module.exports = { listar: listar };
