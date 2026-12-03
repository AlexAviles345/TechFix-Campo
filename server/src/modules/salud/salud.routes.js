'use strict';

const express = require('express');
const saludController = require('./salud.controller');

const router = express.Router();
router.get('/', saludController.obtener);

module.exports = router;
