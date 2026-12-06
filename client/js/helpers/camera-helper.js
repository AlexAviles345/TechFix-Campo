const CameraHelper = (function () {
  'use strict';

  // No tiene DOM propio: recibe el <video> por parámetro (lo crea paso-evidencia.js).
  // Nunca pide permiso por sí solo: solo iniciarCamara() llama a getUserMedia.

  const MODO_TRASERA = 'environment';
  const MODO_FRONTAL = 'user';

  // Estado por cada <video>: modo actual y número de solicitud vigente.
  const estados = new WeakMap();

  const MENSAJES = {
    NotAllowedError: 'Permiso de cámara denegado. Actívalo en los ajustes del navegador para este sitio.',
    SecurityError: 'Permiso de cámara denegado. Actívalo en los ajustes del navegador para este sitio.',
    NotFoundError: 'No se encontró una cámara disponible en este dispositivo.',
    OverconstrainedError: 'No se encontró una cámara disponible en este dispositivo.',
    NotReadableError: 'La cámara está ocupada por otra aplicación. Ciérrala e intenta de nuevo.',
    AbortError: 'La cámara está ocupada por otra aplicación. Ciérrala e intenta de nuevo.',
    NoSoportada: 'Este navegador no permite usar la cámara.'
  };

  function obtenerEstado(video) {
    if (!estados.has(video)) estados.set(video, { modo: MODO_TRASERA, solicitud: 0 });
    return estados.get(video);
  }

  function traducirError(error) {
    const codigo = (error && error.name) || 'Desconocido';
    const traducido = new Error(MENSAJES[codigo] || 'No se pudo usar la cámara. Intenta de nuevo.');
    traducido.codigo = codigo;
    traducido.original = error;
    return traducido;
  }

  function soportaCamara() {
    return Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  function apagarStream(stream) {
    if (stream) stream.getTracks().forEach(function (track) { track.stop(); });
  }

  function detenerCamara(video) {
    if (!video) return;
    // Invalida cualquier getUserMedia en curso: si el permiso llega después,
    // ese stream se apaga en vez de quedarse encendido sin nadie que lo vea.
    obtenerEstado(video).solicitud++;
    apagarStream(video.srcObject);
    video.srcObject = null;
  }

  function iniciarCamara(video, modo) {
    const modoElegido = modo === MODO_FRONTAL ? MODO_FRONTAL : MODO_TRASERA;
    detenerCamara(video);   // primero liberar el sensor (iOS da NotReadableError si no)

    if (!soportaCamara()) {
      return Promise.reject(traducirError({ name: 'NoSoportada' }));
    }

    const estado = obtenerEstado(video);
    const solicitud = estado.solicitud;

    // Los tres atributos son obligatorios en iOS; sin playsinline abre pantalla completa.
    video.setAttribute('autoplay', '');
    video.setAttribute('playsinline', '');
    video.muted = true;

    return navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: modoElegido } },
      audio: false
    })
      .catch(function (error) {
        throw traducirError(error);
      })
      .then(function (stream) {
        if (solicitud !== estado.solicitud) {
          // Se llamó detenerCamara() mientras esperábamos el permiso.
          apagarStream(stream);
          const cancelado = new Error('Se canceló el encendido de la cámara.');
          cancelado.codigo = 'Cancelado';
          throw cancelado;
        }

        estado.modo = modoElegido;
        video.srcObject = stream;
        return video.play().catch(function (error) {
          // El stream ya está asignado; con autoplay + muted el video arranca solo.
          console.warn('CameraHelper: video.play() fue rechazado', error);
        });
      });
  }

  function alternarCamara(video) {
    const nuevoModo = obtenerEstado(video).modo === MODO_TRASERA ? MODO_FRONTAL : MODO_TRASERA;
    return iniciarCamara(video, nuevoModo).then(function () { return nuevoModo; });
  }

  // RN-02: <canvas> oculto, ancho máximo 800 px, JPEG calidad 0.7.
  function capturarFoto(video) {
    return new Promise(function (resolve, reject) {
      if (!video || !video.videoWidth) {
        reject(new Error('La cámara aún no está lista.'));
        return;
      }

      try {
        const escala = Math.min(1, CONFIG.REGLAS.FOTO_ANCHO_MAX / video.videoWidth);
        const canvas = document.createElement('canvas');   // nunca se agrega a la página
        canvas.width = Math.round(video.videoWidth * escala);
        canvas.height = Math.round(video.videoHeight * escala);
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', CONFIG.REGLAS.FOTO_CALIDAD));
      } catch (error) {
        reject(new Error('No se pudo procesar la foto. Intenta de nuevo.'));
      } finally {
        detenerCamara(video);   // apagar el sensor siempre, aunque falle el canvas (P-05)
      }
    });
  }

  return { soportaCamara, iniciarCamara, alternarCamara, capturarFoto, detenerCamara };
})();
