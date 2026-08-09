// background.js - El puente entre el SRI y Supabase

const SUPABASE_URL = "https://ivlpkditjwbsvoeyxeqo.supabase.co"; // Tu URL de Supabase
const SUPABASE_ANON_KEY = "TU_ANON_KEY"; // <--- PEGA TU CLAVE ANON AQUÍ
const EDGE_FUNCTION_URL = `${SUPABASE_URL}/functions/v1/parse-sri-xml`; 

chrome.runtime.onMessage.addListener((mensaje, remitente, enviarRespuesta) => {
    
    // Ahora escuchamos la acción correcta
    if (mensaje.accion === "ENVIAR_DATOS_A_SUPABASE") {
        console.log(`📡 Recibido datos para enviar: ${mensaje.datos.claveAcceso}`);
        
        enviarASupabase(mensaje.datos)
            .then(respuesta => enviarRespuesta({ exito: true, datos: respuesta }))
            .catch(error => enviarRespuesta({ exito: false, error: error.message }));
            
        return true; // Mantiene el canal abierto para la respuesta asíncrona
    }
});

async function enviarASupabase(datosFactura) {
    try {
        const respuesta = await fetch(EDGE_FUNCTION_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
            },
            body: JSON.stringify({
                claveAcceso: datosFactura.claveAcceso,
                ruc: datosFactura.ruc,
                razonSocial: datosFactura.razonSocial,
                fecha: datosFactura.fecha,
                totalSinImpuestos: datosFactura.totalSinImpuestos || 0,
                importeTotal: datosFactura.importeTotal || 0,
                rawData: datosFactura.rawData || datosFactura.xml || null // Envia el XML/JSON completo si existe
            })
        });

        if (!respuesta.ok) {
            const errorText = await respuesta.text();
            throw new Error(`Error de Supabase: ${respuesta.status} - ${errorText}`);
        }

        const data = await respuesta.json();
        console.log(`✅ Factura guardada en Supabase:`, data);
        return data;

    } catch (error) {
        console.error("❌ Fallo el envío a Supabase:", error);
        throw error;
    }
}