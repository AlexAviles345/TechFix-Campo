'use strict';

const clientesService = require('./clientes.service');
const respuesta = require('../../utils/respuesta');
const validar = require('../../utils/validar');
const ErrorHttp = require('../../utils/error-http');

function listar(req, res, next) {
  if (req.query.frecuente !== undefined && !validar.esBooleanoQuery(req.query.frecuente)) {
    return next(new ErrorHttp(400, 'VALIDACION', 'El filtro frecuente debe ser true o false.'));
  }

  const frecuente = req.query.frecuente === undefined ? undefined : req.query.frecuente === 'true';
  return clientesService.listar(frecuente)
    .then(function (clientes) { return respuesta.exito(res, clientes, 200, 'Clientes obtenidos.'); })
    .catch(next);
}

module.exports = { listar: listar };
