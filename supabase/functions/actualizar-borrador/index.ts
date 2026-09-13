// actualizar-borrador
// Permite al frontend: (a) editar/corregir el borrador antes de guardar, o
// (b) limpiarlo por completo si el usuario decide descartar todo.
import { corsHeaders } from '../_shared/cors.ts'
import { crearClienteAdmin, obtenerUsuarioDesdeRequest, registrarLog } from '../_shared/auth.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const { usuario, error: errorAuth } = await obtenerUsuarioDesdeRequest(req)
    if (!usuario) {
      return new Response(JSON.stringify({ error: errorAuth }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const admin = crearClienteAdmin()
    const { accion, datos } = await req.json()

    if (accion === 'limpiar') {
      const { error } = await admin.from('borradores_analisis').delete().eq('usuario_id', usuario.id)
      if (error) throw error
      await registrarLog(admin, {
        usuarioId: usuario.id,
        rolActor: 'usuario',
        accion: 'DESCARTAR_BORRADOR',
        entidad: 'borrador',
      })
      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      })
    }

    if (accion === 'actualizar') {
      const clienteIdentificacion = String(
        datos?.clienteIdentificacion ?? datos?.items?.[0]?.clienteIdentificacion ?? ''
      ).trim()
      const { error } = await admin.from('borradores_analisis').upsert(
        {
          usuario_id: usuario.id,
          cliente_identificacion: clienteIdentificacion,
          datos,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'usuario_id,cliente_identificacion' }
      )
      if (error) throw error
      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      })
    }

    return new Response(JSON.stringify({ error: "accion debe ser 'limpiar' o 'actualizar'" }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    return new Response(JSON.stringify({ error: msg }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  }
})
