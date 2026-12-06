const ApiClient = (function () {
  'use strict';

  function obtener(ruta) {
    return Promise.resolve()
      .then(function () { return fetch(CONFIG.API_BASE_URL + ruta); })
      .catch(function () { throw new Error('No se pudo conectar con la API. Usa los datos locales disponibles.'); })
      .then(function (respuesta) {
        return respuesta.json()
          .catch(function () { throw new Error('La API devolvió una respuesta que no es JSON válido.'); })
          .then(function (cuerpo) {
            if (!cuerpo || typeof cuerpo !== 'object') {
              throw new Error('La API devolvió una respuesta con formato inesperado.');
            }
            if (!respuesta.ok || cuerpo.error === true) {
              const error = new Error(cuerpo.message || 'No se pudieron consultar los datos (HTTP ' + respuesta.status + ').');
              error.status = respuesta.status;
              throw error;
            }
            if (!Object.prototype.hasOwnProperty.call(cuerpo, 'data')) {
              throw new Error('La API devolvió una respuesta sin datos.');
            }
            return cuerpo.data;
          });
      });
  }

  function obtenerCatalogoServicios() { return obtener('/catalogo-servicios'); }
  function obtenerTecnicos() { return obtener('/tecnicos'); }
  function obtenerClientes() { return obtener('/clientes'); }

  function obtenerHistorialOrdenes(filtros) {
    const query = new URLSearchParams();
    const valores = filtros || {};
    ['estatus', 'numeroSerie', 'desde', 'idTecnico', 'limite'].forEach(function (campo) {
      if (valores[campo] !== undefined && valores[campo] !== null && valores[campo] !== '') {
        query.set(campo, valores[campo]);
      }
    });
    const cadena = query.toString();
    return obtener('/ordenes' + (cadena ? '?' + cadena : ''));
  }

  function obtenerOrden(folio) { return obtener('/ordenes/' + encodeURIComponent(folio)); }

  function hidratarCatalogosLocales() {
    const desde = Date.now() - CONFIG.REGLAS.GARANTIA_DIAS * 86400000;
    return Promise.all([
      obtenerCatalogoServicios().then(function (catalogo) {
        return DBHelper.reemplazarTodos(CONFIG.STORES.CATALOGO, catalogo);
      }),
      obtenerClientes().then(function (clientes) {
        // Upsert: conserva también los clientes nuevos capturados sin conexión.
        return Promise.all(clientes.map(function (cliente) {
          return DBHelper.guardar(CONFIG.STORES.CLIENTES, cliente);
        }));
      }),
      obtenerTecnicos(),
      obtenerHistorialOrdenes({ estatus: 'entregado', desde: desde, limite: 100 })
        .then(function (entregas) { return DBHelper.guardarEntregasServidor(entregas); })
    ]).then(function () { return undefined; });
  }

  return {
    obtenerCatalogoServicios, obtenerTecnicos, obtenerClientes,
    obtenerHistorialOrdenes, obtenerOrden, hidratarCatalogosLocales
  };
})();
