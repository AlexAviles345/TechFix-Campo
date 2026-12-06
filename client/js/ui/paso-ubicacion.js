const PasoUbicacion = (function () {
  'use strict';

  // Paso 4 del asistente, solo si tipoRecepcion === 'domicilio' (RN-03 / D-02).
  // Nunca pide la ubicación al montar. En iOS, getCurrentPosition solo funciona
  // si se llama directamente dentro del manejador de un clic.
  // Siempre hay salida al Plan B manual: la recepción nunca se queda bloqueada.

  const PRECISION_ALTA_M = 30;
  const TEXTO_PRE_PERMISO = 'Para comprobar la visita a domicilio registraremos una sola vez la ' +
    'ubicación de este teléfono y la compararemos con la dirección del cliente.';
  const TEXTO_PERMISO_DENEGADO = 'El permiso de ubicación está bloqueado. Para volver a usar el GPS: ' +
    'toca el ícono junto a la dirección (candado o "aA") → Permisos o Ajustes del sitio → Ubicación → ' +
    'Permitir, y vuelve a cargar la página. Mientras tanto, captura la dirección a mano.';

  let vista = null;
  let domicilio = null;
  let alCambiar = function () {};
  let generacion = 0;   // invalida lecturas que llegan después de desmontar o reintentar

  function elemento(etiqueta, clase, texto) {
    const nodo = document.createElement(etiqueta);
    if (clase) nodo.className = clase;
    if (texto !== undefined) nodo.textContent = texto;
    return nodo;
  }

  function boton(texto, alClic, secundario) {
    const nodo = elemento('button', secundario ? 'boton boton--secundario' : 'boton', texto);
    nodo.type = 'button';
    nodo.addEventListener('click', alClic);
    return nodo;
  }

  function campo(etiqueta, id, control) {
    const contenedor = elemento('div', 'campo');
    const label = elemento('label', '', etiqueta);
    label.htmlFor = id;
    control.id = id;
    contenedor.append(label, control);
    return contenedor;
  }

  function mostrar(nodos) {
    vista.cuerpo.replaceChildren.apply(vista.cuerpo, nodos);
  }

  // Estructura de geolocalizacionRecepcion según modelo-de-datos.md.
  function geoGps(lectura, evaluacion, nota) {
    return {
      metodo: 'gps',
      latitud: lectura.latitud,
      longitud: lectura.longitud,
      precisionMetros: lectura.precisionMetros,
      timestamp: lectura.timestamp,
      distanciaDomicilioMetros: evaluacion.distanciaMetros === null ? null : Math.round(evaluacion.distanciaMetros),
      alerta: evaluacion.alerta,
      notaAclaratoria: nota,
      referenciaManual: null
    };
  }

  function geoManual(referencia) {
    return {
      metodo: 'manual',
      latitud: null,
      longitud: null,
      precisionMetros: null,
      timestamp: Date.now(),
      distanciaDomicilioMetros: null,
      alerta: null,
      notaAclaratoria: '',
      referenciaManual: referencia
    };
  }

  // El Plan B manual está disponible en todo momento (T3.5): mostrarPlanB incrementa
  // generacion, así que una lectura de GPS que llegue después se descarta.
  function botonManual() {
    return boton('Capturar dirección a mano', function () { mostrarPlanB(''); }, true);
  }

  function mostrarInicio() {
    alCambiar(null);
    mostrar([
      elemento('p', '', 'Registra dónde se atendió al cliente para comprobar la visita a domicilio.'),
      boton('Registrar ubicación de la visita', consultarPermiso),
      botonManual()
    ]);
  }

  function consultarPermiso() {
    const actual = ++generacion;
    return GeoHelper.consultarEstadoPermisoGeo()
      .then(function (estado) {
        if (actual !== generacion || !vista) return;
        if (estado === 'granted') return leerUbicacion();
        if (estado === 'denied') return mostrarPlanB(TEXTO_PERMISO_DENEGADO, false);
        mostrarPrePermiso();
      })
      .catch(function () {
        if (actual === generacion && vista) mostrarPrePermiso();
      });
  }

  function mostrarPrePermiso() {
    const tarjeta = elemento('div', 'ubicacion__pre-permiso');
    // leerUbicacion se llama directamente en el clic: iOS ignora la petición si no nace de un toque.
    tarjeta.append(
      elemento('p', '', TEXTO_PRE_PERMISO),
      boton('Compartir ubicación', leerUbicacion),
      boton('Prefiero capturar la dirección a mano', function () { mostrarPlanB(''); }, true)
    );
    mostrar([tarjeta]);
  }

  function leerUbicacion() {
    const actual = ++generacion;
    alCambiar(null);
    // Si el GPS tarda, el técnico puede pasar al Plan B sin esperar la lectura.
    mostrar([elemento('p', '', 'Obteniendo ubicación…'), botonManual()]);

    return GeoHelper.obtenerUbicacionActual()
      .then(function (lectura) {
        if (actual !== generacion || !vista) return;
        mostrarLectura(lectura);
      })
      .catch(function (error) {
        if (actual !== generacion || !vista) return;
        // Errores 1, 2 o 3 → Plan B manual (con opción de reintentar si no fue por permiso).
        const mensaje = error && error.code === 1 ? TEXTO_PERMISO_DENEGADO
          : (error && error.message) || 'No se pudo obtener la ubicación.';
        UI.toast(error && error.message ? error.message : 'No se pudo obtener la ubicación.', 'aviso');
        mostrarPlanB(mensaje, error && error.code !== 1);
      });
  }

  function textoPrecision(precision) {
    return (precision < PRECISION_ALTA_M ? 'Precisión GPS alta' : 'Ubicación aproximada') +
      ' (± ' + Math.round(precision) + ' m)';
  }

  function mostrarLectura(lectura) {
    const evaluacion = GeoHelper.evaluarVisitaDomiciliaria(lectura, domicilio);
    const nodos = [elemento('p', 'ubicacion__precision', textoPrecision(lectura.precisionMetros))];

    // D-02: con precisión > 50 m la lectura no sirve para comparar; reintentar o Plan B.
    if (!evaluacion.precisionValida) {
      alCambiar(null);
      nodos.push(
        elemento('p', 'ubicacion__aviso', 'Precisión insuficiente: se necesita ± ' +
          CONFIG.REGLAS.GEO_PRECISION_MAX_M + ' m o menos para comparar con el domicilio.'),
        boton('Reintentar', leerUbicacion),
        boton('Captura manual', function () { mostrarPlanB(''); }, true)
      );
      mostrar(nodos);
      return;
    }

    nodos.push(elemento('p', '', evaluacion.distanciaMetros === null
      ? 'El cliente no tiene coordenadas de domicilio; no se puede comparar la distancia.'
      : 'A ' + Math.round(evaluacion.distanciaMetros) + ' m del domicilio del cliente.'));

    if (evaluacion.alerta === 'ubicacion_discrepante') {
      const nota = elemento('textarea');
      nota.required = true;
      nota.rows = 3;
      nota.addEventListener('input', function () {
        alCambiar(geoGps(lectura, evaluacion, nota.value.trim()));
      });
      nodos.push(
        elemento('p', 'ubicacion__aviso', 'La ubicación está a más de ' + CONFIG.REGLAS.GEO_DISTANCIA_MAX_M +
          ' m del domicilio. Escribe una nota aclaratoria (obligatoria).'),
        campo('Nota aclaratoria', 'ubicacion-nota', nota)
      );
    }

    nodos.push(boton('Volver a registrar', leerUbicacion, true), botonManual());
    mostrar(nodos);
    alCambiar(geoGps(lectura, evaluacion, ''));
  }

  function mostrarPlanB(motivo, permitirReintento) {
    generacion++;   // descarta una lectura de GPS que llegue tarde
    alCambiar(null);

    const calle = elemento('input');
    const colonia = elemento('input');
    const referencia = elemento('input');
    calle.required = true;
    colonia.required = true;
    calle.autocomplete = 'address-line1';
    colonia.autocomplete = 'address-level3';

    function emitirManual() {
      const datos = { calle: calle.value.trim(), colonia: colonia.value.trim(), referencia: referencia.value.trim() };
      // RN-03: el Plan B requiere calle y colonia; sin ellas no hay ubicación válida.
      alCambiar(datos.calle && datos.colonia ? geoManual(datos) : null);
    }
    [calle, colonia, referencia].forEach(function (input) { input.addEventListener('input', emitirManual); });

    const nodos = [];
    if (motivo) nodos.push(elemento('p', 'ubicacion__aviso', motivo));
    nodos.push(
      elemento('p', '', 'Plan B: captura la dirección donde se atendió al cliente.'),
      campo('Calle y número', 'ubicacion-calle', calle),
      campo('Colonia', 'ubicacion-colonia', colonia),
      campo('Referencia (opcional)', 'ubicacion-referencia', referencia)
    );
    if (permitirReintento !== false) nodos.push(boton('Intentar de nuevo con GPS', consultarPermiso, true));
    mostrar(nodos);
  }

  function montar(contenedor, opciones) {
    desmontar();
    const config = opciones || {};
    domicilio = config.domicilio || null;
    alCambiar = typeof config.alCambiar === 'function' ? config.alCambiar : function () {};

    const seccion = elemento('section', 'ubicacion');
    const titulo = elemento('h2', 'ubicacion__titulo', 'Ubicación de la visita');
    const cuerpo = elemento('div', 'ubicacion__cuerpo');
    cuerpo.setAttribute('aria-live', 'polite');
    seccion.append(titulo, cuerpo);
    contenedor.replaceChildren(seccion);
    vista = { seccion, cuerpo };
    mostrarInicio();
  }

  function desmontar() {
    generacion++;
    vista = null;
  }

  return { montar, desmontar };
})();
