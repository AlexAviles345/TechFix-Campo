'use strict';

const responseHandler = require('../common/http/response-handler');

function notFound(req, res) {
  return responseHandler.sendError(req, res, 404, 'RUTA_NO_ENCONTRADA', 'La ruta solicitada no existe.');
}

module.exports = notFound;
