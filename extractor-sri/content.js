console.log("🤖 Extractor Sysconsa: Listo para extraer desde la tabla...");

const esperar = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function procesarFacturas() {
    const filas = document.querySelectorAll('tbody.ui-datatable-data tr'); 
    let facturasProcesadas = 0;

    for (let index = 0; index < filas.length; index++) {
        const fila = filas[index];
        const columnas = fila.querySelectorAll('td');
        
        if (columnas.length > 5) {
            // Extraemos los datos VISIBLES en la tabla
            const datosEmisor = columnas[1]?.innerText.trim().split('\n');
            const rucTabla = datosEmisor[0] ? datosEmisor[0].trim() : "NO_DISPONIBLE";
            const razonSocialTabla = datosEmisor.slice(1).join(' ').trim() || "NO_DISPONIBLE"; 
            
            const claveAcceso = columnas[3]?.innerText.trim();
            const fechaEmision = columnas[4]?.innerText.trim();

            if (claveAcceso) {
                console.log(`⏳ Enviando datos de: ${claveAcceso}...`);
                
                // Enviamos los datos leídos de la tabla al Background Script
                chrome.runtime.sendMessage({
                    accion: "ENVIAR_DATOS_A_SUPABASE",
                    datos: {
                        claveAcceso: claveAcceso,
                        ruc: rucTabla,
                        razonSocial: razonSocialTabla,
                        fecha: fechaEmision,
                        xmlContenido: "Pendiente" // Ya no enviamos el HTML erróneo
                    }
                }, (respuesta) => {
                    if(respuesta && respuesta.exito) {
                        console.log(`🟢 ${claveAcceso} subida a Supabase con éxito.`);
                    } else {
                        console.error(`🔴 Error subiendo ${claveAcceso}:`, respuesta?.error);
                    }
                });
                
                facturasProcesadas++;
                await esperar(500); // Podemos hacerlo más rápido ahora que no descargamos
            }
        }
    }
    alert(`Proceso finalizado. Se enviaron ${facturasProcesadas} facturas a Supabase.`);
}

procesarFacturas();