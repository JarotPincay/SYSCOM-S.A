// content.js - Extractor de comprobantes del portal SRI
(function iniciarContenidoSysconsa() {
  const runtime = window.__SYSCONSA_RUNTIME__;
  if (runtime?.cargado) return;

  const estado = runtime ?? {
    cargado: true,
    extraccionEnCurso: false,
    resolverPendiente: null,
    timeoutPendiente: null
  };
  window.__SYSCONSA_RUNTIME__ = estado;
  console.log("🤖 Sysconsa Extractor: listo para extraer bajo demanda...");

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data?.tipo !== 'SYSCONSA_XML_LISTO') return;
    if (!estado.resolverPendiente) return;

    clearTimeout(estado.timeoutPendiente);
    const resolver = estado.resolverPendiente;
    estado.resolverPendiente = null;
    estado.timeoutPendiente = null;
    resolver(e.data);
  });

  function esperarRespuestaXml() {
    return new Promise((resolve) => {
      estado.resolverPendiente = resolve;
      estado.timeoutPendiente = setTimeout(() => {
        estado.resolverPendiente = null;
        estado.timeoutPendiente = null;
        resolve({ xmlString: null, motivoFallo: 'TIMEOUT' });
      }, 8000);
    });
  }

  async function descargarXmlFila(elementoLink) {
    const promesa = esperarRespuestaXml();
    elementoLink.click();
    return promesa;
  }

  function obtenerClienteIdentificacion() {
    const texto = document.body?.innerText ?? '';
    const coincidencia = texto.match(/\bRUC\s*:\s*(\d{13})\b/i);
    return coincidencia?.[1] ?? null;
  }

  function obtenerContribuyente() {
    const texto = document.body?.innerText ?? '';
    const ruc = obtenerClienteIdentificacion();
    const nombre = texto.match(/\b(?:Nombre|Raz[oó]n social)\s*:\s*([^\n\r]+)/i)?.[1]?.trim() ?? null;
    return { ruc, nombre };
  }

  async function extraerComprobantesDeTabla() {
    if (estado.extraccionEnCurso) {
      console.warn('Sysconsa: ya hay una extracción en curso.');
      return;
    }

    estado.extraccionEnCurso = true;
    try {
      const filas = document.querySelectorAll('tbody.ui-datatable-data tr');
      const items = [];
      const contribuyente = obtenerContribuyente();

      filas.forEach((fila) => {
        const columnas = fila.querySelectorAll('td');
        if (columnas.length > 5) {
          const datosEmisor = columnas[1]?.innerText.trim().split('\n');
          const ruc = datosEmisor[0] ? datosEmisor[0].trim() : "";
          const razonSocial = datosEmisor.slice(1).join(' ').trim() || "";
          const claveAcceso = columnas[3]?.innerText.trim();
          const fecha = columnas[4]?.innerText.trim();
          const linkXml = fila.querySelector('a[id$=":lnkXml"]');

          if (claveAcceso && claveAcceso.length === 49 && linkXml) {
            items.push({ claveAcceso, ruc, razonSocial, fecha, linkXml });
          }
        }
      });

      if (items.length === 0) {
        alert("No se encontraron comprobantes válidos en la tabla visible.");
        return;
      }

      alert(`Se encontraron ${items.length} comprobantes. Procesando XML uno por uno...`);

      const resultados = [];
      window.postMessage({ tipo: 'SYSCONSA_ACTIVAR_EXTRACCION', activa: true }, '*');
      try {
        for (const item of items) {
          const { xmlString, motivoFallo, clienteIdentificacion } =
            await descargarXmlFila(item.linkXml);
          resultados.push({
            claveAcceso: item.claveAcceso,
            ruc: item.ruc,
            razonSocial: item.razonSocial,
            fecha: item.fecha,
            xmlString,
            motivoFallo,
            clienteIdentificacion: clienteIdentificacion ?? contribuyente.ruc,
            contribuyenteRuc: contribuyente.ruc,
            contribuyenteNombre: contribuyente.nombre
          });
          await new Promise((resolve) => setTimeout(resolve, 400));
        }
      } finally {
        window.postMessage({ tipo: 'SYSCONSA_ACTIVAR_EXTRACCION', activa: false }, '*');
      }

      const respuesta = await new Promise((resolve, reject) => {
        chrome.runtime.sendMessage(
          { accion: "ENVIAR_LOTE_A_SUPABASE", lista: resultados },
          (resultado) => {
            if (chrome.runtime.lastError) {
              reject(new Error(chrome.runtime.lastError.message));
              return;
            }
            resolve(resultado);
          }
        );
      });

      if (respuesta?.exito) {
        console.log('Sysconsa: envío completado', respuesta.resumen);
        alert('Descarga completada: los comprobantes fueron enviados a Sysconsa.');
      } else {
        console.error('Sysconsa: error en envío', respuesta?.error);
        alert(`La descarga terminó con errores: ${respuesta?.error ?? 'no se pudo enviar el lote a Supabase.'}`);
      }
    } finally {
      estado.extraccionEnCurso = false;
    }
  }

  estado.iniciarExtraccion = extraerComprobantesDeTabla;

  chrome.runtime.onMessage.addListener((mensaje) => {
    if (mensaje.accion === 'INICIAR_EXTRACCION') {
      extraerComprobantesDeTabla();
    }
  });
})();