// admin-crear-usuario
// Solo accesible por usuarios con perfiles.es_superadmin = true.
// Permite al administrador crear nuevos usuarios en el sistema y asignarles vigencia de suscripción por pago.
import { corsHeaders } from '../_shared/cors.ts'
import { crearClienteAdmin, obtenerUsuarioDesdeRequest, esSuperadmin, registrarLog } from '../_shared/auth.ts'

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
        entidad: 'admin-crear-usuario',
        detalle: { razon: 'Usuario no es superadmin' },
      }).catch(() => {})

      return new Response(JSON.stringify({ error: 'Acceso no autorizado. Se requiere rol de superadmin.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { email, password, nombre_completo, plan, dias_vigencia, monto_pago } = await req.json()

    if (!email || typeof email !== 'string' || !email.includes('@')) {
      return new Response(JSON.stringify({ error: 'El correo electrónico es inválido o requerido' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (!password || typeof password !== 'string' || password.length < 6) {
      return new Response(JSON.stringify({ error: 'La contraseña debe tener al menos 6 caracteres' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const dias = Number(dias_vigencia)
    if (isNaN(dias) || dias <= 0) {
      return new Response(JSON.stringify({ error: 'dias_vigencia debe ser un número entero mayor a 0' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // 1. Crear usuario en Auth de Supabase
    const { data: userData, error: createError } = await admin.auth.admin.createUser({
      email: email.trim().toLowerCase(),
      password,
      email_confirm: true,
      user_metadata: {
        nombre_completo: nombre_completo ? String(nombre_completo).trim() : '',
      },
    })

    if (createError) {
      const isDuplicate = createError.message?.toLowerCase().includes('already registered') ||
                          createError.message?.toLowerCase().includes('duplicate') ||
                          createError.status === 422
      return new Response(
        JSON.stringify({
          error: isDuplicate
            ? 'El correo ingresado ya se encuentra registrado en el sistema.'
            : createError.message,
        }),
        {
          status: isDuplicate ? 409 : 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    const nuevoUsuario = userData.user
    if (!nuevoUsuario) {
      return new Response(JSON.stringify({ error: 'No se pudo crear el usuario en el servicio de autenticación' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // 2. Crear o actualizar perfil
    const { error: perfilError } = await admin.from('perfiles').upsert({
      id: nuevoUsuario.id,
      es_superadmin: false,
      nombre_completo: nombre_completo ? String(nombre_completo).trim() : null,
      created_at: new Date().toISOString(),
    })

    if (perfilError) {
      console.error('Error al crear perfil:', perfilError)
    }

    // 3. Crear suscripción activa con fecha de vencimiento
    const fechaInicio = new Date()
    const fechaFin = new Date(fechaInicio.getTime() + dias * 24 * 60 * 60 * 1000)

    const { error: suscripcionError } = await admin.from('suscripciones').upsert({
      usuario_id: nuevoUsuario.id,
      estado: 'activa',
      plan: plan ? String(plan).trim() : 'personalizado',
      fecha_inicio: fechaInicio.toISOString(),
      fecha_fin: fechaFin.toISOString(),
      actualizado_por: usuario.id,
      updated_at: new Date().toISOString(),
    })

    if (suscripcionError) {
      console.error('Error al registrar suscripción:', suscripcionError)
      throw suscripcionError
    }

    // 4. Registrar auditoría en logs_actividad
    await registrarLog(admin, {
      usuarioId: usuario.id,
      rolActor: 'superadmin',
      accion: 'CREAR_USUARIO_CON_SUSCRIPCION',
      entidad: 'usuario',
      entidadId: nuevoUsuario.id,
      detalle: {
        email: nuevoUsuario.email,
        nombre_completo,
        plan: plan || 'personalizado',
        dias_vigencia: dias,
        monto_pago: monto_pago ? Number(monto_pago) : null,
        fecha_inicio: fechaInicio.toISOString(),
        fecha_fin: fechaFin.toISOString(),
      },
    })

    return new Response(
      JSON.stringify({
        success: true,
        usuario: {
          id: nuevoUsuario.id,
          email: nuevoUsuario.email,
          nombre_completo: nombre_completo ? String(nombre_completo).trim() : null,
          plan: plan || 'personalizado',
          fecha_inicio: fechaInicio.toISOString(),
          fecha_fin: fechaFin.toISOString(),
          dias_vigencia: dias,
        },
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    )
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    return new Response(JSON.stringify({ error: msg }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  }
})
