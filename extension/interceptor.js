console.log('SYSCONSA: interceptor.js cargado correctamente');

(function () {
  const submitOriginal = HTMLFormElement.prototype.submit;

  HTMLFormElement.prototype.submit = function () {
    // Capturamos los datos EXACTOS que el navegador enviaría, con el ViewState actual
    const formData = new FormData(this);
    const datos = {};
    for (const [clave, valor] of formData.entries()) datos[clave] = valor;

    console.log('SYSCONSA: submit interceptado, enviando datos a content script', this.action);
    window.postMessage({ tipo: 'SYSCONSA_SUBMIT_INTERCEPTADO', action: this.action, datos }, '*');

    // NO llamamos a submitOriginal: cancelamos la descarga real del navegador
    return false;
  };
})();