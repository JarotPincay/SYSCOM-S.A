console.log('SYSCONSA: puente.js activo, escuchando submits interceptados');

function detectarClienteIdentificacion(xmlTexto) {
  // FACTURA: el cliente es el comprador
  const compradorMatch = xmlTexto.match(
    /<identificacionComprador>([\s\S]*?)<\/identificacionComprador>/
  );
  if (compradorMatch) return compradorMatch[1].trim();

  // RETENCIÓN: el cliente es el sujeto retenido
  const retenidoMatch = xmlTexto.match(
    /<identificacionSujetoRetenido>([\s\S]*?)<\/identificacionSujetoRetenido>/
  );
  if (retenidoMatch) return retenidoMatch[1].trim();

  return null;
}

function extraerXmlComprobante(respuesta) {
  const source = respuesta.trim();
  if (!source) return null;

  const documentXml = new DOMParser().parseFromString(source, 'application/xml');
  if (documentXml.getElementsByTagName('parsererror').length) return null;

  const root = documentXml.documentElement;
  if (['factura', 'notaCredito', 'notaDebito', 'liquidacionCompra', 'comprobanteRetencion', 'guiaRemision'].includes(root.localName)) {
    return source;
  }

  const comprobante = [...documentXml.getElementsByTagName('*')]
    .find((element) => element.localName === 'comprobante');
  const embeddedXml = comprobante?.textContent?.trim()
    .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, '$1')
    .trim();
  if (!embeddedXml?.startsWith('<')) return null;

  const embeddedDocument = new DOMParser().parseFromString(embeddedXml, 'application/xml');
  return embeddedDocument.getElementsByTagName('parsererror').length ? null : embeddedXml;
}

window.addEventListener('message', async (e) => {
  if (e.data?.tipo !== 'SYSCONSA_SUBMIT_INTERCEPTADO') return;

  const { action, datos } = e.data;
  const cuerpo = new URLSearchParams(datos);

  try {
    const res = await fetch(action, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: cuerpo.toString()
    });

    const texto = await res.text();
    const respuestaXml = new DOMParser().parseFromString(texto, 'application/xml');
    const estado = [...respuestaXml.getElementsByTagName('*')]
      .find((element) => element.localName === 'estado')
      ?.textContent?.trim();

    if (respuestaXml.getElementsByTagName('parsererror').length) {
      window.postMessage(
        {
          tipo: 'SYSCONSA_XML_LISTO',
          xmlString: null,
          motivoFallo: 'RESPUESTA_INESPERADA'
        },
        '*'
      );
    } else if (estado !== 'AUTORIZADO') {
      window.postMessage(
        {
          tipo: 'SYSCONSA_XML_LISTO',
          xmlString: null,
          motivoFallo: 'NO_AUTORIZADO'
        },
        '*'
      );
    } else {
      const xmlFactura = extraerXmlComprobante(texto);
      window.postMessage(
        {
          tipo: 'SYSCONSA_XML_LISTO',
          xmlString: xmlFactura,
          motivoFallo: xmlFactura
            ? null
            : 'SIN_COMPROBANTE_EN_RESPUESTA',
          clienteIdentificacion: xmlFactura
            ? detectarClienteIdentificacion(xmlFactura)
            : null
        },
        '*'
      );
    }
  } catch (err) {
    window.postMessage(
      {
        tipo: 'SYSCONSA_XML_LISTO',
        xmlString: null,
        motivoFallo: 'ERROR_RED: ' + err.message
      },
      '*'
    );
  }
});