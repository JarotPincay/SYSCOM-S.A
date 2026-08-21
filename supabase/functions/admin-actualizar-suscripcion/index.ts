// admin-actualizar-suscripcion
// Solo accesible por usuarios con perfiles.es_superadmin = true.
// Permite activar, suspender o marcar como vencida la suscripción de cualquier usuario.
import { corsHeaders } from '../_shared/cors.ts'
import { crearClienteAdmin, obtenerUsuarioDesdeRequest, esSuperadmin, registrarLog } from '../_shared/auth.ts'

const ESTADOS_VALIDOS = ['activa', 'inactiva', 'vencida', 'suspendida_admin']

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
    const autorizado = await esSuperadmin(admin, usuario.id)
    if (!autorizado) {
      return new Response(JSON.stringify({ error: 'No autorizado' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { usuario_id, estado, plan, fecha_inicio, fecha_fin } = await req.json()
    if (!usuario_id || !estado) {
      return new Response(JSON.stringify({ error: 'usuario_id y estado son requeridos' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (!ESTADOS_VALIDOS.includes(estado)) {
      return new Response(
        JSON.stringify({ error: `estado debe ser uno de: ${ESTADOS_VALIDOS.join(', ')}` }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const { data: existente } = await admin
      .from('suscripciones')
      .select('id')
      .eq('usuario_id', usuario_id)
      .maybeSingle()

    const payload = {
      usuario_id,
      estado,
      plan: plan ?? null,
      fecha_inicio: fecha_inicio ?? null,
      fecha_fin: fecha_fin ?? null,
      actualizado_por: usuario.id,
      updated_at: new Date().toISOString(),
    }

    const { error } = existente
      ? await admin.from('suscripciones').update(payload).eq('id', existente.id)
      : await admin.from('suscripciones').insert(payload)

    if (error) throw error

    await registrarLog(admin, {
      usuarioId: usuario.id,
      rolActor: 'superadmin',
      accion: 'CAMBIO_SUSCRIPCION',
      entidad: 'suscripcion',
      entidadId: usuario_id,
      detalle: { estado, plan, fecha_inicio, fecha_fin, aplicado_a: usuario_id },
    })

    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    return new Response(JSON.stringify({ error: msg }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  }
})
