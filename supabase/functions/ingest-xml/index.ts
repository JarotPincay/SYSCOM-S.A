// ingest-xml
// Recibe lotes desde la extensión (XML crudo + metadata). NO calcula nada de negocio.
// Mantiene los comprobantes temporalmente hasta que el usuario elija cuáles seguir.
import { corsHeaders } from '../_shared/cors.ts'
import {
  crearClienteAdmin,
  obtenerUsuarioDesdeRequest,
  tieneSuscripcionActiva,
  esSuperadmin,
  registrarLog,
} from '../_shared/auth.ts'

async function consultarDatosOficiales(ruc: string): Promise<Record<string, unknown> | null> {
  if (!/^\d{13}$/.test(ruc)) return null

  try {
    const url = new URL(
      'https://srienlinea.sri.gob.ec/sri-catastro-sujeto-servicio-internet/rest/ConsolidadoContribuyente/obtenerPorNumerosRuc'
    )
    url.searchParams.set('ruc', ruc)
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) return null
    const body = await response.json()
    const oficial = Array.isArray(body) ? body[0] : body
    if (!oficial?.numeroRuc) return null

    return {
      ...oficial,
      ruc: oficial.numeroRuc,
      razonSocial: oficial.razonSocial ?? null,
      estado: oficial.estadoContribuyenteRuc ?? null,
      actividadPrincipal: oficial.actividadEconomicaPrincipal ?? null,
      tipoContribuyente: oficial.tipoContribuyente ?? null,
      regimen: oficial.regimen ?? null,
      categoria: oficial.categoria ?? null,
      obligadoContabilidad: oficial.obligadoLlevarContabilidad ?? null,
      agenteRetencion: oficial.agenteRetencion ?? null,
      contribuyenteEspecial: oficial.contribuyenteEspecial ?? null,
      fechaInicioActividades: fechaSRI(oficial.informacionFechasContribuyente?.fechaInicioActividades),
      fechaActualizacion: fechaSRI(oficial.informacionFechasContribuyente?.fechaActualizacion),
      fechaCeseActividades: fechaSRI(oficial.informacionFechasContribuyente?.fechaCese),
      fechaReinicioActividades: fechaSRI(oficial.informacionFechasContribuyente?.fechaReinicioActividades),
    }
  } catch {
    return null
  }
}

function fechaSRI(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const fecha = value.slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : null
}

function describirError(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  try {
    return JSON.stringify(error)
  } catch {
    return String(error)
  }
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

    const { lote } = await req.json()
    if (!Array.isArray(lote)) throw new Error("El payload debe incluir un arreglo 'lote'")
    const contribuyenteRucLote = String(
      lote.find((item: any) => item.contribuyenteRuc)?.contribuyenteRuc ?? ''
    ).trim() || null

    // Traer todos los borradores para acumular sin perder datos de otros contribuyentes.
    const { data: borradoresActuales, error: errorConsulta } = await admin
      .from('borradores_analisis')
      .select('cliente_identificacion, contribuyente_ruc, contribuyente_nombre, datos, updated_at')
      .eq('usuario_id', usuario.id)
    if (errorConsulta) throw errorConsulta

    const itemsPrevios: any[] = (borradoresActuales ?? []).flatMap(
      (borrador: any) =>
        (borrador.datos?.items ?? []).map((item: any) => ({
          ...item,
          clienteIdentificacion: item.clienteIdentificacion ?? item.clienteRuc ?? borrador.cliente_identificacion ?? null,
          contribuyenteRuc:
            item.contribuyenteRuc ??
            borrador.contribuyente_ruc ??
            contribuyenteRucLote,
          contribuyenteNombre: item.contribuyenteNombre ?? borrador.contribuyente_nombre ?? null,
          datosContribuyente: item.datosContribuyente ?? borrador.datos?.contribuyente ?? null,
          recibidoEn: item.recibidoEn ?? borrador.updated_at,
        }))
    )

    const itemsNuevos = lote.map((item: any) => ({
      claveAcceso: item.claveAcceso,
      ruc: item.ruc,
      razonSocial: item.razonSocial,
      fecha: item.fecha,
      xmlString: item.xmlString ?? null,
      motivoFallo: item.motivoFallo ?? null,
      clienteIdentificacion: item.clienteIdentificacion ?? item.clienteRuc ?? null,
      contribuyenteRuc: item.contribuyenteRuc ?? contribuyenteRucLote,
      contribuyenteNombre: item.contribuyenteNombre ?? null,
      datosContribuyente: item.datosContribuyente ?? null,
      recibidoEn: new Date().toISOString(),
    }))

    const itemsNuevosPorClave = new Map<string, any>()
    const itemsNuevosSinClave: any[] = []
    for (const item of itemsNuevos) {
      if (typeof item.claveAcceso === 'string' && item.claveAcceso.length > 0) {
        itemsNuevosPorClave.set(item.claveAcceso, item)
      } else {
        itemsNuevosSinClave.push(item)
      }
    }
    const itemsNuevosUnicos = [...itemsNuevosPorClave.values(), ...itemsNuevosSinClave]

    const clavesEntrada = [...new Set(
      itemsNuevosUnicos
        .map((item: any) => item.claveAcceso)
        .filter((clave: unknown): clave is string => typeof clave === 'string' && clave.length > 0),
    )]
    let clavesYaGuardadas = new Set<string>()
    if (clavesEntrada.length > 0) {
      const { data: facturasGuardadas, error: errorFacturasGuardadas } = await admin
        .from('facturas_sri')
        .select('clave_acceso')
        .eq('usuario_id', usuario.id)
        .in('clave_acceso', clavesEntrada)
      if (errorFacturasGuardadas) throw errorFacturasGuardadas
      clavesYaGuardadas = new Set(
        (facturasGuardadas ?? [])
          .map((factura: any) => factura.clave_acceso)
          .filter((clave: unknown): clave is string => typeof clave === 'string'),
      )
    }

    // No volver a ofrecer comprobantes que ya están guardados permanentemente.
    const itemsNuevosDisponibles = itemsNuevosUnicos.filter(
      (item: any) => !item.claveAcceso || !clavesYaGuardadas.has(item.claveAcceso),
    )
    const clavesNuevas = new Set(itemsNuevosDisponibles.map((item: any) => item.claveAcceso))
    const itemsCandidatos = [
      ...itemsPrevios.filter((item: any) => (
        !clavesNuevas.has(item.claveAcceso)
        && (!item.claveAcceso || !clavesYaGuardadas.has(item.claveAcceso))
      )),
      ...itemsNuevosDisponibles,
    ]
    const itemsCombinadosPorClave = new Map<string, any>()
    const itemsCombinadosSinClave: any[] = []
    for (const item of itemsCandidatos) {
      if (typeof item.claveAcceso === 'string' && item.claveAcceso.length > 0) {
        itemsCombinadosPorClave.set(item.claveAcceso, item)
      } else {
        itemsCombinadosSinClave.push(item)
      }
    }
    const itemsCombinados = [...itemsCombinadosPorClave.values(), ...itemsCombinadosSinClave]

    const itemsPorCliente = new Map<string, { ruc: string; nombre: string | null; items: any[] }>()
    for (const item of itemsCombinados) {
      const contribuyenteRuc = String(
        item.contribuyenteRuc ?? item.clienteIdentificacion ?? ''
      ).trim()
      const actual = itemsPorCliente.get(contribuyenteRuc) ?? {
        ruc: contribuyenteRuc,
        nombre: null,
        items: [],
      }
      actual.nombre = actual.nombre ?? item.contribuyenteNombre ?? null
      actual.items.push(item)
      itemsPorCliente.set(contribuyenteRuc, actual)
    }

    const ahora = new Date().toISOString()
    for (const [contribuyenteRuc, grupo] of itemsPorCliente) {
      const datosEnviados = grupo.items.find((item: any) => item.datosContribuyente)?.datosContribuyente ?? null
      const datosOficiales = datosEnviados && Object.keys(datosEnviados).length > 0
        ? datosEnviados
        : await consultarDatosOficiales(contribuyenteRuc) ?? {}
      const { error } = await admin.from('borradores_analisis').upsert(
        {
          usuario_id: usuario.id,
          cliente_identificacion: contribuyenteRuc,
          contribuyente_id: null,
          contribuyente_ruc: contribuyenteRuc,
          contribuyente_nombre: grupo.nombre,
          datos: {
            contribuyenteRuc,
            contribuyenteNombre: grupo.nombre,
            contribuyente: datosOficiales,
            items: grupo.items,
          },
          updated_at: ahora,
        },
        { onConflict: 'usuario_id,contribuyente_ruc' }
      )
      if (error) throw error
    }

    // Elimina filas antiguas que quedaron con otra clave después de agrupar
    // borradores previamente almacenados bajo la clave vacía.
    const clavesClientes = new Set(itemsPorCliente.keys())
    const clavesObsoletas = (borradoresActuales ?? [])
      .map((borrador: any) => String(
        borrador.contribuyente_ruc ?? borrador.cliente_identificacion ?? ''
      ).trim())
      .filter((clienteIdentificacion: string) => !clavesClientes.has(clienteIdentificacion))
    for (const contribuyenteRuc of new Set(clavesObsoletas)) {
      const { error } = await admin
        .from('borradores_analisis')
        .delete()
        .eq('usuario_id', usuario.id)
        .eq('contribuyente_ruc', contribuyenteRuc)
      if (error) throw error
    }

    await registrarLog(admin, {
      usuarioId: usuario.id,
      rolActor: 'usuario',
      accion: 'INGESTA_LOTE_TEMPORAL',
      entidad: 'comprobantes_temporales',
      detalle: { cantidad_recibida: lote.length, total_disponibles: itemsCombinados.length },
    })

    return new Response(
      JSON.stringify({ success: true, total_disponibles: itemsCombinados.length }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
    )
  } catch (error) {
    const msg = describirError(error)
    return new Response(JSON.stringify({ error: msg }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  }
})
