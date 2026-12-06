const Cotizador = (function () {
  'use strict';

  // Funciones puras (sin DOM, IndexedDB ni fetch): reciben datos y regresan resultados.
  // Todo se calcula en centavos enteros y se regresa en pesos (D-07): así
  // 0.1 + 0.2 no produce 0.30000000000000004 en un total.
  // Las tarifas siempre salen del catálogo; no existe forma de editarlas (RN-05).

  function aCentavos(pesos) {
    return Math.round(Number(pesos) * 100);
  }

  function aPesos(centavos) {
    return centavos / 100;
  }

  function formatearMoneda(pesos) {
    return pesos.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
  }

  // serviciosSeleccionados: objetos completos de catalogo_servicios.
  // opciones.esGarantia (RN-04 / D-03): mano de obra en $0.00 y refacciones normales.
  function calcular(serviciosSeleccionados, opciones) {
    const esGarantia = Boolean(opciones && opciones.esGarantia);
    const servicios = serviciosSeleccionados || [];
    let manoObraCentavos = 0;
    let refaccionesCentavos = 0;

    const serviciosCotizados = servicios.map(function (servicio) {
      const manoObra = esGarantia ? 0 : aCentavos(servicio.costoManoObra);
      const refaccion = aCentavos(servicio.costoRefaccionBase);
      manoObraCentavos += manoObra;
      refaccionesCentavos += refaccion;

      // Copia de precios al momento de cotizar (modelo-de-datos › OrdenServicio).
      return {
        codigoServicio: servicio.codigoServicio,
        descripcion: servicio.descripcion,
        costoManoObra: aPesos(manoObra),
        costoRefaccion: aPesos(refaccion),
        tiempoEstimadoHoras: servicio.tiempoEstimadoHoras,
        aplicaGarantia: servicio.aplicaGarantia
      };
    });

    const totalCentavos = manoObraCentavos + refaccionesCentavos;
    // RN-05: el anticipo aplica solo si el total es MAYOR al umbral (1500 exactos no lo requiere).
    const requiereAnticipo = !esGarantia && totalCentavos > aCentavos(CONFIG.REGLAS.ANTICIPO_UMBRAL);
    // Misma fórmula que valida la API (ordenes.service.js): hacia arriba, al centavo.
    const anticipoMinimoCentavos = requiereAnticipo
      ? Math.ceil(totalCentavos * CONFIG.REGLAS.ANTICIPO_PORCENTAJE)
      : 0;

    return {
      serviciosCotizados: serviciosCotizados,
      subtotalManoObra: aPesos(manoObraCentavos),
      subtotalRefacciones: aPesos(refaccionesCentavos),
      costoTotal: aPesos(totalCentavos),
      requiereAnticipo: requiereAnticipo,
      anticipoMinimo: aPesos(anticipoMinimoCentavos)
    };
  }

  // anticipoPagado vacío (null, undefined o '') cuenta como $0.00.
  // → { valido, mensaje, saldoPendiente }
  function validarAnticipo(cotizacion, anticipoPagado) {
    const totalCentavos = aCentavos(cotizacion.costoTotal);
    const minimoCentavos = aCentavos(cotizacion.anticipoMinimo);
    const vacio = anticipoPagado === null || anticipoPagado === undefined || anticipoPagado === '';
    const anticipo = vacio ? 0 : Number(anticipoPagado);

    if (!Number.isFinite(anticipo) || anticipo < 0) {
      return {
        valido: false,
        mensaje: 'El anticipo debe ser una cantidad igual o mayor a $0.00.',
        saldoPendiente: aPesos(totalCentavos)
      };
    }

    const anticipoCentavos = aCentavos(anticipo);

    if (anticipoCentavos > totalCentavos) {
      return {
        valido: false,
        mensaje: 'El anticipo no puede ser mayor al costo total (' + formatearMoneda(aPesos(totalCentavos)) + ').',
        saldoPendiente: aPesos(totalCentavos)
      };
    }

    const saldoPendiente = aPesos(totalCentavos - anticipoCentavos);

    if (cotizacion.requiereAnticipo && anticipoCentavos < minimoCentavos) {
      return {
        valido: false,
        mensaje: 'El anticipo mínimo es ' + formatearMoneda(aPesos(minimoCentavos)) +
          ' (' + Math.round(CONFIG.REGLAS.ANTICIPO_PORCENTAJE * 100) + ' % de ' +
          formatearMoneda(aPesos(totalCentavos)) + ').',
        saldoPendiente: saldoPendiente
      };
    }

    return { valido: true, mensaje: '', saldoPendiente: saldoPendiente };
  }

  return {
    calcular: calcular,
    validarAnticipo: validarAnticipo
  };
})();
