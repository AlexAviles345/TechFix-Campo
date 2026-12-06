const CONFIG = (function () {
  'use strict';

  const esLocal = self.location.hostname === 'localhost' || self.location.hostname === '127.0.0.1';

  return {
    API_BASE_URL: esLocal
      ? 'http://localhost:3000/api/v1'
      : 'https://techfix-campo.duckdns.org/api/v1',
    DB_NAME: 'techfix-campo-db',
    DB_VERSION: 1,
    STORES: {
      CATALOGO: 'catalogo_servicios',
      CLIENTES: 'clientes_frecuentes',
      ORDENES: 'outbox_ordenes',
      BITACORA: 'bitacora_taller'
    },
    SYNC_TAG: 'sync-techfix',
    MENSAJES_SW: {
      SYNC_COMPLETADO: 'SYNC_COMPLETADO',
      SYNC_FALLIDO: 'SYNC_FALLIDO'
    },
    TTL_MS: {
      CATALOGO: 12 * 3600000,
      TECNICOS: 24 * 3600000,
      CLIENTES: 24 * 3600000
    },
    HISTORIAL_LIMITE_FIFO: 25,
    REGLAS: {
      FOTOS_MIN: 1,
      FOTOS_MAX: 3,
      FOTO_ANCHO_MAX: 800,
      FOTO_CALIDAD: 0.7,
      GEO_PRECISION_MAX_M: 50,
      GEO_DISTANCIA_MAX_M: 200,
      GARANTIA_DIAS: 30,
      ANTICIPO_UMBRAL: 1500,
      ANTICIPO_PORCENTAJE: 0.30
    }
  };
})();
