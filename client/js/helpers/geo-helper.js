const GeoHelper = (function () {
  'use strict';

  // Nunca pide permiso por sí solo: obtenerUbicacionActual() debe llamarse
  // desde el manejador de un clic (iOS ignora la petición si no nace de un toque).

  const OPCIONES_POR_DEFECTO = {
    enableHighAccuracy: true,
    timeout: 10000,
    maximumAge: 0   // la lectura debe ser del momento de la visita
  };

  const MENSAJES = {
    1: 'Permiso de ubicación denegado. Puedes activarlo en los ajustes o capturar la dirección a mano.',
    2: 'No se pudo determinar la ubicación. Intenta en un lugar abierto o captura la dirección a mano.',
    3: 'La ubicación tardó demasiado en responder. Intenta de nuevo o captura la dirección a mano.'
  };

  function consultarEstadoPermisoGeo() {
    // Safari antiguo no tiene Permissions API o no reconoce 'geolocation':
    // en ese caso se trata como 'prompt' y se muestra el pre-permiso.
    return Promise.resolve()
      .then(function () {
        if (!navigator.permissions || !navigator.permissions.query) return 'prompt';
        return navigator.permissions.query({ name: 'geolocation' }).then(function (estado) {
          return estado.state;
        });
      })
      .catch(function () { return 'prompt'; });
  }

  function crearError(codigo, original) {
    const error = new Error(MENSAJES[codigo] || MENSAJES[2]);
    error.code = codigo;
    if (original) error.original = original;
    return error;
  }

  function obtenerUbicacionActual(opciones) {
    return new Promise(function (resolve, reject) {
      if (!navigator.geolocation) {
        reject(crearError(2));
        return;
      }

      navigator.geolocation.getCurrentPosition(
        function (posicion) {
          resolve({
            latitud: posicion.coords.latitude,
            longitud: posicion.coords.longitude,
            precisionMetros: posicion.coords.accuracy,
            timestamp: posicion.timestamp
          });
        },
        function (error) {
          reject(crearError(error && error.code, error));
        },
        Object.assign({}, OPCIONES_POR_DEFECTO, opciones)
      );
    });
  }

  // Fórmula de Haversine: distancia sobre la superficie de la Tierra.
  function calcularDistanciaMetros(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const rad = Math.PI / 180;
    const dLat = (lat2 - lat1) * rad;
    const dLon = (lon2 - lon1) * rad;
    const a = Math.pow(Math.sin(dLat / 2), 2) +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.pow(Math.sin(dLon / 2), 2);
    return 2 * R * Math.asin(Math.sqrt(a));
  }

  function esCoordenada(valor) {
    return typeof valor === 'number' && isFinite(valor);
  }

  // RN-03 y D-02: con precisión > 50 m la lectura no sirve para comparar,
  // así que nunca genera alerta (se ofrece reintentar o Plan B manual).
  function evaluarVisitaDomiciliaria(lectura, domicilio) {
    const precisionValida = esCoordenada(lectura.precisionMetros) &&
      lectura.precisionMetros <= CONFIG.REGLAS.GEO_PRECISION_MAX_M;

    const latitud = domicilio ? domicilio.latitud : null;
    const longitud = domicilio ? domicilio.longitud : null;
    if (!esCoordenada(latitud) || !esCoordenada(longitud)) {
      // El cliente no tiene coordenadas: no hay contra qué comparar.
      return { precisionValida: precisionValida, distanciaMetros: null, alerta: null };
    }

    // Se compara la distancia exacta: redondear antes haría que 200.4 m
    // contara como 200 y no generara alerta. Se redondea solo al mostrarla.
    const distanciaMetros = calcularDistanciaMetros(lectura.latitud, lectura.longitud, latitud, longitud);
    const alerta = precisionValida && distanciaMetros > CONFIG.REGLAS.GEO_DISTANCIA_MAX_M
      ? 'ubicacion_discrepante'
      : null;

    return { precisionValida: precisionValida, distanciaMetros: distanciaMetros, alerta: alerta };
  }

  return {
    consultarEstadoPermisoGeo,
    obtenerUbicacionActual,
    calcularDistanciaMetros,
    evaluarVisitaDomiciliaria
  };
})();
