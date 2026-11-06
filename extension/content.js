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

  function extraerXmlComprobante(respuesta) {
    const source = respuesta.trim();
    if (!source) return null;

    const documentXml = new DOMParser().parseFromString(source, 'application/xml');
    if (!documentXml.getElementsByTagName('parsererror').length) {
      const root = documentXml.documentElement;
      if (['factura', 'notaCredito', 'notaDebito', 'liquidacionCompra', 'comprobanteRetencion', 'guiaRemision'].includes(root.localName)) {
        return source;
      }

      const comprobante = [...documentXml.getElementsByTagName('*')]
        .find((element) => element.localName === 'comprobante');
      const embeddedXml = comprobante?.textContent?.trim()
        .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, '$1')
        .trim();
      if (embeddedXml?.startsWith('<')) {
        const embeddedDocument = new DOMParser().parseFromString(embeddedXml, 'application/xml');
        if (!embeddedDocument.getElementsByTagName('parsererror').length) {
          return embeddedXml;
        }
      }
    }

    return null;
  }

  async function descargarXmlFila(elementoLink) {
    const href = elementoLink.href;
    if (href && !href.startsWith('javascript:')) {
      const respuesta = await fetch(href, { credentials: 'same-origin' });
      const texto = await respuesta.text();
      const xmlString = extraerXmlComprobante(texto);
      if (xmlString) {
        const clienteIdentificacion = xmlString.match(
          /<identificacion(?:Comprador|SujetoRetenido)>([\s\S]*?)<\/identificacion(?:Comprador|SujetoRetenido)>/
        )?.[1]?.trim() ?? null;
        return { xmlString, motivoFallo: null, clienteIdentificacion };
      }
    }

    const promesa = esperarRespuestaXml();
    elementoLink.click();
    return promesa;
  }

  function obtenerClienteIdentificacion() {
    const texto = document.body?.innerText ?? '';
    const coincidencia = texto.match(/\bRUC\s*:?\s*(\d{13})\b/i)
      ?? texto.match(/\b(\d{13})\b/);
    if (coincidencia?.[1]) return coincidencia[1];

    const entrada = [...document.querySelectorAll('input')].find((input) =>
      /ruc|identificacion|identificación/i.test(`${input.id} ${input.name} ${input.placeholder}`)
    );
    return entrada?.value?.match(/\b\d{13}\b/)?.[0] ?? null;
  }

  function obtenerContribuyente() {
    const texto = document.body?.innerText ?? '';
    const ruc = obtenerClienteIdentificacion();
    const nombre = texto.match(/\b(?:Nombre|Raz[oó]n social)\s*:\s*([^\n\r]+)/i)?.[1]?.trim() ?? null;
    return { ruc, nombre };
  }

  async function consultarContribuyenteOficial(contribuyente) {
    if (!contribuyente.ruc) {
      throw new Error('No se encontró el RUC del contribuyente en la página del SRI.');
    }
    const url = new URL(
      'https://srienlinea.sri.gob.ec/sri-catastro-sujeto-servicio-internet/rest/ConsolidadoContribuyente/obtenerPorNumerosRuc'
    );
    url.searchParams.set('ruc', contribuyente.ruc);
    const respuesta = await fetch(url, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' }
    });
    if (!respuesta.ok) {
      throw new Error(`La consulta oficial del RUC respondió ${respuesta.status}.`);
    }
    const datos = await respuesta.json();
    const oficial = Array.isArray(datos) ? datos[0] : datos;
    if (!oficial?.numeroRuc) {
      throw new Error('El SRI no devolvió datos para el RUC consultado.');
    }
    return {
      ruc: oficial.numeroRuc,
      razonSocial: oficial.razonSocial ?? null,
      estado: oficial.estadoContribuyenteRuc ?? null,
      actividadPrincipal: oficial.actividadEconomicaPrincipal ?? null,
      tipoContribuyente: oficial.tipoContribuyente ?? null,
      regimen: oficial.regimen ?? null,
      categoria: oficial.categoria ?? null,
      obligadoContabilidad: oficial.obligadoLlevarContabilidad ?? null,
      agenteRetencion: oficial.agenteRetencion ?? null,
      contribuyenteEspecial: oficial.contribuyenteEspecial ?? null,
      contribuyenteFantasma: oficial.contribuyenteFantasma ?? null,
      transaccionesInexistente: oficial.transaccionesInexistente ?? null,
      fechaInicioActividades: oficial.informacionFechasContribuyente?.fechaInicioActividades ?? null,
      fechaActualizacion: oficial.informacionFechasContribuyente?.fechaActualizacion ?? null,
      fechaCeseActividades: oficial.informacionFechasContribuyente?.fechaCese ?? null,
      fechaReinicioActividades: oficial.informacionFechasContribuyente?.fechaReinicioActividades ?? null,
      datosOficiales: oficial
    };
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
      const datosOficiales = await consultarContribuyenteOficial(contribuyente);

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
            contribuyenteNombre: datosOficiales.razonSocial ?? contribuyente.nombre,
            datosContribuyente: datosOficiales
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
        alert('Descarga completada: los comprobantes están disponibles temporalmente en Sysconsa. Selecciona cuáles guardar para seguimiento contable; los demás se eliminarán después de 7 días.');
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