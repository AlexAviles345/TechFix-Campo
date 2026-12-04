'use strict';

const clientesService = require('./clientes.service');
const responseHandler = require('../../common/http/response-handler');
const validators = require('../../common/validation/validators');
const HttpError = require('../../common/errors/http-error');

function listar(req, res, next) {
  if (req.query.frecuente !== undefined && !validators.esBooleanoQuery(req.query.frecuente)) {
    return next(new HttpError(400, 'VALIDACION', 'El filtro frecuente debe ser true o false.'));
  }

  const frecuente = req.query.frecuente === undefined ? undefined : req.query.frecuente === 'true';
  return clientesService.listar(frecuente)
    .then(function (clientes) { return responseHandler.sendSuccess(res, clientes, 200, 'Clientes obtenidos.'); })
    .catch(next);
}

module.exports = { listar: listar };
