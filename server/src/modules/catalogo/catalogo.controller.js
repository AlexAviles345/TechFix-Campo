'use strict';

const catalogoService = require('./catalogo.service');
const responseHandler = require('../../common/http/response-handler');

function listar(req, res, next) {
  return catalogoService.listar()
    .then(function (catalogo) { return responseHandler.sendSuccess(res, catalogo, 200, 'Catálogo de servicios obtenido.'); })
    .catch(next);
}

module.exports = { listar: listar };
