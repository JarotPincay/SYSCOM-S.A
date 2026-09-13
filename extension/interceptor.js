(function () {
  if (window.__SYSCONSA_INTERCEPTOR_INSTALADO__) return;
  window.__SYSCONSA_INTERCEPTOR_INSTALADO__ = true;

  const submitOriginal = HTMLFormElement.prototype.submit;
  const requestSubmitOriginal = HTMLFormElement.prototype.requestSubmit;
  let extraccionActiva = false;

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    if (event.data?.tipo === 'SYSCONSA_ACTIVAR_EXTRACCION') {
      extraccionActiva = event.data.activa === true;
    }
  });

  function interceptarEnvioFormulario() {
    // Durante una extracción, el clic del XML puede usar un formulario con un
    // id variable del SRI. Fuera de este modo, todo envío sigue siendo normal.
    if (!extraccionActiva) {
      return submitOriginal.apply(this, arguments);
    }

    const formData = new FormData(this);
    const datos = {};
    for (const [clave, valor] of formData.entries()) datos[clave] = valor;

    console.log('SYSCONSA: submit interceptado, enviando datos a content script', this.action);
    window.postMessage({
      tipo: 'SYSCONSA_SUBMIT_INTERCEPTADO',
      action: this.action || window.location.href,
      datos
    }, '*');

    return false;
  }

  HTMLFormElement.prototype.submit = interceptarEnvioFormulario;
  if (requestSubmitOriginal) {
    HTMLFormElement.prototype.requestSubmit = function () {
      if (!extraccionActiva) {
        return requestSubmitOriginal.apply(this, arguments);
      }
      return interceptarEnvioFormulario.apply(this, arguments);
    };
  }
})();