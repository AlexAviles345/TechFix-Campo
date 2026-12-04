'use strict';

const express = require('express');
const clientesController = require('./clientes.controller');

const router = express.Router();
router.get('/', clientesController.listar);

module.exports = router;
