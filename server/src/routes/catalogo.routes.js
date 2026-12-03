'use strict';

const express = require('express');
const catalogoController = require('../controllers/catalogo.controller');

const router = express.Router();
router.get('/', catalogoController.listar);

module.exports = router;
