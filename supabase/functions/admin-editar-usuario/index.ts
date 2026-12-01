// admin-editar-usuario
// Solo accesible por usuarios con perfiles.es_superadmin = true.
// Permite editar datos básicos, contraseña, plan y vigencia de cualquier usuario.
import { corsHeaders } from '../_shared/cors.ts'
import { crearClienteAdmin, obtenerUsuarioDesdeRequest, esSuperadmin, registrarLog } from '../_shared/auth.ts'

const PLANES_VALIDOS = ['basico', 'pro', 'empresarial', 'personalizado']

/** Normaliza un plan quitando tildes y convirtiendo a minúsculas */
function normalizarPlan(valor: string): string {
  return valor.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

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
      await registrarLog(admin, {
        usuarioId: usuario.id,
        rolActor: 'usuario',
        accion: 'INTENTO_ACCESO_NO_AUTORIZADO',
        entidad: 'admin-editar-usuario',
        detalle: { razon: 'Usuario no es superadmin' },
      }).catch(() => {})

      return new Response(JSON.stringify({ error: 'Acceso no autorizado. Se requiere rol de superadmin.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const {
      usuario_id,
      email,
      nombre_completo,
      nueva_password,
      confirmar_password,
      plan,
      dias_vigencia,
      monto_pago,
    } = await req.json()

    if (!usuario_id) {
      return new Response(JSON.stringify({ error: 'usuario_id es requerido' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Validaciones
    const cambios: string[] = []

    // 1. Validar email si viene
    if (email !== undefined) {
      if (!email || typeof email !== 'string' || !email.includes('@')) {
        return new Response(JSON.stringify({ error: 'El correo electrónico es inválido' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
    }

    // 2. Validar contraseña si viene
    if (nueva_password !== undefined || confirmar_password !== undefined) {
      if (!nueva_password || !confirmar_password) {
        return new Response(JSON.stringify({ error: 'Ambos campos de contraseña son requeridos' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
      if (nueva_password !== confirmar_password) {
        return new Response(JSON.stringify({ error: 'Las contraseñas no coinciden' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
      if (typeof nueva_password !== 'string' || nueva_password.length < 6) {
        return new Response(JSON.stringify({ error: 'La contraseña debe tener al menos 6 caracteres' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
      cambios.push('password')
    }

    // 3. Validar plan si viene
    let planNormalizado: string | undefined
    if (plan !== undefined) {
      planNormalizado = normalizarPlan(String(plan))
      if (!PLANES_VALIDOS.includes(planNormalizado)) {
        return new Response(JSON.stringify({ error: 'Plan inválido. Debe ser uno de: Básico, Pro, Empresarial, Personalizado' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
      cambios.push('plan')
    }

    // 4. Validar dias_vigencia si viene
    if (dias_vigencia !== undefined) {
      const dias = Number(dias_vigencia)
      if (isNaN(dias) || dias <= 0 || dias > 3650) {
        return new Response(JSON.stringify({ error: 'dias_vigencia debe ser un número entre 1 y 3650' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
      cambios.push('vigencia')
    }

    // Obtener estado actual en Auth y suscripción para evitar cambios innecesarios y registrar auditoría
    const { data: authActualData, error: authActualError } = await admin.auth.admin.getUserById(usuario_id)
    if (authActualError || !authActualData?.user) {
      return new Response(JSON.stringify({ error: 'Usuario no encontrado en autenticación' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const emailActual = (authActualData.user.email ?? '').trim().toLowerCase()
    const emailNuevo = email !== undefined ? String(email).trim().toLowerCase() : undefined
    const emailCambio = emailNuevo !== undefined && emailNuevo !== emailActual
    if (emailCambio) cambios.push('email')
    if (nombre_completo !== undefined) cambios.push('nombre_completo')

    const { data: suscripcionActual } = await admin
      .from('suscripciones')
      .select('id, plan, fecha_inicio, fecha_fin, estado')
      .eq('usuario_id', usuario_id)
      .maybeSingle()

    // === EJECUTAR CAMBIOS EN ORDEN ===

    // A. Actualizar Auth (solo si email cambió realmente y/o si se envió nueva contraseña)
    if (emailCambio || cambios.includes('password')) {
      const authUpdate: { email?: string; email_confirm?: boolean; password?: string } = {}
      if (emailCambio) {
        authUpdate.email = emailNuevo
        authUpdate.email_confirm = true
      }
      if (cambios.includes('password')) {
        authUpdate.password = nueva_password!
      }

      const { error: authError } = await admin.auth.admin.updateUserById(usuario_id, authUpdate)
      if (authError) {
        const isDuplicate = authError.message?.toLowerCase().includes('already registered') ||
                            authError.message?.toLowerCase().includes('duplicate') ||
                            authError.status === 422
        return new Response(JSON.stringify({
          error: isDuplicate
            ? 'El correo ingresado ya se encuentra registrado en el sistema.'
            : authError.message,
        }), {
          status: isDuplicate ? 409 : 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
    }

    // B. Actualizar perfil (nombre_completo)
    if (nombre_completo !== undefined) {
      const { error: perfilError } = await admin.from('perfiles').upsert({
        id: usuario_id,
        nombre_completo: nombre_completo ? String(nombre_completo).trim() : null,
      })
      if (perfilError) console.error('Error al actualizar perfil:', perfilError)
    }

    // C. Actualizar/crear suscripción (plan y/o vigencia)
    if (cambios.includes('plan') || cambios.includes('vigencia')) {
      const fechaInicio = suscripcionActual?.fecha_inicio ? new Date(suscripcionActual.fecha_inicio) : new Date()
      const fechaFin = cambios.includes('vigencia')
        ? new Date(Date.now() + Number(dias_vigencia) * 24 * 60 * 60 * 1000)
        : suscripcionActual?.fecha_fin
          ? new Date(suscripcionActual.fecha_fin)
          : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)

      const payloadSuscripcion = {
        usuario_id,
        estado: 'activa',
        plan: planNormalizado ?? suscripcionActual?.plan ?? 'personalizado',
        fecha_inicio: fechaInicio.toISOString(),
        fecha_fin: fechaFin.toISOString(),
        actualizado_por: usuario.id,
        updated_at: new Date().toISOString(),
      }

      const { error: suscripcionError } = suscripcionActual?.id
        ? await admin.from('suscripciones').update(payloadSuscripcion).eq('id', suscripcionActual.id)
        : await admin.from('suscripciones').insert(payloadSuscripcion)

      if (suscripcionError) throw suscripcionError
    }

    // === AUDITORÍA ===
    await registrarLog(admin, {
      usuarioId: usuario.id,
      rolActor: 'superadmin',
      accion: 'EDITAR_USUARIO_COMPLETO',
      entidad: 'usuario',
      entidadId: usuario_id,
      detalle: {
        cambios,
        anterior: {
          plan: suscripcionActual?.plan,
          fecha_fin: suscripcionActual?.fecha_fin,
          estado: suscripcionActual?.estado,
        },
        nuevo: {
          email,
          nombre_completo,
          plan: planNormalizado ?? plan,
          dias_vigencia,
          monto_pago: monto_pago ? Number(monto_pago) : null,
        },
      },
    })

    // === DEVOLVER USUARIO ACTUALIZADO (shape compatible con admin-listar-usuarios) ===
    const { data: authUser } = await admin.auth.admin.getUserById(usuario_id)
    const { data: perfil } = await admin.from('perfiles').select('nombre_completo, es_superadmin').eq('id', usuario_id).maybeSingle()
    const { data: suscripcion } = await admin.from('suscripciones').select('id, estado, plan, fecha_inicio, fecha_fin').eq('usuario_id', usuario_id).maybeSingle()

    const ahora = Date.now()
    let diasRestantes: number | null = null
    let expirada = false
    if (suscripcion?.fecha_fin) {
      const finMs = new Date(suscripcion.fecha_fin).getTime()
      const diffDias = Math.ceil((finMs - ahora) / (1000 * 60 * 60 * 24))
      diasRestantes = diffDias
      expirada = diffDias <= 0
    }

    return new Response(JSON.stringify({
      success: true,
      usuario: {
        id: usuario_id,
        email: authUser.user?.email ?? email,
        nombre_completo: perfil?.nombre_completo ?? authUser.user?.user_metadata?.nombre_completo ?? null,
        es_superadmin: perfil?.es_superadmin ?? false,
        plan: suscripcion?.plan ?? plan ?? 'personalizado',
        fecha_inicio: suscripcion?.fecha_inicio,
        fecha_fin: suscripcion?.fecha_fin,
        dias_restantes: diasRestantes,
        expirada,
      },
    }), {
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
