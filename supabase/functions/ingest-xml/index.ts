// ingest-xml
// Recibe lotes desde la extensión (XML crudo + metadata). NO calcula nada de negocio.
// Acumula todo en el borrador (1 fila por usuario) hasta que se guarde con nombre.
import { corsHeaders } from '../_shared/cors.ts'
import {
  crearClienteAdmin,
  obtenerUsuarioDesdeRequest,
  tieneSuscripcionActiva,
  esSuperadmin,
  registrarLog,
} from '../_shared/auth.ts'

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
    const [activa, superadmin] = await Promise.all([
      tieneSuscripcionActiva(admin, usuario.id),
      esSuperadmin(admin, usuario.id),
    ])

    if (!activa && !superadmin) {
      return new Response(JSON.stringify({ error: 'Suscripción inactiva o vencida' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { lote } = await req.json()
    if (!Array.isArray(lote)) throw new Error("El payload debe incluir un arreglo 'lote'")

    // Traer el borrador actual para acumular sin perder lo ya ingresado en esta sesión
    const { data: borradorActual } = await admin
      .from('borradores_analisis')
      .select('datos')
      .eq('usuario_id', usuario.id)
      .maybeSingle()

    const itemsPrevios: any[] = borradorActual?.datos?.items ?? []

    const itemsNuevos = lote.map((item: any) => ({
      claveAcceso: item.claveAcceso,
      ruc: item.ruc,
      razonSocial: item.razonSocial,
      fecha: item.fecha,
      xmlString: item.xmlString ?? null,
      motivoFallo: item.motivoFallo ?? null,
      clienteRuc: item.clienteRuc ?? null,
    }))

    // upsert por claveAcceso dentro del arreglo del borrador (sin duplicar filas)
    const clavesNuevas = new Set(itemsNuevos.map((n: any) => n.claveAcceso))
    const itemsCombinados = [
      ...itemsPrevios.filter((i: any) => !clavesNuevas.has(i.claveAcceso)),
      ...itemsNuevos,
    ]

    await admin.from('borradores_analisis').upsert({
      usuario_id: usuario.id,
      datos: { items: itemsCombinados },
      updated_at: new Date().toISOString(),
    })

    await registrarLog(admin, {
      usuarioId: usuario.id,
      rolActor: 'usuario',
      accion: 'INGESTA_LOTE_BORRADOR',
      entidad: 'borrador',
      detalle: { cantidad_recibida: lote.length, total_en_borrador: itemsCombinados.length },
    })

    return new Response(
      JSON.stringify({ success: true, total_en_borrador: itemsCombinados.length }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
    )
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    return new Response(JSON.stringify({ error: msg }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  }
})
