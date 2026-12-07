const ReglasNegocio = (function () {
  'use strict';

  // Funciones puras (sin DOM, IndexedDB ni fetch). Revisan lo mismo que la API
  // (ordenes.service.js) para que una orden inválida se detecte en el teléfono,
  // con un mensaje para el técnico, y no llegue a 'rechazado' al sincronizar.

  const MS_POR_DIA = 86400000;
  const PREFIJO_JPEG = 'data:image/jpeg;base64,';
  const TIPOS_RECEPCION = ['taller', 'domicilio'];
  const TIPOS_EQUIPO = ['computo', 'telefonia', 'linea_blanca'];

  function esTextoConContenido(valor) {
    return typeof valor === 'string' && valor.trim() !== '';
  }

  function esNumero(valor) {
    return typeof valor === 'number' && Number.isFinite(valor);
  }

  function aCentavos(pesos) {
    return Math.round(Number(pesos) * 100);
  }

  // RN-01 (y D-09): de FOTOS_MIN a FOTOS_MAX fotos JPEG en data URL. → { valida, mensaje }
  function validarEvidencia(fotos) {
    const minimo = CONFIG.REGLAS.FOTOS_MIN;
    const maximo = CONFIG.REGLAS.FOTOS_MAX;
    const lista = Array.isArray(fotos) ? fotos : [];

    // P-01 de la matriz: sin fotos el motivo es "Se requiere al menos 1 fotografía".
    if (lista.length < minimo) {
      return {
        valida: false,
        mensaje: 'Se requiere al menos ' + minimo + (minimo === 1 ? ' fotografía' : ' fotografías') +
          ' de evidencia del equipo (llevas ' + lista.length + ').'
      };
    }
    if (lista.length > maximo) {
      return {
        valida: false,
        mensaje: 'Se permiten como máximo ' + maximo + ' fotografías de evidencia del equipo (llevas ' + lista.length + ').'
      };
    }

    const todasJpeg = lista.every(function (foto) {
      return typeof foto === 'string' && foto.indexOf(PREFIJO_JPEG) === 0;
    });
    if (!todasJpeg) {
      return { valida: false, mensaje: 'Las fotos de evidencia deben capturarse con la cámara de la app.' };
    }

    return { valida: true, mensaje: '' };
  }

  // RN-04: entregasPrevias son los movimientos 'entregado' que regresa
  // DBHelper.buscarEntregasPorSerie(). Cuenta la entrega más reciente.
  // → { esGarantia, folioOrigen }
  function determinarGarantia(entregasPrevias, ahoraMs) {
    const entregas = Array.isArray(entregasPrevias) ? entregasPrevias : [];
    const ahora = ahoraMs === undefined ? Date.now() : ahoraMs;
    if (!esNumero(ahora)) return { esGarantia: false, folioOrigen: null };
    let masReciente = null;

    entregas.forEach(function (entrega) {
      // Una entrega futura no demuestra un reingreso; tampoco debe ocultar
      // otra entrega anterior que sí esté dentro del plazo de garantía.
      if (!entrega || !esNumero(entrega.fecha) || entrega.fecha < 0 || entrega.fecha > ahora) return;
      if (!masReciente || entrega.fecha > masReciente.fecha) masReciente = entrega;
    });

    const ventanaMs = CONFIG.REGLAS.GARANTIA_DIAS * MS_POR_DIA;
    if (masReciente && ahora - masReciente.fecha < ventanaMs) {
      return { esGarantia: true, folioOrigen: masReciente.folioOrden };
    }
    return { esGarantia: false, folioOrigen: null };
  }

  // RN-03: geo es lo que entrega PasoUbicacion (alCambiar). En taller no aplica.
  // → { valida, mensaje }
  function validarUbicacion(tipoRecepcion, geo) {
    if (tipoRecepcion !== 'domicilio') return { valida: true, mensaje: '' };

    if (!geo || typeof geo !== 'object') {
      return { valida: false, mensaje: 'Registra la ubicación de la visita (GPS o dirección manual).' };
    }

    if (geo.alerta === 'ubicacion_discrepante' && !esTextoConContenido(geo.notaAclaratoria)) {
      return {
        valida: false,
        mensaje: 'La ubicación está a más de ' + CONFIG.REGLAS.GEO_DISTANCIA_MAX_M +
          ' m del domicilio del cliente: escribe una nota aclaratoria.'
      };
    }

    if (geo.metodo === 'manual') {
      const referencia = geo.referenciaManual;
      if (!referencia || !esTextoConContenido(referencia.calle) || !esTextoConContenido(referencia.colonia)) {
        return { valida: false, mensaje: 'Para la dirección manual, captura al menos la calle y la colonia.' };
      }
      return { valida: true, mensaje: '' };
    }

    if (geo.metodo !== 'gps' || !esNumero(geo.latitud) || Math.abs(geo.latitud) > 90 ||
        !esNumero(geo.longitud) || Math.abs(geo.longitud) > 180 ||
        !esNumero(geo.precisionMetros) || geo.precisionMetros < 0) {
      return { valida: false, mensaje: 'La lectura de GPS no es válida. Vuelve a intentarlo o captura la dirección a mano.' };
    }

    // D-02: con precisión peor que GEO_PRECISION_MAX_M la lectura no sirve para
    // comparar distancias. Se revisa aquí aunque la vista ya la haya filtrado.
    if (geo.precisionMetros > CONFIG.REGLAS.GEO_PRECISION_MAX_M) {
      return {
        valida: false,
        mensaje: 'La lectura de GPS es imprecisa (±' + Math.round(geo.precisionMetros) + ' m; máximo ' +
          CONFIG.REGLAS.GEO_PRECISION_MAX_M + ' m). Vuelve a intentarlo o captura la dirección a mano.'
      };
    }

    return { valida: true, mensaje: '' };
  }

  function validarCliente(orden, errores) {
    const cliente = orden.cliente;
    if (!cliente || typeof cliente !== 'object') {
      errores.push('Selecciona un cliente o captura uno nuevo.');
      return;
    }
    if (!esTextoConContenido(cliente.idCliente) || orden.idCliente !== cliente.idCliente) {
      errores.push('El cliente seleccionado no es válido. Vuelve a elegirlo.');
    }
    if (!esTextoConContenido(cliente.nombreCompleto)) errores.push('Falta el nombre del cliente.');
    if (!esTextoConContenido(cliente.telefono)) errores.push('Falta el teléfono del cliente.');
    if (!esTextoConContenido(cliente.direccion)) errores.push('Falta la dirección del cliente.');
    if (typeof cliente.clienteFrecuente !== 'boolean') {
      errores.push('El cliente no indica si es frecuente o nuevo. Vuelve a elegirlo o capturarlo.');
    }
  }

  function validarEquipo(equipo, errores) {
    if (!equipo || typeof equipo !== 'object') {
      errores.push('Faltan los datos del equipo.');
      return;
    }
    if (!esTextoConContenido(equipo.numeroSerie)) errores.push('Falta el número de serie del equipo.');
    if (TIPOS_EQUIPO.indexOf(equipo.tipoEquipo) === -1) errores.push('Selecciona el tipo de equipo.');
    if (!esTextoConContenido(equipo.marca)) errores.push('Falta la marca del equipo.');
    if (!esTextoConContenido(equipo.modelo)) errores.push('Falta el modelo del equipo.');
    if (!esTextoConContenido(equipo.fallaReportada)) errores.push('Describe la falla reportada.');
    if (!Array.isArray(equipo.accesoriosRecibidos)) errores.push('Indica los accesorios recibidos (o ninguno).');
    if (!esTextoConContenido(equipo.condicionEstetica)) errores.push('Describe la condición estética del equipo.');

    const evidencia = validarEvidencia(equipo.fotosEvidenciaBase64);
    if (!evidencia.valida) errores.push(evidencia.mensaje);
  }

  function esImporteValido(valor) {
    return esNumero(valor) && valor >= 0;
  }

  // Misma estructura que exige la API para cada elemento de serviciosCotizados.
  function esServicioValido(servicio) {
    return Boolean(servicio) && typeof servicio === 'object' &&
      esTextoConContenido(servicio.codigoServicio) &&
      esTextoConContenido(servicio.descripcion) &&
      esImporteValido(servicio.costoManoObra) &&
      esImporteValido(servicio.costoRefaccion) &&
      esImporteValido(servicio.tiempoEstimadoHoras) &&
      typeof servicio.aplicaGarantia === 'boolean';
  }

  // RN-05: se recalcula la cotización con los precios guardados en la orden
  // (misma fórmula que Cotizador y la API) y se compara contra lo que trae.
  // Los servicios se revisan antes de recalcular: uno inválido (null, precio
  // negativo) se reporta como error y no interrumpe las demás validaciones.
  function validarCotizacion(orden, errores) {
    const servicios = orden.serviciosCotizados;
    if (!Array.isArray(servicios) || servicios.length === 0) {
      errores.push('Agrega al menos un servicio a la cotización.');
      return;
    }

    let hayServiciosInvalidos = false;
    servicios.forEach(function (servicio, indice) {
      if (esServicioValido(servicio)) return;
      hayServiciosInvalidos = true;
      const nombre = servicio && esTextoConContenido(servicio.codigoServicio)
        ? servicio.codigoServicio
        : 'número ' + (indice + 1);
      errores.push('El servicio ' + nombre + ' tiene datos inválidos. Quítalo y agrégalo de nuevo desde el catálogo.');
    });

    const importesValidos = esImporteValido(orden.costoTotal) &&
      esImporteValido(orden.anticipoPagado) &&
      esImporteValido(orden.saldoPendiente);
    if (!importesValidos) {
      errores.push('El total, el anticipo y el saldo deben ser cantidades iguales o mayores a $0.00.');
    }

    if (hayServiciosInvalidos || !importesValidos) return;

    if (orden.esGarantia === true && servicios.some(function (servicio) { return aCentavos(servicio.costoManoObra) !== 0; })) {
      errores.push('En un reingreso por garantía la mano de obra debe ser $0.00.');
      return;
    }

    const recalculada = Cotizador.calcular(servicios.map(function (servicio) {
      return { costoManoObra: servicio.costoManoObra, costoRefaccionBase: servicio.costoRefaccion };
    }), { esGarantia: orden.esGarantia === true });

    if (aCentavos(recalculada.costoTotal) !== aCentavos(orden.costoTotal)) {
      errores.push('El total no coincide con los servicios cotizados. Vuelve a generar la cotización.');
      return;
    }

    const anticipo = Cotizador.validarAnticipo(recalculada, orden.anticipoPagado);
    if (!anticipo.valido) {
      errores.push(anticipo.mensaje);
    } else if (aCentavos(anticipo.saldoPendiente) !== aCentavos(orden.saldoPendiente)) {
      errores.push('El saldo pendiente no coincide con el total menos el anticipo.');
    }
  }

  // Ejecuta todas las validaciones y regresa TODOS los errores juntos,
  // para que el resumen del paso 6 los muestre de una vez. → { valida, errores }
  function validarRecepcion(orden, requiereFolio) {
    const errores = [];
    if (!orden || typeof orden !== 'object') {
      return { valida: false, errores: ['No hay datos de la orden.'] };
    }

    // Datos que arma Orden.crear(); si fallan, la orden se generó mal (no es error de captura).
    const generadaCorrectamente = (!requiereFolio || esTextoConContenido(orden.folioOrden)) &&
      typeof orden.esGarantia === 'boolean' &&
      orden.estatusReparacion === 'recibido' &&
      esNumero(orden.fechaRecepcion);
    if (!generadaCorrectamente) {
      errores.push('La orden no se generó correctamente. Cancela la recepción y vuelve a capturarla.');
    }

    validarCliente(orden, errores);
    if (!esTextoConContenido(orden.idTecnicoAsignado)) errores.push('Selecciona el técnico asignado.');
    if (TIPOS_RECEPCION.indexOf(orden.tipoRecepcion) === -1) {
      errores.push('Indica si la recepción es en taller o a domicilio.');
    }
    validarEquipo(orden.equipo, errores);

    const ubicacion = validarUbicacion(orden.tipoRecepcion, orden.geolocalizacionRecepcion);
    if (!ubicacion.valida) errores.push(ubicacion.mensaje);

    validarCotizacion(orden, errores);

    return { valida: errores.length === 0, errores: errores };
  }

  function validarBorrador(orden) {
    return validarRecepcion(orden, false);
  }

  function validarOrdenCompleta(orden) {
    return validarRecepcion(orden, true);
  }

  // RN-07: la recepción sincronizada es evidencia de auditoría y ya no se edita.
  function esRecepcionEditable(orden) {
    return Boolean(orden) && orden.estatusSync !== 'sincronizado';
  }

  return {
    validarEvidencia: validarEvidencia,
    determinarGarantia: determinarGarantia,
    validarUbicacion: validarUbicacion,
    validarBorrador: validarBorrador,
    validarOrdenCompleta: validarOrdenCompleta,
    esRecepcionEditable: esRecepcionEditable
  };
})();
