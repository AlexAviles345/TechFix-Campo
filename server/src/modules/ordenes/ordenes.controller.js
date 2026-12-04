'use strict';

const ordenesService = require('./ordenes.service');
const responseHandler = require('../../common/http/response-handler');

function crear(req, res, next) {
  return ordenesService.crear(req.body)
    .then(function (resultado) {
      return responseHandler.sendSuccess(res, {
        folioOrden: resultado.orden.folioOrden,
        fechaRegistroServidor: resultado.orden.fechaRegistroServidor
      }, resultado.creada ? 201 : 200,
      resultado.creada ? 'Orden creada exitosamente.' : 'La orden ya estaba registrada.');
    })
    .catch(next);
}

function listar(req, res, next) {
  return ordenesService.listar(req.query)
    .then(function (ordenes) { return responseHandler.sendSuccess(res, ordenes, 200, 'Órdenes obtenidas.'); })
    .catch(next);
}

function obtener(req, res, next) {
  return ordenesService.obtener(req.params.folio)
    .then(function (orden) { return responseHandler.sendSuccess(res, orden, 200, 'Orden obtenida.'); })
    .catch(next);
}

function crearMovimiento(req, res, next) {
  return ordenesService.crearMovimiento(req.params.folio, req.body)
    .then(function (resultado) {
      return responseHandler.sendSuccess(res, {
        idMovimiento: resultado.movimiento.idMovimiento,
        folioOrden: resultado.orden.folioOrden,
        estatusReparacion: resultado.orden.estatusReparacion
      }, resultado.tipo === 'creado' ? 201 : 200,
      resultado.tipo === 'creado' ? 'Movimiento creado exitosamente.' : 'El movimiento ya estaba registrado.');
    })
    .catch(next);
}

function bloquearEdicion(req, res) {
  res.set('Allow', 'GET');
  return responseHandler.sendError(req, res, 405, 'RN-07', 'Los datos originales de recepción no se pueden editar ni eliminar.');
}

module.exports = {
  crear: crear,
  listar: listar,
  obtener: obtener,
  crearMovimiento: crearMovimiento,
  bloquearEdicion: bloquearEdicion
};
