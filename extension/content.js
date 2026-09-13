// content.js - Extractor de comprobantes del portal SRI
console.log("🤖 Sysconsa Extractor: Leyendo tabla de comprobantes...");

let resolverPendiente = null;

// Escucha las respuestas que puente.js reenvía tras cada submit interceptado
window.addEventListener('message', (e) => {
  if (e.data?.tipo !== 'SYSCONSA_XML_LISTO') return;
  if (resolverPendiente) {
    resolverPendiente(e.data);
    resolverPendiente = null;
  }
});

function esperarRespuestaXml() {
  return new Promise((resolve) => { resolverPendiente = resolve; });
}

async function descargarXmlFila(elementoLink) {
  const promesa = esperarRespuestaXml();
  elementoLink.click();
  const resultado = await Promise.race([
    promesa,
    new Promise((resolve) => setTimeout(() => resolve({ xmlString: null, motivoFallo: 'TIMEOUT' }), 8000))
  ]);
  return resultado;
}

async function extraerComprobantesDeTabla() {
  const filas = document.querySelectorAll('tbody.ui-datatable-data tr');
  const items = [];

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

  alert(`Se encontraron ${items.length} comprobantes. Descargando XML uno por uno...`);

  const resultados = [];
  for (const item of items) {
    const { xmlString, motivoFallo, clienteIdentificacion } = await descargarXmlFila(item.linkXml);
    resultados.push({
      claveAcceso: item.claveAcceso,
      ruc: item.ruc,
      razonSocial: item.razonSocial,
      fecha: item.fecha,
      xmlString,
      motivoFallo,
      clienteIdentificacion
    });
    await new Promise(r => setTimeout(r, 400)); // pausa breve entre descargas
  }

  chrome.runtime.sendMessage(
    { accion: "ENVIAR_LOTE_A_SUPABASE", lista: resultados },
    (respuesta) => {
      if (respuesta?.exito) {
        console.log('Sysconsa: envío completado', respuesta.resumen);
      } else {
        console.error('Sysconsa: error en envío', respuesta?.error);
      }
    }
  );
}

extraerComprobantesDeTabla();