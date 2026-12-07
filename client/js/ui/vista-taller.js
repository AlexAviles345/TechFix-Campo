const VistaTaller = (function () {
  'use strict';

  // Panel de taller (#/taller): carga de trabajo, refacciones, tiempos y fallas
  // recurrentes. Los cálculos viven en Metricas (domain); aquí solo se arma el DOM.
  // Datos: historial de la API (Network First + FIFO en el SW) unido con
  // outbox_ordenes. Si la API no responde ni hay copia, solo órdenes locales.

  const LIMITE_HISTORIAL = 50;
  const TOP_FALLAS = 5;

  const ETIQUETAS_ESTATUS = {
    recibido: 'Recibidos',
    diagnostico: 'En diagnóstico',
    reparado: 'Reparados',
    entregado: 'Entregados'
  };
  const ESTATUS_SINGULAR = {
    recibido: 'Recibido',
    diagnostico: 'En diagnóstico',
    reparado: 'Reparado',
    entregado: 'Entregado'
  };
  const TIPOS_EQUIPO = {
    computo: 'Cómputo',
    telefonia: 'Telefonía',
    linea_blanca: 'Línea blanca',
    sin_tipo: 'Sin tipo'
  };
  const ESTADOS_SYNC = {
    pendiente: 'Pendiente',
    sincronizado: 'Sincronizada',
    rechazado: 'Rechazada'
  };

  let vista = null;
  let consulta = 0;

  function elemento(etiqueta, clase, texto) {
    const nodo = document.createElement(etiqueta);
    if (clase) nodo.className = clase;
    if (texto !== undefined && texto !== null) nodo.textContent = texto;
    return nodo;
  }

  function tipoEquipo(tipo) {
    return TIPOS_EQUIPO[tipo] || tipo || 'Sin tipo';
  }

  function horas(valor) {
    if (valor === null || valor === undefined) return 'Sin entregas';
    const texto = valor.toLocaleString('es-MX', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' h';
    if (valor < 48) return texto;
    const dias = (Math.round(valor / 24 * 10) / 10).toLocaleString('es-MX');
    return texto + ' (' + dias + ' días)';
  }

  // ---------- Datos ----------

  function indice(estatus) {
    return Estatus.LISTA.indexOf(estatus);
  }

  // Sin duplicar por folio. El estatus solo avanza (D-05), así que la copia más
  // avanzada es la más reciente: una local con un cambio aún sin sincronizar, o
  // la del servidor si otro teléfono ya la movió. Con empate gana el servidor.
  function unirOrdenes(remotas, locales) {
    const porFolio = Object.create(null);
    remotas.forEach(function (orden) {
      if (!orden || !orden.folioOrden) return;
      porFolio[orden.folioOrden] = Object.assign({}, orden, {
        estatusSync: orden.estatusSync || 'sincronizado'
      });
    });
    locales.forEach(function (orden) {
      if (!orden || !orden.folioOrden) return;
      const remota = porFolio[orden.folioOrden];
      if (remota && orden.estatusSync === 'rechazado') return;
      if (!remota || indice(orden.estatusReparacion) > indice(remota.estatusReparacion)) {
        porFolio[orden.folioOrden] = orden;
      }
    });
    return Object.keys(porFolio).map(function (folio) { return porFolio[folio]; })
      .sort(function (a, b) { return (Number(b.fechaRecepcion) || 0) - (Number(a.fechaRecepcion) || 0); });
  }

  function cargarDatos() {
    const remotas = ApiClient.obtenerHistorialOrdenes({ limite: LIMITE_HISTORIAL })
      .then(function (ordenes) {
        if (!Array.isArray(ordenes)) throw new Error('Historial inválido.');
        return { ok: true, ordenes: ordenes };
      })
      .catch(function () { return { ok: false, ordenes: [] }; });
    const locales = DBHelper.obtenerTodos(CONFIG.STORES.ORDENES)
      .then(function (ordenes) {
        if (!Array.isArray(ordenes)) throw new Error('Órdenes locales inválidas.');
        return { ok: true, ordenes: ordenes };
      })
      .catch(function () { return { ok: false, ordenes: [] }; });

    return Promise.all([remotas, locales]).then(function (resultados) {
      const api = resultados[0];
      return {
        apiDisponible: api.ok,
        localesDisponibles: resultados[1].ok,
        totalRemotas: api.ordenes.length,
        totalLocales: resultados[1].ordenes.length,
        ordenes: unirOrdenes(api.ordenes, resultados[1].ordenes)
      };
    });
  }

  // ---------- Render ----------

  // Barra con CSS: el ancho es el porcentaje respecto al máximo de la serie.
  function barra(etiqueta, valorTexto, proporcion, modificador) {
    const fila = elemento('li', 'taller__barra' + (modificador ? ' taller__barra--' + modificador : ''));
    const encabezado = elemento('div', 'taller__barra-texto');
    encabezado.append(elemento('span', '', etiqueta), elemento('strong', '', valorTexto));
    const pista = elemento('div', 'taller__barra-pista');
    const relleno = elemento('div', 'taller__barra-relleno');
    const porcentaje = Math.max(0, Math.min(100, Math.round(proporcion * 100)));
    relleno.style.width = porcentaje + '%';
    pista.setAttribute('aria-hidden', 'true');
    pista.append(relleno);
    fila.append(encabezado, pista);
    return fila;
  }

  function listaBarras(items, obtenerEtiqueta, obtenerValor, obtenerTexto, vacio) {
    if (items.length === 0) return elemento('p', 'taller__vacio', vacio);
    const maximo = Math.max.apply(null, items.map(obtenerValor)) || 1;
    const lista = elemento('ul', 'taller__barras');
    items.forEach(function (item) {
      lista.append(barra(obtenerEtiqueta(item), obtenerTexto(item), obtenerValor(item) / maximo));
    });
    return lista;
  }

  function seccion(titulo, descripcion, ancha) {
    const nodo = elemento('section', 'taller__seccion' + (ancha ? ' taller__seccion--ancha' : ''));
    nodo.append(elemento('h3', 'taller__subtitulo', titulo));
    if (descripcion) nodo.append(elemento('p', 'taller__nota', descripcion));
    return nodo;
  }

  function renderCarga(ordenes) {
    const carga = Metricas.cargaPorEstatus(ordenes);
    const rechazadas = ordenes.filter(function (orden) { return orden.estatusSync === 'rechazado'; }).length;
    const nodo = seccion('Carga de trabajo', carga.total + (carga.total === 1 ? ' orden' : ' órdenes') +
      ' en esta consulta' + (rechazadas > 0
        ? ' (sin contar ' + rechazadas + (rechazadas === 1 ? ' rechazada' : ' rechazadas') + ' por el servidor).'
        : '.'), true);
    const tarjetas = elemento('ul', 'taller__tarjetas');
    Estatus.LISTA.forEach(function (estatus) {
      const tarjeta = elemento('li', 'taller__tarjeta taller__tarjeta--' + estatus);
      tarjeta.append(
        elemento('span', 'taller__cifra', String(carga[estatus])),
        elemento('span', 'taller__etiqueta', ETIQUETAS_ESTATUS[estatus])
      );
      tarjetas.append(tarjeta);
    });
    const barras = elemento('ul', 'taller__barras');
    Estatus.LISTA.forEach(function (estatus) {
      barras.append(barra(ETIQUETAS_ESTATUS[estatus], String(carga[estatus]),
        carga.total === 0 ? 0 : carga[estatus] / carga.total, estatus));
    });
    nodo.append(tarjetas, barras);
    return nodo;
  }

  function renderRefacciones(ordenes) {
    const refacciones = Metricas.refaccionesRequeridas(ordenes);
    const nodo = seccion('Refacciones requeridas', 'Servicios con refacción en órdenes que aún no se entregan.');
    nodo.append(listaBarras(refacciones,
      function (r) { return r.descripcion; },
      function (r) { return r.cantidad; },
      function (r) { return r.cantidad + ' · ' + UI.moneda(r.costoRefaccionTotal); },
      'No hay refacciones pendientes.'));
    return nodo;
  }

  function renderTiempos(ordenes) {
    const tiempos = Metricas.tiempoPromedioAtencionHoras(ordenes);
    const nodo = seccion('Tiempo promedio de atención', 'De la recepción a la entrega, sobre ' +
      tiempos.entregadas + (tiempos.entregadas === 1 ? ' orden entregada.' : ' órdenes entregadas.'));
    const global = elemento('p', 'taller__destacado');
    global.append(elemento('span', 'taller__cifra', horas(tiempos.global)), elemento('span', 'taller__etiqueta', 'Promedio global'));
    const tipos = Object.keys(tiempos.porTipoEquipo).map(function (tipo) {
      return { tipo: tipo, horas: tiempos.porTipoEquipo[tipo] };
    }).sort(function (a, b) { return b.horas - a.horas; });
    nodo.append(global, listaBarras(tipos,
      function (t) { return tipoEquipo(t.tipo); },
      function (t) { return t.horas; },
      function (t) { return horas(t.horas); },
      'Aún no hay órdenes entregadas.'));
    return nodo;
  }

  function renderFallas(ordenes) {
    const fallas = Metricas.fallasRecurrentes(ordenes, TOP_FALLAS);
    const nodo = seccion('Fallas recurrentes', 'Los ' + TOP_FALLAS + ' servicios más cotizados y los tipos de equipo más frecuentes.', true);
    const columnas = elemento('div', 'taller__columnas');
    const servicios = elemento('div', '');
    servicios.append(
      elemento('h4', 'taller__subtitulo-menor', 'Servicios más cotizados'),
      listaBarras(fallas.servicios,
        function (s) { return s.descripcion; },
        function (s) { return s.cantidad; },
        function (s) { return String(s.cantidad); },
        'Sin servicios cotizados.')
    );
    const equipos = elemento('div', '');
    equipos.append(
      elemento('h4', 'taller__subtitulo-menor', 'Tipos de equipo'),
      listaBarras(fallas.tiposEquipo,
        function (t) { return tipoEquipo(t.tipoEquipo); },
        function (t) { return t.cantidad; },
        function (t) { return String(t.cantidad); },
        'Sin equipos registrados.')
    );
    columnas.append(servicios, equipos);
    nodo.append(columnas);
    return nodo;
  }

  function renderHistorial(ordenes) {
    const nodo = seccion('Historial de órdenes', null, true);
    if (ordenes.length === 0) {
      nodo.append(elemento('p', 'taller__vacio', 'Aún no hay órdenes.'));
      return nodo;
    }
    const contenedor = elemento('div', 'taller__historial');
    const tabla = elemento('table', 'taller__tabla');
    const encabezado = elemento('tr', '');
    ['Folio', 'Equipo', 'Estatus', 'Recepción', 'Sincronización'].forEach(function (titulo) {
      const celda = elemento('th', '', titulo);
      celda.scope = 'col';
      encabezado.append(celda);
    });
    const cabeza = elemento('thead', '');
    cabeza.append(encabezado);
    const cuerpo = elemento('tbody', '');
    ordenes.forEach(function (orden) {
      const fila = elemento('tr', '');
      const folio = elemento('td', '');
      const enlace = elemento('a', 'taller__folio', orden.folioOrden);
      enlace.href = '#/orden/' + encodeURIComponent(orden.folioOrden);
      folio.append(enlace);
      const equipo = orden.equipo || {};
      const descripcion = [equipo.marca, equipo.modelo].filter(Boolean).join(' ') || equipo.numeroSerie || 'Sin datos';
      const sync = orden.estatusSync;
      const insignia = elemento('span', 'estatus' + (ESTADOS_SYNC[sync] ? ' estatus--' + sync : ''),
        ESTADOS_SYNC[sync] || 'Desconocido');
      const celdaSync = elemento('td', '');
      celdaSync.append(insignia);
      fila.append(
        folio,
        elemento('td', '', descripcion + ' · ' + tipoEquipo(equipo.tipoEquipo)),
        elemento('td', '', ESTATUS_SINGULAR[orden.estatusReparacion] || orden.estatusReparacion || '—'),
        elemento('td', '', orden.fechaRecepcion == null ? '—' : UI.fecha(orden.fechaRecepcion)),
        celdaSync
      );
      cuerpo.append(fila);
    });
    tabla.append(cabeza, cuerpo);
    contenedor.append(tabla);
    nodo.append(contenedor);
    return nodo;
  }

  function renderizar(datos) {
    const avisos = [];
    if (!datos.apiDisponible) {
      avisos.push('Datos sin conexión: no se pudo obtener el historial del servidor.');
    } else if (!navigator.onLine) {
      avisos.push('Sin conexión: se muestran los datos de la última consulta guardada.');
    }
    if (!datos.localesDisponibles) avisos.push('No se pudieron leer las órdenes de este dispositivo.');
    vista.aviso.textContent = avisos.join(' ');
    vista.aviso.hidden = vista.aviso.textContent === '';
    if (!datos.apiDisponible && !datos.localesDisponibles) {
      vista.fuente.textContent = 'Sin datos disponibles';
      vista.cuerpo.replaceChildren(elemento('p', 'taller__vacio', 'No hay fuentes de datos disponibles. Pulsa Actualizar para reintentar.'));
      return;
    }
    vista.fuente.textContent = datos.ordenes.length + (datos.ordenes.length === 1 ? ' orden' : ' órdenes') +
      ' · ' + datos.totalRemotas + ' del servidor · ' + datos.totalLocales + ' en este dispositivo · actualizado ' +
      UI.fecha(Date.now()) + '. Historial limitado a las ' + LIMITE_HISTORIAL + ' órdenes más recientes del servidor.';
    vista.cuerpo.replaceChildren(
      renderCarga(datos.ordenes),
      renderRefacciones(datos.ordenes),
      renderTiempos(datos.ordenes),
      renderFallas(datos.ordenes),
      renderHistorial(datos.ordenes)
    );
  }

  function refrescar() {
    if (!vista) return Promise.resolve();
    const actual = ++consulta;
    vista.seccion.setAttribute('aria-busy', 'true');
    vista.actualizar.disabled = true;

    return cargarDatos()
      .then(function (datos) {
        if (actual === consulta && vista) renderizar(datos);
      })
      .catch(function () {
        if (actual === consulta && vista) {
          vista.aviso.textContent = 'No se pudo cargar el panel de taller.';
          vista.aviso.hidden = false;
        }
      })
      .finally(function () {
        if (actual === consulta && vista) {
          vista.seccion.removeAttribute('aria-busy');
          vista.actualizar.disabled = false;
        }
      });
  }

  function alVolverLaRed() {
    refrescar();
  }

  function montar(contenedor) {
    const seccionPanel = elemento('section', 'tarjeta taller');
    const encabezado = elemento('div', 'taller__encabezado');
    const titulo = elemento('h2', 'taller__titulo', 'Panel de taller');
    const actualizar = elemento('button', 'boton boton--secundario', 'Actualizar');
    actualizar.type = 'button';
    actualizar.addEventListener('click', refrescar);
    encabezado.append(titulo, actualizar);

    const fuente = elemento('p', 'taller__nota', 'Cargando panel…');
    fuente.setAttribute('role', 'status');
    const aviso = elemento('p', 'taller__aviso');
    aviso.setAttribute('role', 'alert');
    aviso.hidden = true;
    const cuerpo = elemento('div', 'taller__cuerpo');

    seccionPanel.append(encabezado, fuente, aviso, cuerpo);
    contenedor.replaceChildren(seccionPanel);
    vista = { seccion: seccionPanel, actualizar: actualizar, fuente: fuente, aviso: aviso, cuerpo: cuerpo };
    window.addEventListener('online', alVolverLaRed);
    return refrescar();
  }

  function desmontar() {
    consulta++;
    vista = null;
    window.removeEventListener('online', alVolverLaRed);
  }

  return { montar: montar, desmontar: desmontar, refrescar: refrescar };
})();
