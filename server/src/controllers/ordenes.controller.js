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

function listar(req, res, next) {
  return ordenesService.listar(req.query)
    .then(function (ordenes) { return respuesta.exito(res, ordenes); })
    .catch(next);
}

function obtener(req, res, next) {
  return ordenesService.obtener(req.params.folio)
    .then(function (orden) { return respuesta.exito(res, orden); })
    .catch(next);
}

function crearMovimiento(req, res, next) {
  return ordenesService.crearMovimiento(req.params.folio, req.body)
    .then(function (resultado) {
      return respuesta.exito(res, {
        idMovimiento: resultado.movimiento.idMovimiento,
        folioOrden: resultado.orden.folioOrden,
        estatusReparacion: resultado.orden.estatusReparacion
      }, resultado.tipo === 'creado' ? 201 : 200);
    })
    .catch(next);
}

function bloquearEdicion(req, res) {
  res.set('Allow', 'GET');
  return respuesta.error(res, 405, 'RN-07', 'Los datos originales de recepción no se pueden editar ni eliminar.');
}

module.exports = {
  crear: crear,
  listar: listar,
  obtener: obtener,
  crearMovimiento: crearMovimiento,
  bloquearEdicion: bloquearEdicion
};
