'use strict';

const express = require('express');
const cors = require('cors');
const swaggerUi = require('swagger-ui-express');
const crearDocumentoOpenApi = require('./docs/openapi');
const saludRoutes = require('./modules/salud/salud.routes');
const catalogoRoutes = require('./modules/catalogo/catalogo.routes');
const tecnicosRoutes = require('./modules/tecnicos/tecnicos.routes');
const clientesRoutes = require('./modules/clientes/clientes.routes');
const ordenesRoutes = require('./modules/ordenes/ordenes.routes');
const logger = require('./middlewares/logger');
const notFound = require('./middlewares/not-found');
const errorHandler = require('./middlewares/error-handler');
const HttpError = require('./common/errors/http-error');

function obtenerOrigenesPermitidos() {
  return (process.env.CORS_ORIGINS || 'http://localhost:8080')
    .split(',')
    .map(function (origen) { return origen.trim().toLowerCase(); })
    .filter(Boolean);
}

function configurarCors() {
  const permitidos = obtenerOrigenesPermitidos();
  return cors({
    origin: function (origen, callback) {
      if (!origen || permitidos.indexOf(origen.toLowerCase()) !== -1) return callback(null, true);
      return callback(new HttpError(403, 'CORS_ORIGEN_NO_PERMITIDO', 'El origen no está autorizado para consumir la API.'));
    },
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type']
  });
}

function crearApp() {
  const app = express();
  const documentoOpenApi = crearDocumentoOpenApi();

  app.disable('x-powered-by');
  app.use(logger);
  app.use(configurarCors());
  app.use(express.json({ limit: '5mb' }));

  app.get('/api-docs.json', function (req, res) { return res.json(documentoOpenApi); });
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(documentoOpenApi, {
    customSiteTitle: 'TechFix Campo API',
    swaggerOptions: { displayRequestDuration: true, tryItOutEnabled: true }
  }));

  app.use('/api/v1/salud', saludRoutes);
  app.use('/api/v1/catalogo-servicios', catalogoRoutes);
  app.use('/api/v1/tecnicos', tecnicosRoutes);
  app.use('/api/v1/clientes', clientesRoutes);
  app.use('/api/v1/ordenes', ordenesRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = crearApp;
