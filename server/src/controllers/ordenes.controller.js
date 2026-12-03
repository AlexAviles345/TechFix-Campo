'use strict';

const ordenesService = require('../services/ordenes.service');
const respuesta = require('../utils/respuesta');

function crear(req, res, next) {
  return ordenesService.crear(req.body)
    .then(function (resultado) {
      return respuesta.exito(res, {
        folioOrden: resultado.orden.folioOrden,
        fechaRegistroServidor: resultado.orden.fechaRegistroServidor
      }, resultado.creada ? 201 : 200);
    })
    .catch(next);
}

module.exports = { crear: crear };
