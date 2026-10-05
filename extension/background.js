// background.js — cola resumible, autenticada por usuario, con reintentos
const SUPABASE_URL = "https://ivlpkditjwbsvoeyxeqo.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Iml2bHBrZGl0andic3ZvZXl4ZXFvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQyNTE2MzUsImV4cCI6MjA5OTgyNzYzNX0.xMrctL5aj6aZM0Y3sMEFBjhRLPy_Sj5uQcUr5Q0ZZzI"; // <-- Sustituir por clave anon public
const URL_INGESTA = `${SUPABASE_URL}/functions/v1/ingest-xml`;
const URL_LOGIN = `${SUPABASE_URL}/auth/v1/token?grant_type=password`;
const URL_REFRESH = `${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`;

//const BATCH_SOAP_SIZE = 3;   // Peticiones SOAP simultáneas al SRI
const BULK_DB_SIZE = 25;     // Registros por paquete enviados a Supabase
//const PAUSA_MS = 300;        // Pausa entre lotes SOAP
const MAX_INTENTOS_ENVIO = 3;
const ALARMA_COLA = 'procesar-cola-sri';

// ---------- Ciclo de vida del Service Worker ----------
// MV3 puede matar el Service Worker en cualquier momento, incluso con un
// await pendiente. Por eso la cola vive en chrome.storage.local (no en
// variables JS) y se retoma automáticamente si el SW se reinicia.
chrome.runtime.onStartup.addListener(reanudarSiHayPendientes);
chrome.runtime.onInstalled.addListener(reanudarSiHayPendientes);

async function reanudarSiHayPendientes() {
  const { colaPendiente } = await chrome.storage.local.get('colaPendiente');
  if (colaPendiente?.length) {
    chrome.alarms.create(ALARMA_COLA, { delayInMinutes: 0.1 });
  }
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARMA_COLA) gestionarColaProcesamiento();
});

// ---------- Mensajería con popup/content ----------
chrome.runtime.onMessage.addListener((mensaje, sender, sendResponse) => {
  if (mensaje.accion === "ENVIAR_LOTE_A_SUPABASE") {
    enviarConReintento(mensaje.lista)
      .then(res => sendResponse({ exito: true, resumen: res }))
      .catch(err => sendResponse({ exito: false, error: err.message }));
    return true;
  }

  if (mensaje.accion === "LOGIN") {
    iniciarSesion(mensaje.email, mensaje.password)
      .then(res => sendResponse({ exito: true, ...res }))
      .catch(err => sendResponse({ exito: false, error: err.message }));
    return true;
  }

  if (mensaje.accion === "LOGOUT") {
    chrome.storage.local.remove(['sesion']).then(() => sendResponse({ exito: true }));
    return true;
  }

  if (mensaje.accion === "OBTENER_SESION") {
    chrome.storage.local.get('sesion').then(({ sesion }) => sendResponse({ sesion: sesion ?? null }));
    return true;
  }
});


// ---------- Autenticación contra Supabase Auth ----------
async function iniciarSesion(email, password) {
  const res = await fetch(URL_LOGIN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON_KEY },
    body: JSON.stringify({ email, password })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error_description || data.msg || 'Credenciales inválidas');

    await chrome.storage.local.set({
      sesion: {
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        email,
        expira_en: Date.now() + (data.expires_in * 1000)
      }
    });
  return { email };
}

async function obtenerTokenSesion() {
  const { sesion } = await chrome.storage.local.get('sesion');
  if (!sesion?.access_token) {
    throw new Error('Debes iniciar sesión en la extensión antes de extraer comprobantes.');
  }

  // Si el token está vencido o a punto de vencer (margen de 60s), lo refrescamos
  if (tokenVencidoOProximoAVencer(sesion)) {
    return await refrescarToken(sesion);
  }

  return sesion.access_token;
}

function tokenVencidoOProximoAVencer(sesion) {
  if (!sesion.expira_en) return false; // sesiones antiguas sin este campo: se intentará usar tal cual
  const margenMs = 60 * 1000;
  return Date.now() >= (sesion.expira_en - margenMs);
}

async function refrescarToken(sesionActual) {
  const res = await fetch(URL_REFRESH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON_KEY },
    body: JSON.stringify({ refresh_token: sesionActual.refresh_token })
  });

  const data = await res.json();
  if (!res.ok) {
    // El refresh_token también expiró o es inválido: hay que loguearse de nuevo
    await chrome.storage.local.remove('sesion');
    throw new Error('Tu sesión expiró. Vuelve a iniciar sesión en la extensión.');
  }

  const nuevaSesion = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    email: sesionActual.email,
    expira_en: Date.now() + (data.expires_in * 1000)
  };

  await chrome.storage.local.set({ sesion: nuevaSesion });
  return nuevaSesion.access_token;
}

// ---------- Consulta SOAP al SRI ----------
/*async function consultarSoapSRI(claveAcceso, nombreCampo = 'claveAccesoComprobante') {
  const soapEnvelope = `
    <soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ec="http://ec.gob.sri.ws.autorizacion">
       <soapenv:Header/>
       <soapenv:Body>
          <ec:autorizacionComprobante>
             <${nombreCampo}>${claveAcceso}</${nombreCampo}>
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

    if (xmlText.includes('<soapenv:Fault>') || xmlText.includes('<soap:Fault>')) {
      const faultMatch = xmlText.match(/<faultstring>([\s\S]*?)<\/faultstring>/);
      const mensaje = faultMatch?.[1] ?? '';

      // Autocorrección: si el SRI nos dice cuál era el nombre esperado, reintentamos
      // UNA sola vez con ese nombre (evita loops infinitos si también falla)
      const sugerido = mensaje.match(/Expected elements are.*?\{\}([a-zA-Z]+)/);
      if (sugerido && sugerido[1] && sugerido[1] !== nombreCampo) {
        console.warn(`Sysconsa: el SRI espera '${sugerido[1]}', reintentando automáticamente...`);
        await registrarCambioDeEsquema(nombreCampo, sugerido[1]); // ver punto 2
        return consultarSoapSRI(claveAcceso, sugerido[1]);
      }

      return { xmlString: null, motivoFallo: 'SOAP_FAULT: ' + mensaje };
    }

   const match = xmlText.match(/<comprobante>([\s\S]*?)<\/comprobante>/);
    if (!match) return { xmlString: null, motivoFallo: 'SIN_AUTORIZACION' };

    // El SRI devuelve el XML con entidades HTML escapadas (&lt; &gt; etc.),
    // no envuelto en CDATA. Hay que desescaparlo para tener el XML real.
    const xmlDesescapado = match[1]
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');

    return { xmlString: xmlDesescapado, motivoFallo: null };

  } catch (e) {
    return { xmlString: null, motivoFallo: 'ERROR_RED: ' + e.message };
  }
}
  */
//-------------cambio de esquema automatico: si el SRI cambia el nombre del campo, lo registramos en logs_actividad para poder analizarlo luego
async function registrarCambioDeEsquema(nombreViejo, nombreNuevo) {
  try {
    const token = await obtenerTokenSesion();
    await fetch(`${SUPABASE_URL}/rest/v1/logs_actividad`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        'apikey': SUPABASE_ANON_KEY,
        'Prefer': 'return=minimal'
      },
      body: JSON.stringify({
        rol_actor: 'sistema',
        accion: 'CAMBIO_ESQUEMA_SRI_DETECTADO',
        entidad: 'soap_sri',
        detalle: { campo_anterior: nombreViejo, campo_nuevo: nombreNuevo, fecha: new Date().toISOString() }
      })
    });
  } catch {
    // si esto falla, no debe interrumpir el flujo principal de extracción
  }
}

// ---------- Cola resumible ----------
/*async function gestionarColaProcesamiento(listaTotal) {
  if (listaTotal) {
    await chrome.storage.local.set({
      colaPendiente: listaTotal,
      resumenProceso: { total: listaTotal.length, procesados: 0 }
    });
  }

  let { colaPendiente = [] } = await chrome.storage.local.get('colaPendiente');
  let acumuladorEnvio = [];

  while (colaPendiente.length > 0) {
    const subLote = colaPendiente.slice(0, BATCH_SOAP_SIZE);

    const resultadosXML = await Promise.all(
      subLote.map(async (item) => {
        const { xmlString, motivoFallo } = await consultarSoapSRI(item.claveAcceso);
        return { ...item, xmlString, motivoFallo };
      })
    );

    acumuladorEnvio.push(...resultadosXML);
    colaPendiente = colaPendiente.slice(BATCH_SOAP_SIZE);

    const esUltimoLote = colaPendiente.length === 0;
    if (acumuladorEnvio.length >= BULK_DB_SIZE || esUltimoLote) {
      await enviarConReintento(acumuladorEnvio);
      acumuladorEnvio = [];
    }

    // Persistimos el avance en CADA iteración: si el Service Worker muere aquí,
    // al reiniciar retoma exactamente donde quedó (nunca se re-consulta al SRI de más).
    await chrome.storage.local.set({ colaPendiente });
    await new Promise(r => setTimeout(r, PAUSA_MS));
  }

  await chrome.storage.local.remove('colaPendiente');
  const { resumenProceso } = await chrome.storage.local.get('resumenProceso');
  return resumenProceso ?? { total: 0, procesados: 0 };
}
*/

async function enviarConReintento(paquete, intentos = MAX_INTENTOS_ENVIO) {
  const token = await obtenerTokenSesion();

  for (let i = 0; i < intentos; i++) {
    try {
      const res = await fetch(URL_INGESTA, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'apikey': SUPABASE_ANON_KEY
        },
        body: JSON.stringify({ lote: paquete })
      });

      if (!res.ok) {
        const err = await res.text();
        throw new Error(`Error en Supabase: ${res.status} - ${err}`);
      }

      return await res.json();
    } catch (err) {
      if (i === intentos - 1) {
        // Tras agotar reintentos, guardamos el paquete fallido en vez de perderlo
        const { paquetesFallidos = [] } = await chrome.storage.local.get('paquetesFallidos');
        paquetesFallidos.push({ paquete, error: err.message, fecha: Date.now() });
        await chrome.storage.local.set({ paquetesFallidos });
        console.error('Sysconsa: paquete no se pudo enviar tras varios intentos:', err.message);
        return;
      }
      await new Promise(r => setTimeout(r, 1000 * 2 ** i)); // backoff: 1s, 2s, 4s
    }
  }
}
