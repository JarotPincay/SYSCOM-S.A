// background.js
const SUPABASE_URL = "https://ivlpkditjwbsvoeyxeqo.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Iml2bHBrZGl0andic3ZvZXl4ZXFvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQyNTE2MzUsImV4cCI6MjA5OTgyNzYzNX0.xMrctL5aj6aZM0Y3sMEFBjhRLPy_Sj5uQcUr5Q0ZZzI"; 
const EDGE_FUNCTION_URL = "https://ivlpkditjwbsvoeyxeqo.supabase.co/functions/v1/parse-sri-xml"; 

chrome.runtime.onMessage.addListener((mensaje, remitente, enviarRespuesta) => {
    if (mensaje.accion === "ENVIAR_DATOS_A_SUPABASE") {
        enviarASupabase(mensaje.datos)
            .then(respuesta => enviarRespuesta({ exito: true, datos: respuesta }))
            .catch(error => enviarRespuesta({ exito: false, error: error.message }));
        return true; 
    }
});

async function enviarASupabase(datosFactura) {
    const respuesta = await fetch(EDGE_FUNCTION_URL, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        },
        body: JSON.stringify(datosFactura)
    });

    if (!respuesta.ok) {
        const errorText = await respuesta.text();
        throw new Error(`Error Supabase: ${respuesta.status} - ${errorText}`);
    }
    return await respuesta.json();
}