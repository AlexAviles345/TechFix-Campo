'use strict';

const respuesta = require('../utils/respuesta');

function notFound(req, res) {
  return respuesta.error(req, res, 404, 'RUTA_NO_ENCONTRADA', 'La ruta solicitada no existe.');
}

module.exports = notFound;
