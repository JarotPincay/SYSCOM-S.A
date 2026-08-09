// background.js - Gestor de descargas SOAP local y cola asíncrona
const SUPABASE_URL = "https://ivlpkditjwbsvoeyxeqo.supabase.co";
const SUPABASE_ANON_KEY = "TU_ANON_KEY"; // <-- Sustituir por clave anon public
const EDGE_FUNCTION_URL = `${SUPABASE_URL}/functions/v1/parse-sri-xml`;

const BATCH_SOAP_SIZE = 3;  // Peticiones SOAP simultáneas al SRI
const BULK_DB_SIZE = 25;    // Registros por paquete enviados a Supabase
const PAUSA_MS = 300;       // Pausa entre peticiones al SRI

chrome.runtime.onMessage.addListener((mensaje, sender, sendResponse) => {
  if (mensaje.accion === "INICIAR_PROCESAMIENTO_MASIVO") {
    gestionarColaProcesamiento(mensaje.lista)
      .then(res => sendResponse({ exito: true, resumen: res }))
      .catch(err => sendResponse({ exito: false, error: err.message }));
    return true;
  }
});

async function consultarSoapSRI(claveAcceso) {
  const soapEnvelope = `
    <soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ec="http://ec.gob.sri.ws.autorizacion">
       <soapenv:Header/>
       <soapenv:Body>
          <ec:autorizacionComprobante>
             <claveAcceso>${claveAcceso}</claveAcceso>
          </ec:autorizacionComprobante>
       </soapenv:Body>
    </soapenv:Envelope>`;

  try {
    const res = await fetch('https://cel.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline', {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml;charset=UTF-8' },
      body: soapEnvelope
    });

    const xmlText = await res.text();
    const match = xmlText.match(/<comprobante><!\[CDATA\[([\s\S]*?)\]\]><\/comprobante>/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

async function gestionarColaProcesamiento(listaTotal) {
  await chrome.storage.local.set({ colaPendiente: listaTotal });
  let acumuladorEnvio = [];
  let procesadosExito = 0;

  for (let i = 0; i < listaTotal.length; i += BATCH_SOAP_SIZE) {
    const subLote = listaTotal.slice(i, i + BATCH_SOAP_SIZE);

    const resultadosXML = await Promise.all(
      subLote.map(async (item) => {
        const xml = await consultarSoapSRI(item.claveAcceso);
        return { ...item, xmlString: xml };
      })
    );

    acumuladorEnvio.push(...resultadosXML);

    if (acumuladorEnvio.length >= BULK_DB_SIZE || (i + BATCH_SOAP_SIZE) >= listaTotal.length) {
      await enviarPaqueteASupabase(acumuladorEnvio);
      procesadosExito += acumuladorEnvio.length;
      
      const restantes = listaTotal.slice(i + BATCH_SOAP_SIZE);
      await chrome.storage.local.set({ colaPendiente: restantes });
      acumuladorEnvio = [];
    }

    await new Promise(r => setTimeout(r, PAUSA_MS));
  }

  await chrome.storage.local.remove('colaPendiente');
  return { total: listaTotal.length, procesadosExito };
}

async function enviarPaqueteASupabase(paquete) {
  const res = await fetch(EDGE_FUNCTION_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
    },
    body: JSON.stringify({ lote: paquete })
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Error en Supabase: ${res.status} - ${err}`);
  }
}