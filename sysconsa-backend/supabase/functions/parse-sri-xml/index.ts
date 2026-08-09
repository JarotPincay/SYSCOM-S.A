import { createClient } from '@supabase/supabase-js'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { 
      claveAcceso, 
      fecha, 
      totalSinImpuestos, 
      importeTotal, 
      rawData 
    } = await req.json()

    // 🧹 Limpieza de fecha: Tomamos solo (DD/MM/YYYY)
    let fechaSQL = null;
    if (fecha) {
      const soloFecha = fecha.trim().split(' ')[0]; 
      const separador = soloFecha.includes('/') ? '/' : soloFecha.includes('-') ? '-' : null;
      
      if (separador) {
        const [dia, mes, anio] = soloFecha.split(separador);
        if (dia && mes && anio) {
          fechaSQL = `${anio}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`;
        }
      }
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    // Insertar/actualizar factura con raw_data
    const { error } = await supabase
      .from('facturas_sri')
      .upsert([
        {
          clave_acceso: claveAcceso,
          ruc_emisor: ruc,
          razon_social: razonSocial,
          fecha_emision: fechaSQL,
          total_sin_impuestos: totalSinImpuestos ?? 0,
          importe_total: importeTotal ?? 0,
          estado: 'borrador',
          raw_data: rawData ?? null
        }
      ], { onConflict: 'clave_acceso' })

    if (error) throw error;

    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    })

  } catch (error) {
    console.error("Error:", error);
    const mensajeError = error instanceof Error ? error.message : String(error);
    return new Response(JSON.stringify({ error: mensajeError }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  }
})