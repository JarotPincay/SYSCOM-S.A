// guardar-definitivo
// El usuario decide guardar su borrador con un nombre. A partir de aquí los
// datos pasan a facturas_sri (estado_analisis = PENDIENTE_ANALISIS) y quedan
// listos para que el worker de Python los procese. El borrador se elimina.
import { corsHeaders } from '../_shared/cors.ts'
import {
  crearClienteAdmin,
  obtenerUsuarioDesdeRequest,
  tieneSuscripcionActiva,
  esSuperadmin,
  registrarLog,
} from '../_shared/auth.ts'

function convertirFechaSQL(fechaTexto: string | null): string | null {
  if (!fechaTexto) return null
  const soloFecha = String(fechaTexto).trim().split(' ')[0]
  const partes = soloFecha.split(/[\/-]/)
  if (partes.length !== 3) return null
  const [dia, mes, anio] = partes
  if (!dia || !mes || !anio || anio.length !== 4) return null
  return `${anio}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`
}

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

    const { nombre, claves_acceso: clavesAccesoSolicitadas } = await req.json()
    if (!nombre || String(nombre).trim().length === 0) {
      return new Response(JSON.stringify({ error: 'El guardado requiere un nombre' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
    if (
      !Array.isArray(clavesAccesoSolicitadas) ||
      clavesAccesoSolicitadas.length === 0 ||
      clavesAccesoSolicitadas.some((clave) => typeof clave !== 'string' || !/^\d{49}$/.test(clave))
    ) {
      return new Response(JSON.stringify({ error: 'Selecciona al menos un comprobante válido para analizar' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
    const clavesAcceso = [...new Set(clavesAccesoSolicitadas as string[])]

    const { data: borradores, error: errorConsulta } = await admin
      .from('borradores_analisis')
      .select('cliente_ruc, cliente_identificacion, contribuyente_id, contribuyente_ruc, contribuyente_nombre, datos')
      .eq('usuario_id', usuario.id)
    if (errorConsulta) throw errorConsulta

    const items: any[] = (borradores ?? []).flatMap(
      (borrador: any) =>
        (borrador.datos?.items ?? []).map((item: any) => ({
          ...item,
          clienteIdentificacion:
            item.clienteIdentificacion ??
            item.clienteRuc ??
            borrador.cliente_identificacion ??
            '',
          contribuyenteRuc:
            item.contribuyenteRuc ??
            borrador.contribuyente_ruc ??
            borrador.cliente_identificacion ??
            '',
          contribuyenteNombre:
            item.contribuyenteNombre ??
            borrador.contribuyente_nombre ??
            null,
          contribuyenteId:
            item.contribuyenteId ??
            borrador.contribuyente_id ??
            null,
        }))
    )
    const itemsSeleccionados = items.filter((item) => clavesAcceso.includes(String(item.claveAcceso ?? '')))
    if (itemsSeleccionados.length !== clavesAcceso.length) {
        return new Response(JSON.stringify({ error: 'Algunos comprobantes seleccionados ya no están en los borradores. Actualiza la lista e inténtalo de nuevo.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
    }
    if (itemsSeleccionados.some((item) => typeof item.xmlString !== 'string' || !item.xmlString.trim())) {
        return new Response(JSON.stringify({ error: 'No se pueden enviar a análisis comprobantes sin XML descargado. Desmarca los que tengan error de extracción.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
    }

    const rucs = [...new Set(
        itemsSeleccionados
        .map((item) => String(item.contribuyenteRuc ?? '').trim())
        .filter((ruc) => /^\d{13}$/.test(ruc))
    )]
    const contribuyentesPorRuc = new Map<string, string>()
    if (rucs.length > 0) {
      const { data: contribuyentes, error: errorContribuyentes } = await admin
        .from('contribuyentes')
        .select('id, ruc')
        .eq('usuario_id', usuario.id)
        .in('ruc', rucs)
      if (errorContribuyentes) throw errorContribuyentes
      for (const contribuyente of contribuyentes ?? []) {
        contribuyentesPorRuc.set(String(contribuyente.ruc), contribuyente.id)
      }
    }

    const registros = itemsSeleccionados.map((item) => ({
      usuario_id: usuario.id,
      nombre_guardado: String(nombre).trim(),
      clave_acceso: item.claveAcceso,
      cliente_identificacion: String(item.clienteIdentificacion ?? '').trim(),
      contribuyente_ruc: String(item.contribuyenteRuc ?? '').trim(),
      contribuyente_id: item.contribuyenteId
        ?? contribuyentesPorRuc.get(String(item.contribuyenteRuc ?? '').trim())
        ?? null,
      contribuyente_nombre: item.contribuyenteNombre
        ? String(item.contribuyenteNombre).trim()
        : null,
      ruc_emisor: item.ruc,
      razon_social: item.razonSocial,
      fecha_emision: convertirFechaSQL(item.fecha),
      xml_original: item.xmlString,
      estado_extraccion: item.xmlString ? 'XML_OBTENIDO' : 'XML_NO_DISPONIBLE',
      estado_analisis: item.xmlString ? 'PENDIENTE_ANALISIS' : 'ERROR_PARSEO',
      motivo_fallo: item.xmlString ? null : (item.motivoFallo ?? 'XML no disponible durante la extracción'),
    }))

    const { data: guardadas, error } = await admin
      .from('facturas_sri')
      .upsert(registros, { onConflict: 'usuario_id,clave_acceso' })
      .select('id')

    if (error) throw error

    for (const borrador of borradores ?? []) {
      const restantes = (borrador.datos?.items ?? []).filter(
        (item: any) => !clavesAcceso.includes(String(item.claveAcceso ?? ''))
      )
      if (restantes.length === 0) {
        const { error: errorBorrado } = await admin
          .from('borradores_analisis')
          .delete()
          .eq('usuario_id', usuario.id)
          .eq('cliente_ruc', borrador.cliente_ruc ?? '')
        if (errorBorrado) throw errorBorrado
      } else {
        const { error: errorActualizacion } = await admin
          .from('borradores_analisis')
          .update({
            datos: { ...borrador.datos, items: restantes },
            updated_at: new Date().toISOString(),
          })
          .eq('usuario_id', usuario.id)
          .eq('cliente_ruc', borrador.cliente_ruc ?? '')
        if (errorActualizacion) throw errorActualizacion
      }
    }

    await registrarLog(admin, {
      usuarioId: usuario.id,
      rolActor: 'usuario',
      accion: 'GUARDAR_FACTURA',
      entidad: 'factura',
      detalle: { nombre_guardado: nombre, cantidad: registros.length, claves_acceso: clavesAcceso },
    })

    return new Response(
      JSON.stringify({ success: true, guardadas: guardadas?.length ?? registros.length }),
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
