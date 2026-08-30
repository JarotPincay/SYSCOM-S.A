(function () {
  const submitOriginal = HTMLFormElement.prototype.submit;

  HTMLFormElement.prototype.submit = function () {
    // Solo interceptamos el formulario de la tabla de comprobantes.
    // Cualquier otro formulario (login, menús, etc.) se envía normal.
    if (this.id !== 'frmPrincipal') {
      return submitOriginal.apply(this, arguments);
    }

    const formData = new FormData(this);
    const datos = {};
    for (const [clave, valor] of formData.entries()) datos[clave] = valor;

    console.log('SYSCONSA: submit interceptado, enviando datos a content script', this.action);
    window.postMessage({ tipo: 'SYSCONSA_SUBMIT_INTERCEPTADO', action: this.action, datos }, '*');

    return false;
  };
})();