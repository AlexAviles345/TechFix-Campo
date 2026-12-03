'use strict';

const responseHandler = require('../common/http/response-handler');
const HttpError = require('../common/errors/http-error');

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  if (error instanceof SyntaxError && error.status === 400 && Object.prototype.hasOwnProperty.call(error, 'body')) {
    return responseHandler.sendError(req, res, 400, 'VALIDACION', 'El cuerpo JSON no tiene un formato válido.');
  }

  if (error && (error.status === 413 || error.type === 'entity.too.large')) {
    return responseHandler.sendError(req, res, 413, 'CUERPO_DEMASIADO_GRANDE', 'El cuerpo de la petición supera el límite de 5 MB.');
  }

  if (error instanceof HttpError) {
    return responseHandler.sendError(req, res, error.status, error.codigo, error.message, error.detalles);
  }

  console.error(error && error.stack ? error.stack : error);
  return responseHandler.sendError(req, res, 500, 'INTERNO', 'Ocurrió un error interno en el servidor.');
}

module.exports = errorHandler;
