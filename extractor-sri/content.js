// content.js - Extractor de claves de acceso
console.log("🤖 Extractor Sysconsa: Iniciando lectura de tabla...");

const esperar = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function procesarTablaSRI() {
    const filas = document.querySelectorAll('tbody.ui-datatable-data tr'); 
    let procesados = 0;

    for (let index = 0; index < filas.length; index++) {
        const fila = filas[index];
        const columnas = fila.querySelectorAll('td');
        
        if (columnas.length > 5) {
            const datosEmisor = columnas[1]?.innerText.trim().split('\n');
            const ruc = datosEmisor[0] ? datosEmisor[0].trim() : "";
            const razonSocial = datosEmisor.slice(1).join(' ').trim() || "";
            const claveAcceso = columnas[3]?.innerText.trim();
            const fechaEmision = columnas[4]?.innerText.trim();

            if (claveAcceso && claveAcceso.length === 49) {
                chrome.runtime.sendMessage({
                    accion: "ENVIAR_DATOS_A_SUPABASE",
                    datos: { claveAcceso, ruc, razonSocial, fecha: fechaEmision }
                });
                procesados++;
                await esperar(300);
            }
        }
    }
    alert(`Se enviaron ${procesados} comprobantes a procesamiento.`);
}

procesarTablaSRI();