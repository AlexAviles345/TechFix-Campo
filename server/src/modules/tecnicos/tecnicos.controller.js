'use strict';

const tecnicosService = require('./tecnicos.service');
const responseHandler = require('../../common/http/response-handler');
const validators = require('../../common/validation/validators');
const HttpError = require('../../common/errors/http-error');

function listar(req, res, next) {
  if (req.query.activo !== undefined && !validators.esBooleanoQuery(req.query.activo)) {
    return next(new HttpError(400, 'VALIDACION', 'El filtro activo debe ser true o false.'));
  }

  const activo = req.query.activo === undefined ? undefined : req.query.activo === 'true';
  return tecnicosService.listar(activo)
    .then(function (tecnicos) { return responseHandler.sendSuccess(res, tecnicos, 200, 'Técnicos obtenidos.'); })
    .catch(next);
}

module.exports = { listar: listar };
