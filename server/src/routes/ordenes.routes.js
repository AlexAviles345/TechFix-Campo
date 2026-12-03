'use strict';

const express = require('express');
const ordenesController = require('../controllers/ordenes.controller');

const router = express.Router();
router.get('/', ordenesController.listar);
router.post('/', ordenesController.crear);
router.post('/:folio/movimientos', ordenesController.crearMovimiento);
router.get('/:folio', ordenesController.obtener);
router.put('/:folio', ordenesController.bloquearEdicion);
router.patch('/:folio', ordenesController.bloquearEdicion);
router.delete('/:folio', ordenesController.bloquearEdicion);

module.exports = router;
