const Estatus = (function () {
  'use strict';

  // Funciones puras del flujo de reparación (D-05): recibido → diagnostico →
  // reparado → entregado, sin saltos ni retrocesos. Cada avance se registra
  // como un movimiento nuevo (RN-07); aquí solo se decide si está permitido.

  const LISTA = Object.freeze(['recibido', 'diagnostico', 'reparado', 'entregado']);

  const ETIQUETAS = {
    recibido: 'Recibido',
    diagnostico: 'En diagnóstico',
    reparado: 'Reparado',
    entregado: 'Entregado'
  };

  function aCentavos(pesos) {
    return Math.round(Number(pesos) * 100);
  }

  function formatearMoneda(pesos) {
    return pesos.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
  }

  // null si el estatus es el último o no existe.
  function siguiente(estatusActual) {
    const indice = LISTA.indexOf(estatusActual);
    return indice === -1 || indice === LISTA.length - 1 ? null : LISTA[indice + 1];
  }

  // datos: { pagoRecibido, pruebaFuncional: { confirmada, observaciones } }
  // pagoRecibido vacío cuenta como $0.00. → { valida, mensaje }
  function validarTransicion(orden, nuevoEstatus, datos) {
    const extra = datos || {};
    const actual = orden && orden.estatusReparacion;

    if (LISTA.indexOf(actual) === -1) {
      return { valida: false, mensaje: 'La orden no tiene un estatus de reparación válido.' };
    }
    if (actual === 'entregado') {
      return { valida: false, mensaje: 'La orden ya fue entregada; no admite más cambios de estatus.' };
    }

    const permitido = siguiente(actual);
    if (nuevoEstatus !== permitido) {
      return {
        valida: false,
        mensaje: 'Desde "' + ETIQUETAS[actual] + '" solo se puede avanzar a "' + ETIQUETAS[permitido] + '".'
      };
    }

    const vacio = extra.pagoRecibido === null || extra.pagoRecibido === undefined || extra.pagoRecibido === '';
    const pago = vacio ? 0 : Number(extra.pagoRecibido);
    if (!Number.isFinite(pago) || pago < 0) {
      return { valida: false, mensaje: 'El pago recibido debe ser una cantidad igual o mayor a $0.00.' };
    }

    const saldoCentavos = aCentavos(orden.saldoPendiente);
    const pagoCentavos = aCentavos(pago);
    if (pagoCentavos > saldoCentavos) {
      return {
        valida: false,
        mensaje: 'El pago recibido no puede superar el saldo pendiente (' + formatearMoneda(saldoCentavos / 100) + ').'
      };
    }

    // RN-06: solo se entrega liquidado y con la prueba funcional confirmada.
    if (nuevoEstatus === 'entregado') {
      const motivos = [];
      const restante = saldoCentavos - pagoCentavos;
      if (restante !== 0) {
        motivos.push('Falta liquidar ' + formatearMoneda(restante / 100) + ' del saldo pendiente.');
      }
      if (!extra.pruebaFuncional || extra.pruebaFuncional.confirmada !== true) {
        motivos.push('Confirma que se realizó la prueba funcional del equipo.');
      }
      if (motivos.length > 0) {
        return { valida: false, mensaje: 'No se puede entregar: ' + motivos.join(' ') };
      }
    }

    return { valida: true, mensaje: '' };
  }

  return {
    LISTA: LISTA,
    siguiente: siguiente,
    validarTransicion: validarTransicion
  };
})();
