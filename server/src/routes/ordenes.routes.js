'use strict';

const express = require('express');
const ordenesController = require('../controllers/ordenes.controller');

const router = express.Router();
router.post('/', ordenesController.crear);

module.exports = router;
