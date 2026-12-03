'use strict';

const tecnicosService = require('./tecnicos.service');
const respuesta = require('../../utils/respuesta');
const validar = require('../../utils/validar');
const ErrorHttp = require('../../utils/error-http');

function listar(req, res, next) {
  if (req.query.activo !== undefined && !validar.esBooleanoQuery(req.query.activo)) {
    return next(new ErrorHttp(400, 'VALIDACION', 'El filtro activo debe ser true o false.'));
  }

  const activo = req.query.activo === undefined ? undefined : req.query.activo === 'true';
  return tecnicosService.listar(activo)
    .then(function (tecnicos) { return respuesta.exito(res, tecnicos, 200, 'Técnicos obtenidos.'); })
    .catch(next);
}

module.exports = { listar: listar };
