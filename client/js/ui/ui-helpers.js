const UI = (function () {
  'use strict';

  const TIPOS_TOAST = ['info', 'exito', 'error', 'aviso'];
  const formatoMoneda = new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN'
  });

  function obtenerContenedorToasts() {
    return document.getElementById('toasts');
  }

  function toast(mensaje, tipo) {
    const contenedor = obtenerContenedorToasts();
    if (!contenedor) return;

    const tipoSeguro = TIPOS_TOAST.indexOf(tipo) === -1 ? 'info' : tipo;
    const elemento = document.createElement('div');
    elemento.className = 'toast toast--' + tipoSeguro;
    elemento.setAttribute('role', tipoSeguro === 'error' ? 'alert' : 'status');
    elemento.textContent = String(mensaje);
    contenedor.appendChild(elemento);

    window.setTimeout(function () {
      if (elemento.parentNode) elemento.parentNode.removeChild(elemento);
    }, 4500);
  }

  function cargando(texto) {
    const indicador = document.getElementById('indicador-carga');
    const mensaje = document.getElementById('indicador-carga-texto');
    const vista = document.getElementById('vista');
    if (mensaje) mensaje.textContent = texto || 'Cargando…';
    if (indicador) indicador.hidden = false;
    if (vista) vista.setAttribute('aria-busy', 'true');
  }

  function listo() {
    const indicador = document.getElementById('indicador-carga');
    const vista = document.getElementById('vista');
    if (indicador) indicador.hidden = true;
    if (vista) vista.removeAttribute('aria-busy');
  }

  function moneda(numero) {
    const valor = Number(numero);
    return formatoMoneda.format(Number.isFinite(valor) ? valor : 0);
  }

  function fecha(ms) {
    const valor = Number(ms);
    if (!Number.isFinite(valor)) return 'Fecha no disponible';
    return new Date(valor).toLocaleString('es-MX');
  }

  return {
    toast: toast,
    cargando: cargando,
    listo: listo,
    moneda: moneda,
    fecha: fecha
  };
})();
