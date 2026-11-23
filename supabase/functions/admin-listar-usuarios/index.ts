// admin-listar-usuarios
// Solo accesible por usuarios con perfiles.es_superadmin = true.
// Devuelve la lista de usuarios con sus perfiles y estado de suscripción.
import { corsHeaders } from '../_shared/cors.ts'
import { crearClienteAdmin, obtenerUsuarioDesdeRequest, esSuperadmin } from '../_shared/auth.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const { usuario, error: errorAuth } = await obtenerUsuarioDesdeRequest(req)
    if (!usuario) {
      return new Response(JSON.stringify({ error: errorAuth || 'No autenticado' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const admin = crearClienteAdmin()
    const autorizado = await esSuperadmin(admin, usuario.id)
    if (!autorizado) {
      return new Response(JSON.stringify({ error: 'Acceso no autorizado' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // 1. Obtener lista de usuarios de Auth
    const { data: authData, error: authListError } = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 100,
    })

    if (authListError) throw authListError

    const userIds = authData.users.map((u) => u.id)

    // 2. Obtener perfiles
    const { data: perfilesData } = await admin
      .from('perfiles')
      .select('id, es_superadmin, nombre_completo, created_at')
      .in('id', userIds)

    const perfilesMap = new Map((perfilesData ?? []).map((p) => [p.id, p]))

    // 3. Obtener suscripciones
    const { data: suscripcionesData } = await admin
      .from('suscripciones')
      .select('id, usuario_id, estado, plan, fecha_inicio, fecha_fin, updated_at')
      .in('usuario_id', userIds)

    const suscripcionesMap = new Map((suscripcionesData ?? []).map((s) => [s.usuario_id, s]))

    // 4. Consolidar información
    const ahora = new Date().getTime()
    const resultado = authData.users.map((u) => {
      const perfil = perfilesMap.get(u.id)
      const suscripcion = suscripcionesMap.get(u.id)

      let diasRestantes: number | null = null
      let expirada = false

      if (suscripcion?.fecha_fin) {
        const finMs = new Date(suscripcion.fecha_fin).getTime()
        const diffDias = Math.ceil((finMs - ahora) / (1000 * 60 * 60 * 24))
        diasRestantes = diffDias
        expirada = diffDias <= 0
      }

      return {
        id: u.id,
        email: u.email,
        nombre_completo: perfil?.nombre_completo ?? (u.user_metadata?.nombre_completo as string) ?? null,
        es_superadmin: perfil?.es_superadmin ?? false,
        created_at: u.created_at,
        suscripcion: suscripcion
          ? {
              id: suscripcion.id,
              estado: expirada && suscripcion.estado === 'activa' ? 'vencida' : suscripcion.estado,
              plan: suscripcion.plan,
              fecha_inicio: suscripcion.fecha_inicio,
              fecha_fin: suscripcion.fecha_fin,
              dias_restantes: diasRestantes,
              expirada,
            }
          : null,
      }
    })

    return new Response(JSON.stringify({ success: true, usuarios: resultado }), {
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
