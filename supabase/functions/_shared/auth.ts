import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

export function crearClienteAdmin() {
  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}

type ClienteAdmin = ReturnType<typeof crearClienteAdmin>

export async function obtenerUsuarioDesdeRequest(req: Request) {
  const authHeader = req.headers.get('Authorization') ?? ''
  const token = authHeader.replace('Bearer ', '')
  if (!token) return { usuario: null, error: 'Falta token de autorización' }

  const admin = crearClienteAdmin()
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data?.user) return { usuario: null, error: 'Token inválido o expirado' }
  return { usuario: data.user, error: null }
}

export async function esSuperadmin(admin: ClienteAdmin, usuarioId: string) {
  const { data } = await admin
    .from('perfiles')
    .select('es_superadmin')
    .eq('id', usuarioId)
    .maybeSingle()
  return data?.es_superadmin === true
}

export async function tieneSuscripcionActiva(admin: ClienteAdmin, usuarioId: string) {
  const { data } = await admin
    .from('suscripciones')
    .select('id')
    .eq('usuario_id', usuarioId)
    .eq('estado', 'activa')
    .gt('fecha_fin', new Date().toISOString())
    .limit(1)
  return (data?.length ?? 0) > 0
}

export async function registrarLog(
  admin: ClienteAdmin,
  params: {
    usuarioId: string | null
    rolActor: 'usuario' | 'superadmin' | 'sistema'
    accion: string
    entidad?: string
    entidadId?: string
    detalle?: unknown
  }
) {
  const { error: logError } = await admin.from('logs_actividad').insert({
    usuario_id: params.usuarioId,
    rol_actor: params.rolActor,
    accion: params.accion,
    entidad: params.entidad ?? null,
    entidad_id: params.entidadId ?? null,
    detalle: params.detalle ?? null,
  })
  if (logError) {
    console.error('Error registrando log de actividad:', logError)
  }
}

export async function actualizarPasswordUsuario(
  admin: ClienteAdmin,
  usuarioId: string,
  nuevaPassword: string
): Promise<{ success: boolean; error?: string }> {
  const { error } = await admin.auth.admin.updateUserById(usuarioId, { password: nuevaPassword })
  if (error) return { success: false, error: error.message }
  return { success: true }
}
