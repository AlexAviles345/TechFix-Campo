'use strict';

const respuesta = require('../utils/respuesta');

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  if (error instanceof SyntaxError && error.status === 400 && Object.prototype.hasOwnProperty.call(error, 'body')) {
    return respuesta.error(req, res, 400, 'VALIDACION', 'El cuerpo JSON no tiene un formato válido.');
  }

  if (error && (error.status === 413 || error.type === 'entity.too.large')) {
    return respuesta.error(req, res, 413, 'CUERPO_DEMASIADO_GRANDE', 'El cuerpo de la petición supera el límite de 5 MB.');
  }

  if (error && error.name === 'ErrorHttp') {
    return respuesta.error(req, res, error.status, error.codigo, error.message, error.detalles);
  }

  console.error(error && error.stack ? error.stack : error);
  return respuesta.error(req, res, 500, 'INTERNO', 'Ocurrió un error interno en el servidor.');
}

module.exports = errorHandler;
