'use strict';

const catalogoService = require('../services/catalogo.service');
const respuesta = require('../utils/respuesta');

function listar(req, res, next) {
  return catalogoService.listar()
    .then(function (catalogo) { return respuesta.exito(res, catalogo); })
    .catch(next);
}

module.exports = { listar: listar };
