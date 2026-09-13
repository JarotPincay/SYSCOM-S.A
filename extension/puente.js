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
    const esXmlValido =
      texto.trim().startsWith('<?xml') && texto.includes('<estado>');

    if (esXmlValido) {
      const estadoMatch = texto.match(/<estado>([\s\S]*?)<\/estado>/);

      if (estadoMatch && estadoMatch[1].trim() === 'AUTORIZADO') {
        const compMatch = texto.match(
          /<comprobante>([\s\S]*?)<\/comprobante>/
        );

        const xmlFactura = compMatch
          ? compMatch[1]
              .replace(/&lt;/g, '<')
              .replace(/&gt;/g, '>')
              .replace(/&quot;/g, '"')
              .replace(/&apos;/g, "'")
              .replace(/&amp;/g, '&')
          : null;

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
      } else {
        window.postMessage(
          {
            tipo: 'SYSCONSA_XML_LISTO',
            xmlString: null,
            motivoFallo: 'NO_AUTORIZADO'
          },
          '*'
        );
      }
    } else {
      window.postMessage(
        {
          tipo: 'SYSCONSA_XML_LISTO',
          xmlString: null,
          motivoFallo: 'RESPUESTA_INESPERADA'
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