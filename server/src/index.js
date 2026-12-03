'use strict';

const crearApp = require('./app');
const jsonRepository = require('./repositories/json.repository');

const puerto = Number(process.env.PORT || 3000);

jsonRepository.inicializarDatos()
  .then(function () {
    const app = crearApp();
    app.listen(puerto, function () {
      console.log('TechFix Campo API disponible en el puerto ' + puerto + '.');
      console.log('Swagger UI: http://localhost:' + puerto + '/api-docs');
    });
  })
  .catch(function (error) {
    console.error('No fue posible iniciar la API:', error);
    process.exitCode = 1;
  });
