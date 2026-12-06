const PasoEvidencia = (function () {
  'use strict';

  // Paso 3 del asistente (RN-01 / RN-02). Lo monta VistaRecepcion (I4).
  // Nunca toca la cámara al montar: primero la tarjeta de pre-permiso.
  // Las fotos siguen el orden fijo de D-09: [0] frontal, [1] trasera, [2] detalle de daño.

  const CASILLAS = ['Frontal', 'Trasera', 'Detalle de daño'];
  const TEXTO_PRE_PERMISO = 'Tomaremos de 1 a 3 fotos del equipo (frente, reverso y detalle de daños) ' +
    'para dejar constancia de su estado físico al recibirlo. Esto protege al cliente y al taller ante ' +
    'reclamos por golpes o piezas faltantes. Las fotos se guardan en este teléfono y se envían solo al ' +
    'sistema del taller.';
  const TEXTO_PERMISO_DENEGADO = 'El permiso de cámara está bloqueado y el navegador no deja volver a ' +
    'pedirlo desde la app. Para activarlo: toca el ícono junto a la dirección (candado o "aA") → ' +
    'Permisos o Ajustes del sitio → Cámara → Permitir, y vuelve a cargar la página. Si usas la app ' +
    'instalada, actívalo en los Ajustes del teléfono para el navegador o la app.';

  let vista = null;
  let fotos = [];
  let objetivo = 0;
  let aceptoPrePermiso = false;
  let alCambiar = function () {};
  let generacion = 0;   // invalida promesas que terminan después de desmontar

  function maximo() {
    return Math.min(CONFIG.REGLAS.FOTOS_MAX, CASILLAS.length);
  }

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

  function emitir() {
    alCambiar(fotos.slice());
  }

  function camaraEncendida() {
    return Boolean(vista && vista.video && vista.video.srcObject);
  }

  function apagarCamara() {
    if (vista && vista.video) CameraHelper.detenerCamara(vista.video);
  }

  function mostrarMensaje(texto) {
    vista.mensaje.textContent = texto || '';
  }

  function renderizarCasillas() {
    const elementos = CASILLAS.slice(0, maximo()).map(function (nombre, indice) {
      const casilla = elemento('li', 'evidencia__casilla');
      if (indice === objetivo && (fotos.length < maximo() || camaraEncendida())) {
        casilla.classList.add('evidencia__casilla--objetivo');
      }
      casilla.append(elemento('span', 'evidencia__nombre', nombre));

      if (fotos[indice]) {
        const miniatura = elemento('img', 'evidencia__miniatura');
        miniatura.src = fotos[indice];
        miniatura.alt = 'Foto ' + nombre.toLowerCase() + ' del equipo';
        casilla.append(miniatura);

        const acciones = elemento('div', 'evidencia__acciones');
        acciones.append(boton('Tomar de nuevo', function () { prepararCaptura(indice); }, true));
        // Solo se elimina la última, para no dejar huecos en el orden de D-09.
        if (indice === fotos.length - 1) {
          acciones.append(boton('Eliminar', function () { eliminarFoto(indice); }, true));
        }
        casilla.append(acciones);
      } else {
        casilla.append(elemento('span', 'evidencia__vacia',
          indice === fotos.length ? 'Siguiente foto' : 'Toma antes la foto anterior'));
      }
      return casilla;
    });
    vista.casillas.replaceChildren.apply(vista.casillas, elementos);
    vista.contador.textContent = fotos.length + ' de ' + maximo() + ' fotos (mínimo ' + CONFIG.REGLAS.FOTOS_MIN + ').';
  }

  function renderizarControles() {
    const controles = [];

    if (!CameraHelper.soportaCamara()) {
      mostrarMensaje('Este navegador no permite usar la cámara. Abre la app en Chrome o Safari actualizados.');
    } else if (!aceptoPrePermiso) {
      const tarjeta = elemento('div', 'evidencia__pre-permiso');
      tarjeta.append(
        elemento('p', '', TEXTO_PRE_PERMISO),
        boton('Entendido, encender cámara', function () {
          aceptoPrePermiso = true;
          encenderCamara();
        })
      );
      controles.push(tarjeta);
    } else if (camaraEncendida()) {
      controles.push(
        boton('Capturar foto ' + CASILLAS[objetivo].toLowerCase(), capturar),
        boton('Cambiar cámara', alternar, true),
        boton('Apagar cámara', function () { apagarCamara(); renderizar(); }, true)
      );
    } else if (fotos.length < maximo()) {
      controles.push(boton('Encender cámara: foto ' + CASILLAS[objetivo].toLowerCase(), encenderCamara));
    } else {
      mostrarMensaje('Ya tienes las ' + maximo() + ' fotos. Puedes repetir o eliminar la última.');
    }

    vista.video.hidden = !camaraEncendida();
    vista.controles.replaceChildren.apply(vista.controles, controles);
  }

  function renderizar() {
    if (!vista) return;
    renderizarCasillas();
    renderizarControles();
  }

  function manejarError(error, actual) {
    if (actual !== generacion || !vista) return;
    if (error && error.codigo === 'Cancelado') return;

    if (error && (error.codigo === 'NotAllowedError' || error.codigo === 'SecurityError')) {
      mostrarMensaje(TEXTO_PERMISO_DENEGADO);
    } else {
      mostrarMensaje(error && error.message ? error.message : 'No se pudo usar la cámara.');
    }
    UI.toast(error && error.message ? error.message : 'No se pudo usar la cámara.', 'error');
    renderizar();
  }

  function encenderCamara() {
    const actual = generacion;
    mostrarMensaje('Encendiendo cámara…');
    return CameraHelper.iniciarCamara(vista.video, 'environment')
      .then(function () {
        if (actual !== generacion) return;
        mostrarMensaje('');
        renderizar();
      })
      .catch(function (error) { manejarError(error, actual); });
  }

  function alternar() {
    const actual = generacion;
    return CameraHelper.alternarCamara(vista.video)
      .then(function () { if (actual === generacion) renderizar(); })
      .catch(function (error) { manejarError(error, actual); });
  }

  function capturar() {
    const actual = generacion;
    const indice = objetivo;
    return CameraHelper.capturarFoto(vista.video)   // apaga la cámara al terminar (RN-02 / P-05)
      .then(function (dataURL) {
        if (actual !== generacion) return;
        fotos[indice] = dataURL;
        objetivo = Math.min(fotos.length, maximo() - 1);
        mostrarMensaje('Foto ' + CASILLAS[indice].toLowerCase() + ' guardada. La cámara se apagó.');
        emitir();
        renderizar();
      })
      .catch(function (error) { manejarError(error, actual); });
  }

  function prepararCaptura(indice) {
    objetivo = indice;
    // Si se volvió al paso con fotos previas, primero se muestra el pre-permiso.
    if (camaraEncendida() || !aceptoPrePermiso) renderizar();
    else encenderCamara();
  }

  function eliminarFoto(indice) {
    if (indice !== fotos.length - 1) return;
    fotos.pop();
    objetivo = fotos.length;
    mostrarMensaje('Foto ' + CASILLAS[indice].toLowerCase() + ' eliminada.');
    emitir();
    renderizar();
  }

  function montar(contenedor, opciones) {
    desmontar();
    const config = opciones || {};
    fotos = (Array.isArray(config.fotos) ? config.fotos : []).filter(Boolean).slice(0, maximo());
    objetivo = Math.min(fotos.length, maximo() - 1);
    alCambiar = typeof config.alCambiar === 'function' ? config.alCambiar : function () {};
    aceptoPrePermiso = false;

    const seccion = elemento('section', 'evidencia');
    const titulo = elemento('h2', 'evidencia__titulo', 'Evidencia fotográfica');
    const video = elemento('video', 'evidencia__video');
    video.setAttribute('autoplay', '');      // los tres atributos son obligatorios en iOS
    video.setAttribute('playsinline', '');
    video.setAttribute('muted', '');
    video.muted = true;
    video.hidden = true;
    const controles = elemento('div', 'evidencia__controles');
    const mensaje = elemento('p', 'evidencia__mensaje');
    mensaje.setAttribute('role', 'status');
    const contador = elemento('p', 'evidencia__contador');
    const casillas = elemento('ul', 'evidencia__casillas');

    seccion.append(titulo, video, controles, mensaje, contador, casillas);
    contenedor.replaceChildren(seccion);
    vista = { seccion, video, controles, mensaje, contador, casillas };
    renderizar();
  }

  function desmontar() {
    generacion++;
    apagarCamara();   // siempre: nunca dejar el sensor encendido al salir del paso
    vista = null;
  }

  return { montar, desmontar };
})();
