'use strict';

const catalogoService = require('./catalogo.service');
const respuesta = require('../../utils/respuesta');

function listar(req, res, next) {
  return catalogoService.listar()
    .then(function (catalogo) { return respuesta.exito(res, catalogo, 200, 'Catálogo de servicios obtenido.'); })
    .catch(next);
}

module.exports = { listar: listar };
