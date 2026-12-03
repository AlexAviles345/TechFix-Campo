'use strict';

const ApiSuccessResponse = require('./api-success-response');
const ApiErrorResponse = require('./api-error-response');

function sendSuccess(res, data, status, mensaje, meta) {
  const statusCode = status || 200;
  const cuerpo = statusCode === 201
    ? ApiSuccessResponse.created(data, mensaje)
    : ApiSuccessResponse.success(data, mensaje, meta, statusCode);
  return res.status(statusCode).json(cuerpo);
}

function sendError(req, res, status, codigo, mensaje, detalles, alertaEspecial) {
  const cuerpo = new ApiErrorResponse(
    req,
    status,
    mensaje,
    codigo,
    detalles,
    alertaEspecial
  );
  return res.status(status).json(cuerpo);
}

module.exports = {
  sendSuccess: sendSuccess,
  sendError: sendError
};
