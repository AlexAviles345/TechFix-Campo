'use strict';

const respuesta = require('../../utils/respuesta');

function obtener(req, res) {
  return respuesta.exito(res, { estado: 'ok', hora: Date.now() });
}

module.exports = { obtener: obtener };
