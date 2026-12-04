const Router = (function () {
  'use strict';

  const rutas = [];
  let vistaActual = null;
  let iniciado = false;

  function segmentos(ruta) {
    return ruta.replace(/^#?\/?/, '').split('/').filter(Boolean);
  }

  function coincidir(patron, ruta) {
    const partesPatron = segmentos(patron);
    const partesRuta = segmentos(ruta);
    const params = {};

    if (partesPatron.length !== partesRuta.length) return null;

    for (let indice = 0; indice < partesPatron.length; indice += 1) {
      const partePatron = partesPatron[indice];
      const parteRuta = partesRuta[indice];
      if (partePatron.charAt(0) === ':') {
        try {
          params[partePatron.slice(1)] = decodeURIComponent(parteRuta);
        } catch (error) {
          return null;
        }
      } else if (partePatron !== parteRuta) {
        return null;
      }
    }

    return params;
  }

  function buscar(ruta) {
    for (let indice = 0; indice < rutas.length; indice += 1) {
      const params = coincidir(rutas[indice].patron, ruta);
      if (params) return { vista: rutas[indice].vista, params: params };
    }
    return null;
  }

  function actualizarNavegacion(ruta) {
    document.querySelectorAll('[data-ruta]').forEach(function (enlace) {
      const activa = ruta.indexOf(enlace.getAttribute('href')) === 0;
      if (activa) enlace.setAttribute('aria-current', 'page');
      else enlace.removeAttribute('aria-current');
    });
  }

  function mostrarPendiente(contenedor, ruta) {
    const seccion = document.createElement('section');
    const titulo = document.createElement('h2');
    const texto = document.createElement('p');
    seccion.className = 'tarjeta tarjeta--estado';
    seccion.setAttribute('data-ruta-pendiente', ruta);
    titulo.textContent = 'Módulo en integración';
    texto.textContent = 'La estructura base está lista. La vista de ' + ruta.replace('#/', '') + ' será entregada por su integrante responsable.';
    seccion.appendChild(titulo);
    seccion.appendChild(texto);
    contenedor.replaceChildren(seccion);
  }

  function renderizar() {
    const ruta = window.location.hash || '#/recepcion';
    const contenedor = document.getElementById('vista');
    const resultado = buscar(ruta);
    if (!contenedor) return;

    if (vistaActual && typeof vistaActual.desmontar === 'function') {
      vistaActual.desmontar();
    }
    vistaActual = null;
    actualizarNavegacion(ruta);

    if (!resultado || !resultado.vista || typeof resultado.vista.montar !== 'function') {
      mostrarPendiente(contenedor, ruta);
      return;
    }

    contenedor.replaceChildren();
    vistaActual = resultado.vista;
    resultado.vista.montar(contenedor, resultado.params);
  }

  function registrar(patron, vista) {
    const existente = rutas.find(function (ruta) { return ruta.patron === patron; });
    if (existente) existente.vista = vista;
    else rutas.push({ patron: patron, vista: vista });
  }

  function ir(ruta) {
    window.location.hash = ruta.charAt(0) === '#' ? ruta : '#' + ruta;
  }

  function iniciar() {
    if (iniciado) return;
    iniciado = true;
    window.addEventListener('hashchange', renderizar);
    if (!window.location.hash) {
      window.history.replaceState(null, '', '#/recepcion');
    }
    renderizar();
  }

  return {
    registrar: registrar,
    iniciar: iniciar,
    ir: ir
  };
})();
