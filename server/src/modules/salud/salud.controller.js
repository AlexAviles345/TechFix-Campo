'use strict';

const responseHandler = require('../../common/http/response-handler');

function obtener(req, res) {
  return responseHandler.sendSuccess(res, { estado: 'ok', hora: Date.now() }, 200, 'API disponible.');
}

module.exports = { obtener: obtener };
