const Orden = (function () {
  'use strict';

  // Funciones de dominio: arman la OrdenServicio de modelo-de-datos.md.
  // No guardan nada; quien persiste es OutboxService.registrarOrden().

  function dosDigitos(numero) {
    return String(numero).padStart(2, '0');
  }

  // 4 caracteres aleatorios en mayúsculas. randomUUID solo existe en contexto
  // seguro (https o localhost); al probar en el teléfono por http://<ip-de-la-red>
  // se usa getRandomValues, que existe en cualquier contexto.
  function sufijoAleatorio() {
    if (crypto.randomUUID) {
      return crypto.randomUUID().slice(0, 4).toUpperCase();
    }
    const bytes = crypto.getRandomValues(new Uint8Array(2));
    return Array.from(bytes, function (byte) {
      return byte.toString(16).padStart(2, '0');
    }).join('').toUpperCase();
  }

  // 'TFC-' + AAMMDD + '-' + HHMM + '-' + 4 caracteres → 'TFC-261203-1432-A7K2'.
  // Hora local del teléfono: es el folio que se le dicta al cliente.
  // Único sin red gracias al sufijo aleatorio.
  function generarFolio(ahoraMs) {
    const fecha = new Date(ahoraMs === undefined ? Date.now() : ahoraMs);
    return 'TFC-' +
      dosDigitos(fecha.getFullYear() % 100) +
      dosDigitos(fecha.getMonth() + 1) +
      dosDigitos(fecha.getDate()) + '-' +
      dosDigitos(fecha.getHours()) +
      dosDigitos(fecha.getMinutes()) + '-' +
      sufijoAleatorio();
  }

  function copiar(valor) {
    return valor === undefined || valor === null ? null : JSON.parse(JSON.stringify(valor));
  }

  // datosAsistente (estado en memoria del asistente de recepción):
  // {
  //   cliente,                    // Cliente completo (frecuente o nuevo 'CLI-...')
  //   idTecnicoAsignado,
  //   tipoRecepcion,              // 'taller' | 'domicilio'
  //   equipo,                     // Equipo con fotosEvidenciaBase64
  //   garantia,                   // resultado de ReglasNegocio.determinarGarantia → { esGarantia, folioOrigen }
  //   servicios,                  // objetos completos de catalogo_servicios
  //   anticipoPagado,             // número; vacío = 0
  //   geolocalizacionRecepcion,   // de PasoUbicacion; se ignora si es 'taller'
  //   ahoraMs                     // opcional (pruebas); por defecto Date.now()
  // }
  // La cotización se recalcula aquí desde el catálogo: nunca se confía en totales capturados.
  // El resumen usa un borrador sin folio; crear() valida antes de asignarlo.
  function preparar(datosAsistente) {
    const datos = datosAsistente || {};
    const ahoraMs = datos.ahoraMs === undefined ? Date.now() : datos.ahoraMs;
    const esGarantia = Boolean(datos.garantia && datos.garantia.esGarantia);
    const cotizacion = Cotizador.calcular(datos.servicios, { esGarantia: esGarantia });
    const cliente = copiar(datos.cliente);

    const vacio = datos.anticipoPagado === null || datos.anticipoPagado === undefined || datos.anticipoPagado === '';
    const anticipoPagado = vacio ? 0 : Number(datos.anticipoPagado);
    const saldoCentavos = Math.round(cotizacion.costoTotal * 100) - Math.round(anticipoPagado * 100);

    return {
      folioOrden: null,
      idCliente: cliente ? cliente.idCliente : null,
      cliente: cliente,
      idTecnicoAsignado: datos.idTecnicoAsignado || null,
      tipoRecepcion: datos.tipoRecepcion || null,
      equipo: copiar(datos.equipo),
      esGarantia: esGarantia,
      folioGarantiaOrigen: esGarantia ? (datos.garantia.folioOrigen || null) : null,
      serviciosCotizados: cotizacion.serviciosCotizados,
      costoTotal: cotizacion.costoTotal,
      anticipoPagado: anticipoPagado,
      saldoPendiente: saldoCentavos / 100,
      estatusReparacion: 'recibido',
      geolocalizacionRecepcion: datos.tipoRecepcion === 'domicilio'
        ? copiar(datos.geolocalizacionRecepcion)
        : null,
      pruebaFuncional: null,
      fechaRecepcion: ahoraMs,
      fechaEntrega: null,
      estatusSync: 'pendiente',
      motivoRechazo: null,
      fechaSincronizacion: null
    };
  }

  function crear(datosAsistente) {
    const orden = preparar(datosAsistente);
    const validacion = ReglasNegocio.validarBorrador(orden);
    if (!validacion.valida) {
      const error = new Error(validacion.errores.join(' '));
      error.codigo = 'RECEPCION_INVALIDA';
      error.errores = validacion.errores;
      throw error;
    }
    orden.folioOrden = generarFolio(orden.fechaRecepcion);
    return orden;
  }

  return {
    generarFolio: generarFolio,
    preparar: preparar,
    crear: crear
  };
})();
