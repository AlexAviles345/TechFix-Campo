const VistaOrden = (function () {
  'use strict';

  // Detalle de orden y cambio de estatus (#/orden/:folio).
  //
  // - Busca primero en IndexedDB; si no está, ApiClient.obtenerOrden (Network First).
  // - Los datos de recepción son SIEMPRE de solo lectura: no existe ningún control
  //   para editar fotos, serie, coordenadas ni cotización (RN-07).
  // - Cada avance de estatus es un movimiento NUEVO en bitacora_taller que se
  //   sincroniza por su cuenta (OutboxService.registrarCambioEstatus); nunca se
  //   edita la orden sincronizada.
  // - Estatus.validarTransicion decide si el avance procede (D-05 y RN-06).

  const ETIQUETAS_ESTATUS = {
    recibido: 'Recibido',
    diagnostico: 'En diagnóstico',
    reparado: 'Reparado',
    entregado: 'Entregado'
  };
  const ETIQUETAS_SYNC = {
    pendiente: 'Pendiente',
    sincronizado: 'Sincronizada',
    rechazado: 'Rechazada'
  };
  const TIPOS_EQUIPO = { computo: 'Cómputo', telefonia: 'Telefonía', linea_blanca: 'Línea blanca' };

  let vista = null;
  let generacion = 0;          // invalida cargas que terminan después de desmontar
  let folioActual = null;
  let orden = null;
  let desdeServidor = false;   // la orden no estaba en IndexedDB
  let movimientos = [];
  let tecnicos = [];
  let guardando = false;
  const cambiosPendientes = new Map();   // reintentos por folio con el mismo UUID y datos

  // ---------- Utilidades ----------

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

  function renglon(lista, termino, detalle) {
    lista.append(elemento('dt', '', termino), elemento('dd', '', detalle || '—'));
  }

  function etiquetaEstatus(estatus) {
    return ETIQUETAS_ESTATUS[estatus] || estatus || 'Sin estatus';
  }

  function insigniaSync(estatusSync) {
    const conocido = Object.prototype.hasOwnProperty.call(ETIQUETAS_SYNC, estatusSync);
    return elemento('span', conocido ? 'estatus estatus--' + estatusSync : 'estatus',
      conocido ? ETIQUETAS_SYNC[estatusSync] : 'Estado desconocido');
  }

  function nombreTecnico(id) {
    const tecnico = tecnicos.find(function (item) { return item.idTecnico === id; });
    return tecnico ? tecnico.nombre : id;
  }

  // UUID v4 para idMovimiento (idempotencia en la API). randomUUID solo existe en
  // contexto seguro; por http://<ip-de-la-red> se arma con getRandomValues.
  function generarIdMovimiento() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, function (byte) { return byte.toString(16).padStart(2, '0'); }).join('');
    return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
  }

  // ---------- Carga de datos ----------

  // Une el historial local (con su estatusSync) y el que trae la API; el local gana.
  function unirMovimientos(locales, delServidor) {
    const porId = {};
    (delServidor || []).forEach(function (movimiento) {
      porId[movimiento.idMovimiento] = Object.assign({ estatusSync: 'sincronizado' }, movimiento);
    });
    (locales || []).forEach(function (movimiento) { porId[movimiento.idMovimiento] = movimiento; });
    return Object.keys(porId).map(function (id) { return porId[id]; })
      .sort(function (a, b) { return a.fecha - b.fecha; });
  }

  function cargar() {
    const actual = ++generacion;
    const folio = folioActual;
    if (!orden) mostrarMensaje('Cargando orden…');

    return DBHelper.obtener(CONFIG.STORES.ORDENES, folio)
      .then(function (local) {
        if (local) return { orden: local, desdeServidor: false };
        // No está en este teléfono: Network First (sin red, la copia del historial en caché).
        return ApiClient.obtenerOrden(folio).then(function (remota) {
          return { orden: Object.assign({}, remota, { estatusSync: 'sincronizado', motivoRechazo: null,
            fechaSincronizacion: remota.fechaRegistroServidor || Date.now() }), desdeServidor: true };
        });
      })
      .then(function (resultado) {
        return DBHelper.obtenerPorIndice(CONFIG.STORES.BITACORA, 'por_folio', folio)
          .catch(function () { return []; })
          .then(function (locales) {
            resultado.movimientos = unirMovimientos(locales, resultado.orden.movimientos);
            return resultado;
          });
      })
      .then(function (resultado) {
        if (actual !== generacion || !vista) return;
        orden = resultado.orden;
        desdeServidor = resultado.desdeServidor;
        movimientos = resultado.movimientos;
        renderizar();
      })
      .catch(function (error) {
        if (actual !== generacion || !vista) return;
        orden = null;
        const sinRed = !navigator.onLine;
        mostrarMensaje(error && error.status === 404
          ? 'No existe la orden ' + folio + '.'
          : sinRed
            ? 'La orden ' + folio + ' no está guardada en este teléfono. Conéctate a internet para consultarla.'
            : 'No se pudo cargar la orden ' + folio + '. ' + (error && error.message ? error.message : ''));
      });
  }

  function cargarTecnicos() {
    if (tecnicos.length) return Promise.resolve();
    const actual = generacion;
    return ApiClient.obtenerTecnicos()
      .then(function (lista) {
        tecnicos = Array.isArray(lista) ? lista : [];
        if (actual === generacion && vista && orden) renderizar();
      })
      .catch(function () { /* sin técnicos se muestra el id; no bloquea la vista */ });
  }

  // ---------- Renderizado ----------

  function mostrarMensaje(texto) {
    if (!vista) return;
    vista.cuerpo.replaceChildren(elemento('p', 'orden__mensaje', texto));
  }

  function renderizar() {
    if (!vista || !orden) return;
    const borrador = vista.datos;
    vista.datos = null;
    vista.formulario = null;
    vista.titulo.textContent = 'Orden ' + orden.folioOrden;
    vista.cuerpo.replaceChildren(
      seccionEncabezado(),
      seccionEstatus(),
      seccionRecepcion(),
      seccionHistorial()
    );
    if (borrador && !guardando && !cambiosPendientes.has(folioActual) &&
        orden.estatusSync !== 'rechazado' && Estatus.siguiente(orden.estatusReparacion) === borrador.nuevoEstatus) {
      mostrarFormulario(borrador.nuevoEstatus, borrador);
    }
  }

  function seccionEncabezado() {
    const seccion = elemento('section', 'orden__encabezado');
    const linea = elemento('div', 'orden__insignias');
    linea.append(
      elemento('span', 'orden__estatus orden__estatus--' + orden.estatusReparacion, etiquetaEstatus(orden.estatusReparacion)),
      insigniaSync(orden.estatusSync)
    );
    seccion.append(linea);
    if (orden.estatusSync === 'rechazado' && orden.motivoRechazo) {
      seccion.append(elemento('p', 'bandeja__motivo', 'Motivo del rechazo: ' + orden.motivoRechazo));
    }
    if (desdeServidor) {
      seccion.append(elemento('p', 'orden__nota', 'Consultada en el servidor: esta orden no se capturó en este teléfono.'));
    }
    return seccion;
  }

  // ---------- Estatus y cambio de estatus ----------

  function seccionEstatus() {
    const seccion = elemento('section', 'orden__seccion');
    seccion.append(elemento('h3', 'orden__subtitulo', 'Estatus de reparación'));

    const pasos = elemento('ol', 'orden__flujo');
    const indiceActual = Estatus.LISTA.indexOf(orden.estatusReparacion);
    Estatus.LISTA.forEach(function (estatus, indice) {
      const paso = elemento('li', 'orden__flujo-paso', etiquetaEstatus(estatus));
      if (indice < indiceActual) paso.classList.add('orden__flujo-paso--hecho');
      if (indice === indiceActual) {
        paso.classList.add('orden__flujo-paso--actual');
        paso.setAttribute('aria-current', 'step');
      }
      pasos.append(paso);
    });
    seccion.append(pasos);

    const pendiente = cambiosPendientes.get(folioActual);
    if (pendiente) {
      seccion.append(elemento('p', 'orden__nota', 'Cambio a "' + etiquetaEstatus(pendiente.movimiento.estatusNuevo) +
        '" pendiente de guardarse en este teléfono. Se conservan el pago, la nota y el identificador para reintentar.'));
      const reintentar = boton(guardando ? 'Guardando cambio…' : 'Reintentar cambio', function () { return guardarCambio(pendiente); });
      reintentar.disabled = guardando;
      seccion.append(reintentar);
      return seccion;
    }

    const siguiente = Estatus.siguiente(orden.estatusReparacion);
    if (!siguiente) {
      seccion.append(elemento('p', 'orden__nota', 'Orden entregada. Ya no admite cambios de estatus.'));
      return seccion;
    }
    if (orden.estatusSync === 'rechazado') {
      // La API no conoce la orden: un movimiento sería rechazado (OutboxService lo marca así).
      seccion.append(elemento('p', 'orden__aviso',
        'La orden fue rechazada por el servidor; no se pueden registrar cambios de estatus.'));
      return seccion;
    }

    const formulario = elemento('div', 'orden__cambio');
    vista.formulario = formulario;
    const avanzar = boton('Avanzar a "' + etiquetaEstatus(siguiente) + '"', function () {
      mostrarFormulario(siguiente);
    });
    avanzar.disabled = guardando;
    formulario.append(avanzar);
    seccion.append(formulario);
    return seccion;
  }

  function mostrarFormulario(nuevoEstatus, borrador) {
    if (guardando || cambiosPendientes.has(folioActual) || !vista) return;
    const formulario = vista.formulario;
    const controles = [elemento('h4', 'orden__subtitulo', 'Cambiar a "' + etiquetaEstatus(nuevoEstatus) + '"')];
    const datos = {};

    if (nuevoEstatus === 'entregado') {
      // RN-06: liquidación + prueba funcional.
      const pago = elemento('input');
      pago.type = 'number';
      pago.min = '0';
      pago.step = '0.01';
      pago.inputMode = 'decimal';
      pago.value = Number(orden.saldoPendiente || 0).toFixed(2);   // prellenado con el saldo
      datos.pago = pago;

      const casillaPrueba = elemento('input');
      casillaPrueba.type = 'checkbox';
      casillaPrueba.id = 'orden-prueba-funcional';
      const etiquetaPrueba = elemento('label', 'orden__casilla');
      etiquetaPrueba.htmlFor = 'orden-prueba-funcional';
      etiquetaPrueba.append(casillaPrueba, document.createTextNode(' Prueba funcional realizada'));
      datos.prueba = casillaPrueba;

      const observaciones = elemento('textarea');
      observaciones.rows = 3;
      datos.observaciones = observaciones;

      controles.push(
        elemento('p', 'orden__nota', 'Saldo pendiente: ' + UI.moneda(orden.saldoPendiente)),
        campo('Pago recibido', 'orden-pago', pago),
        etiquetaPrueba,
        campo('Observaciones de la prueba funcional', 'orden-observaciones', observaciones)
      );
    }

    const nota = elemento('textarea');
    nota.rows = 2;
    datos.nota = nota;
    controles.push(campo('Nota (opcional)', 'orden-nota', nota));

    const error = elemento('p', 'orden__error');
    error.setAttribute('role', 'alert');
    error.hidden = true;
    datos.error = error;

    const acciones = elemento('div', 'orden__acciones');
    const confirmar = boton('Confirmar cambio', function () { return registrarCambio(nuevoEstatus, datos); });
    acciones.append(boton('Cancelar', function () { vista.datos = null; renderizar(); }, true), confirmar);
    controles.push(error, acciones);
    formulario.replaceChildren.apply(formulario, controles);
    if (borrador) {
      datos.nota.value = borrador.nota.value;
      if (datos.pago) {
        datos.pago.value = borrador.pago.value;
        datos.prueba.checked = borrador.prueba.checked;
        datos.observaciones.value = borrador.observaciones.value;
      }
    }
    datos.nuevoEstatus = nuevoEstatus;
    vista.datos = datos;
  }

  function construirMovimiento(nuevoEstatus, datos, ahora) {
    const entrega = nuevoEstatus === 'entregado';
    const pagoTexto = entrega ? datos.pago.value.trim() : '';
    return {
      idMovimiento: generarIdMovimiento(),
      folioOrden: orden.folioOrden,
      numeroSerie: orden.equipo ? orden.equipo.numeroSerie : null,
      estatusAnterior: orden.estatusReparacion,
      estatusNuevo: nuevoEstatus,
      fecha: ahora,
      idTecnico: orden.idTecnicoAsignado,
      pagoRecibido: pagoTexto === '' ? 0 : Number(pagoTexto),
      pruebaFuncional: entrega
        ? { confirmada: datos.prueba.checked === true, observaciones: datos.observaciones.value.trim(), fecha: ahora }
        : null,
      nota: datos.nota.value.trim(),
      origen: 'local',
      estatusSync: 'pendiente',
      motivoRechazo: null,
      fechaSincronizacion: null
    };
  }

  // La copia que vino de la API se guarda como 'sincronizado' para que
  // OutboxService.registrarCambioEstatus la encuentre en outbox_ordenes.
  function asegurarOrdenLocal(intento) {
    if (intento.desdeServidor) return DBHelper.incorporarOrdenServidor(intento.orden);
    return DBHelper.obtener(CONFIG.STORES.ORDENES, intento.movimiento.folioOrden).then(function (local) {
      if (!local) throw new Error('La orden no está guardada en este teléfono.');
      return local;
    });
  }

  function textoResultado(registro, nuevoEstatus, folio) {
    const destino = '"' + etiquetaEstatus(nuevoEstatus) + '"';
    if (registro.estatusSync === 'sincronizado') {
      return { texto: 'Orden ' + folio + ' actualizada a ' + destino + '.', tipo: 'exito' };
    }
    if (registro.estatusSync === 'rechazado') {
      return { texto: 'El servidor rechazó el cambio de la orden ' + folio + ' a ' + destino + '. Revisa el motivo en el historial.', tipo: 'error' };
    }
    return { texto: 'Cambio de la orden ' + folio + ' a ' + destino + ' guardado sin conexión; se enviará automáticamente.', tipo: 'aviso' };
  }

  function registrarCambio(nuevoEstatus, datos) {
    if (guardando || !orden) return Promise.resolve();
    const movimiento = construirMovimiento(nuevoEstatus, datos, Date.now());

    // D-05 y RN-06: si no procede, se muestra el motivo y NO se crea el movimiento.
    const validacion = Estatus.validarTransicion(orden, nuevoEstatus, movimiento);
    if (!validacion.valida) {
      datos.error.textContent = validacion.mensaje;
      datos.error.hidden = false;
      return Promise.resolve();
    }

    const intento = cambiosPendientes.get(movimiento.folioOrden) || {
      movimiento: movimiento, orden: JSON.parse(JSON.stringify(orden)), desdeServidor: desdeServidor
    };
    cambiosPendientes.set(movimiento.folioOrden, intento);
    return guardarCambio(intento);
  }

  function guardarCambio(intento) {
    if (guardando) return Promise.resolve();
    const movimiento = intento.movimiento;
    const folio = movimiento.folioOrden;
    guardando = true;
    if (vista) renderizar();
    UI.cargando('Guardando cambio de estatus…');

    return DBHelper.obtener(CONFIG.STORES.BITACORA, movimiento.idMovimiento)
      .then(function (existente) {
        if (existente) return { idMovimiento: existente.idMovimiento, estatusSync: existente.estatusSync };
        return asegurarOrdenLocal(intento).then(function (local) {
          const validacion = Estatus.validarTransicion(local, movimiento.estatusNuevo, movimiento);
          if (!validacion.valida) {
            const error = new Error('La orden cambió mientras se consultaba. ' + validacion.mensaje);
            error.codigo = 'TRANSICION_LOCAL_CAMBIO';
            throw error;
          }
          return OutboxService.registrarCambioEstatus(movimiento);
        });
      })
      .then(function (registro) {
        cambiosPendientes.delete(folio);
        const aviso = textoResultado(registro, movimiento.estatusNuevo, folio);
        UI.toast(aviso.texto, aviso.tipo);
      })
      .catch(function (error) {
        if (error && error.codigo === 'TRANSICION_LOCAL_CAMBIO') cambiosPendientes.delete(folio);
        UI.toast('No se pudo guardar el cambio de estatus de ' + folio + ': ' +
          (error && error.message ? error.message : 'error desconocido') + '.', 'error');
      })
      .finally(function () {
        guardando = false;
        UI.listo();
        if (!vista) return;
        if (folioActual === folio) return cargar();
        renderizar();   // otro folio: conserva el formulario y sus datos
      });
  }

  // ---------- Datos de recepción (solo lectura) ----------

  function describirUbicacion(geo) {
    if (!geo) return 'No aplica (recepción en taller)';
    if (geo.metodo === 'manual') {
      const ref = geo.referenciaManual || {};
      return 'Dirección manual (Plan B): ' + [ref.calle, ref.colonia, ref.referencia].filter(Boolean).join(', ');
    }
    let texto = 'GPS ' + geo.latitud + ', ' + geo.longitud;
    if (geo.precisionMetros !== null && geo.precisionMetros !== undefined) texto += ' (± ' + Math.round(geo.precisionMetros) + ' m)';
    if (geo.distanciaDomicilioMetros !== null && geo.distanciaDomicilioMetros !== undefined) {
      texto += ' · a ' + geo.distanciaDomicilioMetros + ' m del domicilio';
    }
    if (geo.alerta) texto += ' · Ubicación discrepante. Nota: ' + (geo.notaAclaratoria || '—');
    return texto;
  }

  function seccionRecepcion() {
    const seccion = elemento('section', 'orden__seccion');
    seccion.append(elemento('h3', 'orden__subtitulo', 'Datos de recepción'));

    if (!ReglasNegocio.esRecepcionEditable(orden)) {
      seccion.append(elemento('p', 'orden__bloqueo', 'Datos de recepción bloqueados (RN-07): la orden ya se sincronizó ' +
        'y es evidencia de auditoría. Los cambios de estatus se registran como movimientos nuevos.'));
    }

    const equipo = orden.equipo || {};
    const cliente = orden.cliente || {};
    const datos = elemento('dl', 'orden__datos');
    renglon(datos, 'Cliente', [cliente.nombreCompleto, cliente.telefono].filter(Boolean).join(' · ') || orden.idCliente);
    renglon(datos, 'Dirección', cliente.direccion);
    renglon(datos, 'Técnico', nombreTecnico(orden.idTecnicoAsignado));
    renglon(datos, 'Recepción', (orden.tipoRecepcion === 'domicilio' ? 'A domicilio' : 'En taller') +
      ' · ' + UI.fecha(orden.fechaRecepcion));
    renglon(datos, 'Equipo', [TIPOS_EQUIPO[equipo.tipoEquipo] || equipo.tipoEquipo, equipo.marca, equipo.modelo]
      .filter(Boolean).join(' · '));
    renglon(datos, 'Número de serie', equipo.numeroSerie);
    renglon(datos, 'Falla reportada', equipo.fallaReportada);
    renglon(datos, 'Accesorios', equipo.accesoriosRecibidos && equipo.accesoriosRecibidos.length
      ? equipo.accesoriosRecibidos.join(', ') : 'Ninguno');
    renglon(datos, 'Condición estética', equipo.condicionEstetica);
    renglon(datos, 'Garantía', orden.esGarantia
      ? 'Reingreso por garantía (orden ' + orden.folioGarantiaOrigen + ')' : 'No aplica');
    renglon(datos, 'Ubicación', orden.tipoRecepcion === 'domicilio'
      ? describirUbicacion(orden.geolocalizacionRecepcion) : 'No aplica (recepción en taller)');
    if (orden.fechaEntrega) renglon(datos, 'Entregada', UI.fecha(orden.fechaEntrega));
    if (orden.pruebaFuncional) {
      renglon(datos, 'Prueba funcional', (orden.pruebaFuncional.confirmada ? 'Realizada' : 'No confirmada') +
        (orden.pruebaFuncional.observaciones ? ' · ' + orden.pruebaFuncional.observaciones : ''));
    }

    const fotos = elemento('div', 'orden__fotos');
    (equipo.fotosEvidenciaBase64 || []).forEach(function (foto, indice) {
      const imagen = elemento('img', 'evidencia__miniatura');
      imagen.src = foto;
      imagen.alt = ['Foto frontal', 'Foto trasera', 'Foto de detalle de daño'][indice] || 'Foto de evidencia';
      fotos.append(imagen);
    });

    seccion.append(datos, fotos, tablaCotizacion());
    return seccion;
  }

  function tablaCotizacion() {
    const contenedor = elemento('div', 'orden__cotizacion');
    const tabla = elemento('table', 'orden__tabla');
    const cabecera = elemento('thead');
    const encabezado = elemento('tr');
    ['Servicio', 'Mano de obra', 'Refacción'].forEach(function (titulo) {
      const th = elemento('th', '', titulo);
      th.scope = 'col';
      encabezado.append(th);
    });
    cabecera.append(encabezado);
    const cuerpo = elemento('tbody');
    (orden.serviciosCotizados || []).forEach(function (servicio) {
      const fila = elemento('tr');
      fila.append(
        elemento('td', '', servicio.descripcion),
        elemento('td', '', UI.moneda(servicio.costoManoObra)),
        elemento('td', '', UI.moneda(servicio.costoRefaccion))
      );
      cuerpo.append(fila);
    });
    tabla.append(cabecera, cuerpo);

    const totales = elemento('dl', 'orden__datos orden__totales');
    renglon(totales, 'Total', UI.moneda(orden.costoTotal));
    renglon(totales, 'Anticipo', UI.moneda(orden.anticipoPagado));
    renglon(totales, 'Saldo pendiente', UI.moneda(orden.saldoPendiente));
    contenedor.append(elemento('h4', 'orden__subtitulo', 'Cotización'), tabla, totales);
    return contenedor;
  }

  // ---------- Historial de movimientos ----------

  function seccionHistorial() {
    const seccion = elemento('section', 'orden__seccion');
    seccion.append(elemento('h3', 'orden__subtitulo', 'Historial de movimientos'));
    if (movimientos.length === 0) {
      seccion.append(elemento('p', 'orden__nota', 'Sin cambios de estatus registrados.'));
      return seccion;
    }

    const lista = elemento('ol', 'orden__historial');
    movimientos.forEach(function (movimiento) {
      const fila = elemento('li', 'bandeja__fila');
      const encabezado = elemento('div', 'bandeja__fila-encabezado');
      encabezado.append(
        elemento('strong', '', etiquetaEstatus(movimiento.estatusAnterior) + ' → ' + etiquetaEstatus(movimiento.estatusNuevo)),
        insigniaSync(movimiento.estatusSync)
      );
      const detalles = elemento('div', 'bandeja__detalles');
      detalles.append(elemento('span', '', UI.fecha(movimiento.fecha)));
      if (movimiento.pagoRecibido) detalles.append(elemento('span', '', 'Pago ' + UI.moneda(movimiento.pagoRecibido)));
      if (movimiento.pruebaFuncional && movimiento.pruebaFuncional.confirmada) {
        detalles.append(elemento('span', '', 'Prueba funcional realizada' +
          (movimiento.pruebaFuncional.observaciones ? ': ' + movimiento.pruebaFuncional.observaciones : '')));
      }
      if (movimiento.nota) detalles.append(elemento('span', '', movimiento.nota));
      fila.append(encabezado, detalles);
      if (movimiento.estatusSync === 'rechazado' && movimiento.motivoRechazo) {
        fila.append(elemento('p', 'bandeja__motivo', movimiento.motivoRechazo));
      }
      lista.append(fila);
    });
    seccion.append(lista);
    return seccion;
  }

  // ---------- Ciclo de vida (Router) ----------

  function montar(contenedor, params) {
    desmontar();
    folioActual = params && params.folio;
    const seccion = elemento('section', 'tarjeta orden');
    const enlace = elemento('a', 'orden__volver', '← Volver a la bandeja');
    enlace.href = '#/bandeja';
    const titulo = elemento('h2', 'orden__titulo', 'Orden ' + (folioActual || ''));
    const cuerpo = elemento('div', 'orden__cuerpo');
    cuerpo.setAttribute('aria-live', 'polite');
    seccion.append(enlace, titulo, cuerpo);
    contenedor.replaceChildren(seccion);
    vista = { titulo: titulo, cuerpo: cuerpo, formulario: null, datos: null };

    if (!folioActual) {
      mostrarMensaje('Falta el folio de la orden.');
      return Promise.resolve();
    }
    return cargar().then(cargarTecnicos);
  }

  function desmontar() {
    generacion++;
    vista = null;
    orden = null;
    movimientos = [];
    desdeServidor = false;
  }

  return { montar: montar, desmontar: desmontar,
    refrescar: function () { return vista && !guardando ? cargar() : Promise.resolve(); } };
})();
