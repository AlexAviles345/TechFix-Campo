const VistaBandeja = (function () {
  'use strict';

  const estados = {
    pendiente: ['Pendiente', 'pendientes'],
    sincronizado: ['Sincronizada', 'sincronizadas'],
    rechazado: ['Rechazada', 'rechazadas']
  };
  let vista = null;
  let consulta = 0;

  function elemento(etiqueta, clase, texto = '') {
    const nodo = document.createElement(etiqueta);
    nodo.className = clase;
    nodo.textContent = texto;
    return nodo;
  }

  function crearFila(orden) {
    const fila = elemento('li', 'bandeja__fila');
    const enlace = elemento('a', 'bandeja__folio', orden.folioOrden);
    enlace.href = '#/orden/' + encodeURIComponent(orden.folioOrden);

    const estado = orden.estatusSync;
    const conocido = Object.hasOwn(estados, estado);
    const etiqueta = conocido
      ? elemento('span', 'estatus estatus--' + estado, estados[estado][0])
      : elemento('span', 'estatus', 'Estado desconocido');
    const encabezado = elemento('div', 'bandeja__fila-encabezado');
    encabezado.append(enlace, etiqueta);

    const cliente = orden.cliente?.nombreCompleto || orden.idCliente || 'Cliente sin registrar';
    const equipo = [orden.equipo?.marca, orden.equipo?.modelo].filter(Boolean).join(' ')
      || orden.equipo?.numeroSerie || 'Equipo sin registrar';
    const detalles = elemento('div', 'bandeja__detalles');
    detalles.append(
      elemento('span', '', cliente),
      elemento('span', '', equipo),
      elemento('span', '', orden.fechaRecepcion == null ? 'Fecha no disponible' : UI.fecha(orden.fechaRecepcion))
    );

    fila.append(encabezado, detalles);
    if (estado === 'rechazado' && orden.motivoRechazo) {
      fila.append(elemento('p', 'bandeja__motivo', orden.motivoRechazo));
    }
    return fila;
  }

  function crearFilaMovimiento(movimiento) {
    const fila = elemento('li', 'bandeja__fila');
    const enlace = elemento('a', 'bandeja__folio', movimiento.folioOrden);
    enlace.href = '#/orden/' + encodeURIComponent(movimiento.folioOrden);
    const estado = movimiento.estatusSync;
    const encabezado = elemento('div', 'bandeja__fila-encabezado');
    encabezado.append(enlace, elemento('span', 'estatus estatus--' + estado,
      estado === 'pendiente' ? 'Pendiente' : 'Rechazado'));

    const detalles = elemento('div', 'bandeja__detalles');
    detalles.append(
      elemento('span', '', movimiento.estatusAnterior + ' → ' + movimiento.estatusNuevo),
      elemento('span', '', UI.fecha(movimiento.fecha))
    );
    fila.append(encabezado, detalles);
    if (estado === 'rechazado' && movimiento.motivoRechazo) {
      fila.append(elemento('p', 'bandeja__motivo', movimiento.motivoRechazo));
    }
    return fila;
  }

  function renderizar({ ordenes, movimientos }) {
    const totales = { pendiente: 0, sincronizado: 0, rechazado: 0 };
    for (const orden of ordenes) {
      if (Object.hasOwn(totales, orden.estatusSync)) totales[orden.estatusSync]++;
    }
    const resumen = Object.entries(totales).map(function ([estado, total]) {
      const texto = total === 1 ? estados[estado][0].toLowerCase() : estados[estado][1];
      return total + ' ' + texto;
    }).join(' · ');

    vista.resumen.textContent = resumen;
    vista.lista.replaceChildren(...ordenes.map(crearFila));
    vista.listaMovimientos.replaceChildren(...movimientos.map(crearFilaMovimiento));
    vista.seccionMovimientos.hidden = movimientos.length === 0;
    vista.mensaje.textContent = ordenes.length || movimientos.length ? '' : 'Aún no hay órdenes en la bandeja.';
  }

  function refrescar() {
    if (!vista) return Promise.resolve();
    const actual = ++consulta;
    vista.seccion.setAttribute('aria-busy', 'true');

    return OutboxService.obtenerBandeja()
      .then(function (bandeja) {
        if (actual === consulta) renderizar(bandeja);
      })
      .catch(function () {
        if (actual === consulta) vista.mensaje.textContent = 'No se pudo cargar la bandeja de salida.';
      })
      .finally(function () {
        if (actual === consulta) vista.seccion.removeAttribute('aria-busy');
      });
  }

  function montar(contenedor) {
    const seccion = elemento('section', 'tarjeta bandeja');
    const titulo = elemento('h2', 'bandeja__titulo', 'Bandeja de salida');
    const resumen = elemento('p', 'bandeja__resumen');
    const mensaje = elemento('p', 'bandeja__mensaje', 'Cargando bandeja…');
    const lista = elemento('ul', 'bandeja__lista');
    const seccionMovimientos = elemento('section', '');
    const listaMovimientos = elemento('ul', 'bandeja__lista');
    seccionMovimientos.hidden = true;
    seccionMovimientos.append(elemento('h3', '', 'Cambios de estatus'), listaMovimientos);
    resumen.setAttribute('role', 'status');
    mensaje.setAttribute('role', 'status');
    seccion.append(titulo, resumen, lista, seccionMovimientos, mensaje);
    contenedor.replaceChildren(seccion);
    vista = { seccion, resumen, mensaje, lista, seccionMovimientos, listaMovimientos };
    return refrescar();
  }

  function desmontar() {
    consulta++;
    vista = null;
  }

  return { montar, desmontar, refrescar };
})();
