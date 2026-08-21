// content.js - Extractor de comprobantes del portal SRI
console.log("🤖 Sysconsa Extractor: Leyendo tabla de comprobantes...");

function extraerComprobantesDeTabla() {
  const filas = document.querySelectorAll('tbody.ui-datatable-data tr');
  const listaExtraida = [];

  filas.forEach((fila) => {
    const columnas = fila.querySelectorAll('td');

    if (columnas.length > 5) {
      const datosEmisor = columnas[1]?.innerText.trim().split('\n');
      const ruc = datosEmisor[0] ? datosEmisor[0].trim() : "";
      const razonSocial = datosEmisor.slice(1).join(' ').trim() || "";
      const claveAcceso = columnas[3]?.innerText.trim();
      const fecha = columnas[4]?.innerText.trim();

      if (claveAcceso && claveAcceso.length === 49) {
        listaExtraida.push({ claveAcceso, ruc, razonSocial, fecha });
      }
    }
  });

  if (listaExtraida.length > 0) {
    chrome.runtime.sendMessage(
      { accion: "INICIAR_PROCESAMIENTO_MASIVO", lista: listaExtraida },
      (respuesta) => {
        if (respuesta?.exito) {
          console.log('Sysconsa: procesamiento completado', respuesta.resumen);
        } else {
          console.error('Sysconsa: error en procesamiento', respuesta?.error);
          alert('Error: ' + (respuesta?.error ?? 'desconocido'));
        }
      }
    );
    alert(`Se encontraron ${listaExtraida.length} comprobantes. Procesando en segundo plano...`);
  } else {
    alert("No se encontraron comprobantes válidos en la tabla visible.");
  }
}

extraerComprobantesDeTabla();
