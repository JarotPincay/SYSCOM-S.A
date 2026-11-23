"use client";

import { FormEvent, Fragment, useCallback, useEffect, useRef, useState } from "react";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

type Session = {
  access_token: string;
  refresh_token?: string;
  expires_at?: number;
  user: { id: string; email?: string };
};
type Contribuyente = {
  id: string;
  ruc: string;
  razon_social: string | null;
  estado: string | null;
  regimen: string | null;
  actividad_principal: string | null;
  obligado_contabilidad: string | null;
  tipo_contribuyente: string | null;
  categoria: string | null;
  agente_retencion: string | null;
  contribuyente_especial: string | null;
  fecha_inicio_actividades: string | null;
  fecha_actualizacion: string | null;
  fecha_cese_actividades: string | null;
  fecha_reinicio_actividades: string | null;
  datos_oficiales: Record<string, unknown> | null;
};
type Factura = {
  id: string;
  cliente_id: string | null;
  clave_acceso: string | null;
  nombre_guardado: string | null;
  fecha_emision: string | null;
  ruc_emisor: string | null;
  razon_social: string | null;
  contribuyente_ruc: string | null;
  tipo_comprobante: string | null;
  estado_extraccion: string | null;
  estado_analisis: string | null;
  motivo_fallo: string | null;
  guardado_en: string | null;
  contribuyente_id: string | null;
  xml_original: string | null;
  xml_parseado: Record<string, unknown> | null;
  facturas_totales: FacturaTotales | FacturaTotales[] | null;
  facturas_impuestos: Array<{
    tarifa: number;
    base_imponible: number;
    valor: number;
  }>;
  facturas_detalle: Array<{
    descripcion: string | null;
    cantidad: number | null;
    precio_unitario: number | null;
    subtotal: number | null;
  }>;
};
type FacturaTotales = {
  retencion_renta: number | null;
  retencion_iva: number | null;
  importe_total: number | null;
};
type Borrador = {
  id: string;
  claveAcceso: string | null;
  ruc: string | null;
  razonSocial: string | null;
  fecha: string | null;
  contribuyenteRuc: string | null;
  xmlRecibido: boolean;
  xmlString: string | null;
  recibidoEn: string | null;
  datosContribuyente: Record<string, unknown> | null;
  motivoFallo: string | null;
};
type OpcionContribuyenteBorrador = {
  ruc: string;
  contribuyente: Contribuyente | undefined;
  razonSocial: string | null;
  datosOficiales: Record<string, unknown> | null;
};
type ResumenCompraMensual = {
  id: string;
  cliente_id: string;
  periodo_mes: string;
  comprobantes_count: number;
  base_compras: number | string;
  iva_compras: number | string;
  total_compras: number | string;
  retencion_iva: number | string;
  retencion_renta: number | string;
  base_nota_credito: number | string;
  iva_nota_credito: number | string;
  base_nota_debito: number | string;
  iva_nota_debito: number | string;
  detalle_tarifas: Array<{ tarifa: number; base: number; iva: number }>;
};
type ResumenCompraLote = Omit<ResumenCompraMensual, "id" | "cliente_id">;
type XmlPreview = {
  tipoComprobante: string | null;
  compradorNombre: string | null;
  compradorIdentificacion: string | null;
  base: number | null;
  iva: number | null;
  retencion: number | null;
  retencionRenta: number | null;
  retencionIva: number | null;
  totalNeto: number | null;
  impuestos: Array<{ codigo: string | null; tarifa: number; base: number; valor: number }>;
  retenciones: Array<{
    codigo: string | null;
    codigoRetencion: string | null;
    base: number | null;
    porcentaje: number | null;
    valor: number;
  }>;
  productos: Array<{ descripcion: string; base: number | null; tarifa: number | null; iva: number | null }>;
};
type Cliente = {
  id: string;
  contribuyente_id: string | null;
  ruc: string | null;
  razon_social: string;
  correo: string | null;
  telefono: string | null;
  tipo_declaracion: "mensual" | "semestral" | "anual";
  notas: string | null;
  activo: boolean;
};
type SeguimientoCliente = {
  id: string;
  cliente_id: string;
  tipo_declaracion: string;
  periodo_inicio: string;
  periodo_fin: string;
  estado: "pendiente" | "en_revision" | "declarado";
  fecha_declaracion: string | null;
  notas: string | null;
};
type CambioEstadoDeclaracion = {
  cliente: Cliente;
  estadoActual: "pendiente" | "declarado";
};
type AvisoComprobantesNuevos = {
  cliente: Cliente | null;
  clavesAcceso: string[];
  contribuyenteRuc: string | null;
  contribuyenteNombre: string | null;
};
type UsuarioAdmin = {
  id: string;
  email: string;
  nombre_completo: string | null;
  es_superadmin: boolean;
  created_at: string;
  suscripcion: {
    id: string;
    estado: "activa" | "inactiva" | "vencida" | "suspendida_admin";
    plan: string | null;
    fecha_inicio: string | null;
    fecha_fin: string | null;
    dias_restantes: number | null;
    expirada: boolean;
  } | null;
};
type ComprobanteFacturador = {
  id: string;
  cliente_id: string | null;
  contribuyente_id: string | null;
  clave_autorizacion: string;
  fecha_emision: string;
  tipo_comprobante: string;
  numero_comprobante: string | null;
  identificacion_receptor: string | null;
  razon_social_receptor: string | null;
  valor_total: number;
  subtotal_0: number | null;
  subtotal_iva: number | null;
  valor_iva: number | null;
  retencion_renta: number | null;
  retencion_iva: number | null;
  impuestos: Array<{ tarifa: number; base_imponible: number; valor: number }>;
};
type ConsultaFacturador = {
  id: string;
  cliente_id: string | null;
  contribuyente_id: string;
  periodo_inicio: string;
  periodo_fin: string;
  estado: "completada" | "parcial";
  comprobantes_count: number;
  total_ventas: number | string;
  totales_mensuales: Record<string, number | string>;
  consultado_en: string;
};
type FacturadorInvoice = {
  date: string;
  document_type: string;
  number: string;
  identification: string;
  name: string;
  access_key: string;
  total: string;
  download_error: string | null;
  analysis?: {
    subtotal_0?: number | null;
    subtotal_iva?: number | null;
    valor_iva?: number | null;
    retencion_renta?: number | null;
    retencion_iva?: number | null;
    impuestos?: Array<{ tarifa: number; base_imponible: number; valor: number }>;
  };
};
type FacturadorResult = {
  detail?: string;
  consulta_id: string | null;
  period_start: string;
  period_end: string;
  visible_invoice_count?: number;
  invoices: FacturadorInvoice[];
  sales_total: number;
  monthly_totals: Record<string, number>;
  pagination_complete: boolean;
  pagination_note: string;
  persistence_error?: string | null;
};

function fechaEcuador() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  return {
    year: Number(parts.find((part) => part.type === "year")?.value),
    month: Number(parts.find((part) => part.type === "month")?.value),
    day: Number(parts.find((part) => part.type === "day")?.value),
  };
}

type FechaDeclaracion = { fecha: string; periodoInicio: string; periodoFin: string };

function fechaIsoDesdeUTC(year: number, month: number, day: number) {
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
}

function novenoDigitoRuc(ruc: string | null) {
  const digits = ruc?.replace(/\D/g, "") ?? "";
  return digits.length === 10 || digits.length === 13 ? Number(digits[8]) : null;
}

function fechaMaximaDeclaracion(
  tipo: Cliente["tipo_declaracion"],
  ruc: string | null,
  hoy = fechaEcuador(),
): FechaDeclaracion | null {
  const digito = novenoDigitoRuc(ruc);
  if (digito === null || !Number.isInteger(digito)) return null;
  const dia = digito === 0 ? 28 : digito * 2 + 8;
  const hoyUtc = Date.UTC(hoy.year, hoy.month - 1, hoy.day);
  const periodo = (year: number, month: number) => ({
    periodoInicio: fechaIsoDesdeUTC(year, month, 1),
    periodoFin: fechaIsoDesdeUTC(year, month + 1, 0),
  });

  if (tipo === "mensual") {
    let year = hoy.year;
    let month = hoy.month;
    if (hoy.day > dia) {
      month += 1;
      if (month > 12) {
        month = 1;
        year += 1;
      }
    }
    const declaredMonth = month === 1 ? 12 : month - 1;
    const declaredYear = month === 1 ? year - 1 : year;
    return {
      fecha: fechaIsoDesdeUTC(year, month, dia),
      ...periodo(declaredYear, declaredMonth),
    };
  }

  if (tipo === "semestral") {
    const candidates = [
      { year: hoy.year, month: 1, periodYear: hoy.year - 1, periodMonth: 7 },
      { year: hoy.year, month: 7, periodYear: hoy.year, periodMonth: 1 },
      { year: hoy.year + 1, month: 1, periodYear: hoy.year, periodMonth: 7 },
    ];
    const next = candidates.find(({ year, month }) => (
      Date.UTC(year, month - 1, dia) >= hoyUtc
    ));
    if (!next) return null;
    const startMonth = next.periodMonth;
    const endMonth = startMonth + 5;
    return {
      fecha: fechaIsoDesdeUTC(next.year, next.month, dia),
      periodoInicio: fechaIsoDesdeUTC(next.periodYear, startMonth, 1),
      periodoFin: fechaIsoDesdeUTC(next.periodYear, endMonth + 1, 0),
    };
  }

  const digits = ruc?.replace(/\D/g, "") ?? "";
  const thirdDigit = Number(digits[2]);
  const annualMonth = digits.length === 13 && thirdDigit === 6
    ? 5
    : digits.length === 13 && thirdDigit === 9
      ? 4
      : 3;
  const annualDay = digits.length === 13 && thirdDigit === 6 ? 20 : dia;
  const year = hoy.month < annualMonth || (hoy.month === annualMonth && hoy.day <= annualDay)
    ? hoy.year
    : hoy.year + 1;
  return {
    fecha: fechaIsoDesdeUTC(year, annualMonth, annualDay),
    periodoInicio: fechaIsoDesdeUTC(year - 1, 1, 1),
    periodoFin: fechaIsoDesdeUTC(year - 1, 12, 31),
  };
}

function diasHastaFecha(fecha: string, hoy = fechaEcuador()) {
  const [year, month, day] = fecha.split("-").map(Number);
  return Math.round((Date.UTC(year, month - 1, day) - Date.UTC(hoy.year, hoy.month - 1, hoy.day)) / 86_400_000);
}

function ayerEcuadorISO() {
  const { year, month, day } = fechaEcuador();
  return new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
}

function mesNumeroDesdeClave(clave: string) {
  const month = Number(clave.split("-").at(-1));
  return Number.isInteger(month) && month >= 1 && month <= 12 ? month : null;
}

function mesClaveDesdeFecha(value: string | null | undefined) {
  if (!value?.trim()) return null;
  const date = value.trim();
  const isoDate = date.match(/^(\d{4})-(\d{2})/);
  if (isoDate) return `${isoDate[1]}-${isoDate[2]}`;
  const localDate = date.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\b|T|\s)/);
  if (!localDate) return null;
  const month = Number(localDate[2]);
  return month >= 1 && month <= 12
    ? `${localDate[3]}-${String(month).padStart(2, "0")}`
    : null;
}

function fechaOrdenable(value: string | null | undefined) {
  if (!value?.trim()) return 0;
  const date = value.trim();
  const isoDate = date.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoDate) return Date.UTC(Number(isoDate[1]), Number(isoDate[2]) - 1, Number(isoDate[3]));
  const localDate = date.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (!localDate) return 0;
  return Date.UTC(Number(localDate[3]), Number(localDate[2]) - 1, Number(localDate[1]));
}

function etiquetaMesComprobantes(value: string | null | undefined) {
  const monthKey = mesClaveDesdeFecha(value);
  if (!monthKey) return "MES SIN FECHA";
  const [year, month] = monthKey.split("-").map(Number);
  const monthName = new Intl.DateTimeFormat("es-EC", {
    month: "long",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
  return `--- ${monthName} ${year} ---`;
}

function crearResumenesCompras(borradores: Borrador[]) {
  type ResumenMutable = Omit<ResumenCompraLote, "periodo_mes" | "detalle_tarifas"> & {
    periodo_mes: string;
    comprobantes_count: number;
    base_compras: number;
    iva_compras: number;
    total_compras: number;
    retencion_iva: number;
    retencion_renta: number;
    base_nota_credito: number;
    iva_nota_credito: number;
    base_nota_debito: number;
    iva_nota_debito: number;
    detalle_tarifas: Map<number, { tarifa: number; base: number; iva: number }>;
  };
  const resumenes = new Map<string, ResumenMutable>();
  const clavesAcceso: string[] = [];
  const clavesProcesadas = new Set<string>();
  let noProcesables = 0;
  const redondear = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

  for (const borrador of borradores) {
    const clave = borrador.claveAcceso;
    if (!clave || !/^\d{49}$/.test(clave) || !borrador.xmlRecibido || borrador.motivoFallo) {
      noProcesables += 1;
      continue;
    }
    if (clavesProcesadas.has(clave)) continue;

    const mes = mesClaveDesdeFecha(borrador.fecha);
    const preview = analizarXmlTemporal(borrador.xmlString, clave);
    if (!mes || !preview) {
      noProcesables += 1;
      continue;
    }

    clavesProcesadas.add(clave);
    const periodo = `${mes}-01`;
    const summary = resumenes.get(mes) ?? {
      periodo_mes: periodo,
      comprobantes_count: 0,
      base_compras: 0,
      iva_compras: 0,
      total_compras: 0,
      retencion_iva: 0,
      retencion_renta: 0,
      base_nota_credito: 0,
      iva_nota_credito: 0,
      base_nota_debito: 0,
      iva_nota_debito: 0,
      detalle_tarifas: new Map<number, { tarifa: number; base: number; iva: number }>(),
    };
    const tipo = preview.tipoComprobante;
    const codigo = clave.slice(8, 10);
    const notaCredito = tipo === "NOTA_CREDITO" || codigo === "04";
    const notaDebito = tipo === "NOTA_DEBITO" || codigo === "05";
    const retencion = tipo === "RETENCION" || codigo === "07";
    const impuestosIva = preview.impuestos.some((tax) => tax.codigo === "2")
      ? preview.impuestos.filter((tax) => tax.codigo === "2")
      : preview.impuestos.filter((tax) => tax.codigo === null);
    const ivaImpuestos = impuestosIva.filter((tax) => tax.tarifa > 0);
    const baseFactura = impuestosIva.length
      ? impuestosIva.reduce((total, tax) => total + tax.base, 0)
      : preview.base ?? 0;
    const ivaFactura = ivaImpuestos.reduce((total, tax) => total + tax.valor, 0);

    summary.comprobantes_count += 1;
    if (notaCredito) {
      summary.base_nota_credito = redondear(summary.base_nota_credito + Math.abs(baseFactura));
      summary.iva_nota_credito = redondear(summary.iva_nota_credito + Math.abs(ivaFactura));
    } else if (notaDebito) {
      summary.base_nota_debito = redondear(summary.base_nota_debito + Math.abs(baseFactura));
      summary.iva_nota_debito = redondear(summary.iva_nota_debito + Math.abs(ivaFactura));
    } else if (retencion) {
      summary.retencion_iva = redondear(summary.retencion_iva + (preview.retencionIva ?? 0));
      summary.retencion_renta = redondear(summary.retencion_renta + (preview.retencionRenta ?? 0));
    } else {
      summary.base_compras = redondear(summary.base_compras + baseFactura);
      summary.iva_compras = redondear(summary.iva_compras + ivaFactura);
      summary.total_compras = redondear(summary.total_compras + (preview.totalNeto ?? baseFactura + ivaFactura));
      for (const tax of impuestosIva) {
        const detail = summary.detalle_tarifas.get(tax.tarifa) ?? { tarifa: tax.tarifa, base: 0, iva: 0 };
        detail.base = redondear(detail.base + tax.base);
        if (tax.tarifa > 0) detail.iva = redondear(detail.iva + tax.valor);
        summary.detalle_tarifas.set(tax.tarifa, detail);
      }
    }
    resumenes.set(mes, summary);
    clavesAcceso.push(clave);
  }

  return {
    clavesAcceso,
    noProcesables,
    resumenes: [...resumenes.values()].map((summary) => ({
      ...summary,
      detalle_tarifas: [...summary.detalle_tarifas.values()],
    })),
  };
}

function separarFechaHora(value: string | null | undefined) {
  if (!value) return { fecha: "—", hora: null };
  const separatorIndex = value.indexOf("T");
  if (separatorIndex > 0) {
    const hora = value.slice(separatorIndex + 1);
    if (/^\d{1,2}:\d{2}/.test(hora)) {
      return { fecha: value.slice(0, separatorIndex), hora };
    }
  }

  const match = value.match(/^(.+?)\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?m\.?)?)$/i);
  return match ? { fecha: match[1], hora: match[2] } : { fecha: value, hora: null };
}

function etiquetaMesDesdeClave(clave: string, currentYear: number, monthNames: string[]) {
  const parts = clave.split("-");
  const year = parts.length === 2 ? Number(parts[0]) : currentYear;
  const month = mesNumeroDesdeClave(clave);
  return month && Number.isInteger(year)
    ? `${monthNames[month - 1]} ${year}`
    : `Mes ${clave}`;
}

async function supabaseAuth(email: string, password: string): Promise<Session> {
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error("Configura NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY.");
  }
  const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: supabaseAnonKey },
    body: JSON.stringify({ email, password }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error_description ?? "No se pudo iniciar sesión.");
  return data;
}

async function supabaseRefreshSession(refreshToken: string | undefined): Promise<Session> {
  if (!refreshToken) {
    throw new Error("La sesión venció. Cierra sesión e inicia nuevamente para guardar el cliente.");
  }
  const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: supabaseAnonKey },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  const data = await response.json() as Partial<Session> & {
    error_description?: string;
    msg?: string;
  };
  if (!response.ok) {
    throw new Error(data.error_description ?? data.msg ?? "No se pudo renovar la sesión de Supabase.");
  }
  if (!data.access_token || !data.refresh_token || !data.user?.id) {
    throw new Error("Supabase devolvió una sesión renovada incompleta.");
  }
  return data as Session;
}

async function verificarEsSuperadmin(token: string, userId: string): Promise<boolean> {
  try {
    const response = await fetch(
      `${supabaseUrl}/rest/v1/perfiles?id=eq.${encodeURIComponent(userId)}&select=es_superadmin`,
      { headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${token}` } }
    );
    if (!response.ok) return false;
    const data = await response.json() as Array<{ es_superadmin: boolean }>;
    return Boolean(data?.[0]?.es_superadmin);
  } catch {
    return false;
  }
}

async function cargarUsuariosAdminApi(token: string): Promise<UsuarioAdmin[]> {
  const response = await fetch(`${supabaseUrl}/functions/v1/admin-listar-usuarios`, {
    headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || "No se pudo cargar la lista de usuarios.");
  }
  const data = await response.json() as { success: boolean; usuarios: UsuarioAdmin[] };
  return data.usuarios ?? [];
}

async function crearUsuarioAdminApi(
  token: string,
  payload: {
    email: string;
    password: string;
    nombre_completo: string;
    plan: string;
    dias_vigencia: number;
    monto_pago?: number;
  }
) {
  const response = await fetch(`${supabaseUrl}/functions/v1/admin-crear-usuario`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || "Error al crear el usuario.");
  }
  return data;
}

async function extenderSuscripcionAdminApi(
  token: string,
  payload: {
    usuario_id: string;
    estado: string;
    plan?: string;
    fecha_inicio?: string;
    fecha_fin: string;
  }
) {
  const response = await fetch(`${supabaseUrl}/functions/v1/admin-actualizar-suscripcion`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || "Error al actualizar la suscripción.");
  }
  return data;
}

async function cargarContribuyentes(token: string): Promise<Contribuyente[]> {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/contribuyentes?select=id,ruc,razon_social,estado,regimen,actividad_principal,obligado_contabilidad,tipo_contribuyente,categoria,agente_retencion,contribuyente_especial,fecha_inicio_actividades,fecha_actualizacion,fecha_cese_actividades,fecha_reinicio_actividades,datos_oficiales&order=actualizado_en.desc`,
    { headers: { apikey: supabaseAnonKey, Authorization: ["Bearer ", token].join("") } },
  );
  if (!response.ok) throw new Error("No se pudieron cargar los contribuyentes.");
  const rows = await response.json() as Contribuyente[];
  return rows.map((row) => {
    const official = row.datos_oficiales ?? {};
    return {
      ...row,
      estado: row.estado ?? stringValue(official.estadoContribuyenteRuc),
      regimen: row.regimen ?? stringValue(official.regimen),
      actividad_principal: row.actividad_principal ?? stringValue(official.actividadEconomicaPrincipal),
      obligado_contabilidad: row.obligado_contabilidad ?? stringValue(official.obligadoLlevarContabilidad),
      tipo_contribuyente: row.tipo_contribuyente ?? stringValue(official.tipoContribuyente),
      categoria: row.categoria ?? stringValue(official.categoria),
      agente_retencion: row.agente_retencion ?? stringValue(official.agenteRetencion),
      contribuyente_especial: row.contribuyente_especial ?? stringValue(official.contribuyenteEspecial),
      fecha_inicio_actividades: row.fecha_inicio_actividades ?? stringValue(official.fechaInicioActividades),
      fecha_actualizacion: row.fecha_actualizacion ?? stringValue(official.fechaActualizacion),
      fecha_cese_actividades: row.fecha_cese_actividades ?? stringValue(official.fechaCeseActividades),
      fecha_reinicio_actividades: row.fecha_reinicio_actividades ?? stringValue(official.fechaReinicioActividades),
    };
  });
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function officialValue(official: Record<string, unknown> | null | undefined, keys: string[]) {
  if (!official) return "—";
  for (const key of keys) {
    const value = key.split(".").reduce<unknown>((current, part) => (
      current && typeof current === "object" ? (current as Record<string, unknown>)[part] : undefined
    ), official);
    if (typeof value === "string" && value.trim()) return value;
    if (typeof value === "boolean") return value ? "Sí" : "No";
    if (typeof value === "number") return String(value);
  }
  return "—";
}

function tipoComprobanteDesdeClave(claveAcceso: string | null) {
  const codigo = claveAcceso?.slice(8, 10);
  const tipos: Record<string, string> = {
    "01": "Factura",
    "03": "Liquidación de compra",
    "04": "Nota de crédito",
    "05": "Nota de débito",
    "06": "Guía de remisión",
    "07": "Comprobante de retención",
  };
  return codigo ? tipos[codigo] ?? `Comprobante ${codigo}` : "Comprobante";
}

function etiquetaTipoComprobante(tipo: string | null, claveAcceso: string | null) {
  if (!tipo) return tipoComprobanteDesdeClave(claveAcceso);
  const tipos: Record<string, string> = {
    FACTURA: "Factura",
    NOTA_CREDITO: "Nota de crédito",
    NOTA_DEBITO: "Nota de débito",
    LIQUIDACION_COMPRA: "Liquidación de compra",
    RETENCION: "Comprobante de retención",
    GUIA_REMISION: "Guía de remisión",
  };
  return tipos[tipo] ?? tipo;
}

function claseTipoComprobante(tipo: string | null, claveAcceso: string | null) {
  const codigo = claveAcceso?.slice(8, 10);
  const normalizedType = tipo?.toUpperCase() ?? "";
  if (codigo === "04" || normalizedType.includes("CREDITO")) return "bg-rose-100 text-rose-800";
  if (codigo === "05" || normalizedType.includes("DEBITO")) return "bg-orange-100 text-orange-800";
  if (codigo === "07" || normalizedType.includes("RETENCION")) return "bg-amber-100 text-amber-800";
  if (codigo === "03" || normalizedType.includes("LIQUIDACION")) return "bg-violet-100 text-violet-800";
  return "bg-blue-100 text-blue-800";
}

function actividadesEconomicas(contribuyente: Contribuyente | undefined) {
  if (!contribuyente) return [];
  const activities = new Set<string>();
  const addActivity = (value: unknown) => {
    if (typeof value === "string" && value.trim()) {
      activities.add(value.trim());
    } else if (Array.isArray(value)) {
      value.forEach(addActivity);
    } else if (value && typeof value === "object") {
      const item = value as Record<string, unknown>;
      addActivity(item.actividadEconomica);
      addActivity(item.descripcion);
      addActivity(item.nombre);
    }
  };
  addActivity(contribuyente.actividad_principal);
  const official = contribuyente.datos_oficiales ?? {};
  addActivity(official.actividadesEconomicas);
  addActivity(official.actividadesEconomicasAdicionales);
  addActivity(official.actividades);
  return [...activities];
}

function normalizarTelefonoEcuador(value: string) {
  const digits = value.replace(/\D/g, "");
  const localDigits = (digits.startsWith("593") ? digits.slice(3) : digits).replace(/^0/, "");
  return localDigits ? `+593 ${localDigits}` : "+593 ";
}

function obtenerTotalesFactura(factura: Factura): FacturaTotales | null {
  return Array.isArray(factura.facturas_totales)
    ? factura.facturas_totales[0] ?? null
    : factura.facturas_totales;
}

function parsearXmlComprobante(xml: string, depth = 0): Document | null {
  if (depth > 2 || typeof DOMParser === "undefined") return null;
  const source = xml.trim().replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1").trim();
  if (!source) return null;

  const documentXml = new DOMParser().parseFromString(source, "application/xml");
  if (documentXml.getElementsByTagName("parsererror").length) {
    const decoded = source
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, "&");
    return decoded === source ? null : parsearXmlComprobante(decoded, depth + 1);
  }

  const comprobante = Array.from(documentXml.getElementsByTagName("*"))
    .find((element) => element.localName === "comprobante");
  const embeddedXml = comprobante?.textContent?.trim();
  if (embeddedXml?.startsWith("<")) {
    return parsearXmlComprobante(embeddedXml, depth + 1);
  }
  return documentXml;
}

function analizarXmlTemporal(xml: string | null, accessKey: string | null): XmlPreview | null {
  if (!xml) return null;
  try {
    const documentXml = parsearXmlComprobante(xml);
    if (!documentXml) return null;
    const elements = Array.from(documentXml.getElementsByTagName("*"));
    const elementsNamed = (node: Element | Document, tag: string) =>
      Array.from(node.getElementsByTagName("*")).filter((element) => element.localName === tag);
    const firstText = (node: Element | Document, tag: string) =>
      elementsNamed(node, tag)[0]?.textContent?.trim() ?? "";
    const numberValue = (node: Element | Document, tag: string) => {
      const value = Number(firstText(node, tag));
      return firstText(node, tag) && Number.isFinite(value) ? value : null;
    };
    const code = accessKey?.slice(8, 10);
    const rootType = documentXml.documentElement.localName;
    const tiposComprobante: Record<string, string> = {
      factura: "FACTURA",
      notaCredito: "NOTA_CREDITO",
      notaDebito: "NOTA_DEBITO",
      liquidacionCompra: "LIQUIDACION_COMPRA",
      comprobanteRetencion: "RETENCION",
      guiaRemision: "GUIA_REMISION",
    };
    const tipoComprobante = tiposComprobante[rootType] ?? null;
    const creditNote = code === "04" || rootType === "notaCredito";
    const retentionDocument = code === "07" || rootType === "comprobanteRetencion";
    const compradorNombre = firstText(documentXml, "razonSocialComprador")
      || firstText(documentXml, "razonSocialSujetoRetenido")
      || null;
    const compradorIdentificacion = firstText(documentXml, "identificacionComprador")
      || firstText(documentXml, "identificacionSujetoRetenido")
      || null;
    const rateFor = (tax: Element) => {
      const rate = numberValue(tax, "tarifa");
      if (rate !== null) return rate;
      const taxCode = firstText(tax, "codigoPorcentaje");
      const rates: Record<string, number> = { "0": 0, "2": 12, "3": 14, "4": 15, "5": 5, "6": 0, "7": 0, "8": 0 };
      return rates[taxCode] ?? 0;
    };
    const totalTaxRoot = elements.find((element) => element.localName === "totalConImpuestos");
    const debitTaxRoot = elements.find((element) => element.localName === "infoNotaDebito");
    const taxBlocks = totalTaxRoot
      ? elementsNamed(totalTaxRoot, "totalImpuesto")
      : debitTaxRoot
        ? elementsNamed(debitTaxRoot, "impuesto")
        : [];
    const taxesByTypeAndRate = new Map<string, { codigo: string | null; tarifa: number; base: number; valor: number }>();
    for (const tax of taxBlocks) {
      const codigo = firstText(tax, "codigo") || null;
      const tarifa = rateFor(tax);
      const key = `${codigo ?? "?"}:${tarifa}`;
      const current = taxesByTypeAndRate.get(key) ?? { codigo, tarifa, base: 0, valor: 0 };
      current.base += numberValue(tax, "baseImponible") ?? 0;
      current.valor += numberValue(tax, "valor") ?? 0;
      taxesByTypeAndRate.set(key, current);
    }
    const taxes = [...taxesByTypeAndRate.values()];
    let base = numberValue(documentXml, "totalSinImpuestos");
    if (base === null && taxes.length) base = taxes.reduce((sum, tax) => sum + tax.base, 0);
    const ivaTaxes = taxes.some((tax) => tax.codigo === "2")
      ? taxes.filter((tax) => tax.codigo === "2")
      : taxes.filter((tax) => tax.tarifa > 0);
    let iva = taxes.length ? ivaTaxes.reduce((sum, tax) => sum + tax.valor, 0) : null;
    let retencion = 0;
    let retencionRenta: number | null = null;
    let retencionIva: number | null = null;
    const withholdingBlocks = retentionDocument ? elementsNamed(documentXml, "retencion") : [];
    const withholdingTaxes = withholdingBlocks.length
      ? withholdingBlocks
      : retentionDocument
        ? elementsNamed(documentXml, "impuesto").filter((tax) => numberValue(tax, "valorRetenido") !== null)
        : [];
    const retenciones = withholdingTaxes.map((tax) => ({
      codigo: firstText(tax, "codigo") || null,
      codigoRetencion: firstText(tax, "codigoRetencion") || null,
      base: numberValue(tax, "baseImponible"),
      porcentaje: numberValue(tax, "porcentajeRetener"),
      valor: numberValue(tax, "valorRetenido") ?? 0,
    }));
    if (retentionDocument) {
      if (base === null) {
        const supportingDocuments = elementsNamed(documentXml, "docSustento");
        base = supportingDocuments.length
          ? supportingDocuments.reduce((sum, document) => sum + (numberValue(document, "totalSinImpuestos") ?? 0), 0)
          : retenciones.reduce((sum, tax) => sum + (tax.base ?? 0), 0);
      }
      retencionRenta = 0;
      retencionIva = 0;
      for (const tax of withholdingTaxes) {
        const code = firstText(tax, "codigo");
        const withheld = numberValue(tax, "valorRetenido") ?? 0;
        if (code === "1") retencionRenta += withheld;
        if (code === "2") retencionIva += withheld;
      }
      retencion = retencionRenta + retencionIva;
      iva = null;
    }
    const invoiceTotal = numberValue(documentXml, "importeTotal")
      ?? numberValue(documentXml, "valorModificacion")
      ?? numberValue(documentXml, "valorTotal");
    let totalNeto = retentionDocument
      ? (base === null ? null : base - retencion)
      : invoiceTotal ?? (base === null ? null : base + (iva ?? 0));
    const sign = creditNote ? -1 : 1;
    if (base !== null) base *= sign;
    if (iva !== null) iva *= sign;
    retencion *= sign;
    if (retencionRenta !== null) retencionRenta *= sign;
    if (retencionIva !== null) retencionIva *= sign;
    if (totalNeto !== null) totalNeto *= sign;
    const productos = elementsNamed(documentXml, "detalle").flatMap((detail) => {
      const description = firstText(detail, "descripcion");
      if (!description) return [];
      const taxesInDetail = elementsNamed(detail, "impuesto");
      const detailBase = numberValue(detail, "precioTotalSinImpuesto");
      const ivaDetailTaxes = taxesInDetail.filter((tax) => firstText(tax, "codigo") === "2");
      const detailTaxes = (ivaDetailTaxes.length ? ivaDetailTaxes : taxesInDetail)
        .filter((tax) => rateFor(tax) > 0);
      return [{
        descripcion: description,
        base: detailBase,
        tarifa: taxesInDetail.length ? rateFor(taxesInDetail[0]) : null,
        iva: detailTaxes.length
          ? detailTaxes.reduce((sum, tax) => sum + (numberValue(tax, "valor") ?? 0), 0)
          : null,
      }];
    });
    if (productos.length === 0 && (code === "05" || rootType === "notaDebito")) {
      productos.push(...elementsNamed(documentXml, "motivo").flatMap((reason) => {
        const description = firstText(reason, "razon");
        const amount = numberValue(reason, "valor");
        return description ? [{
          descripcion: description,
          base: amount,
          tarifa: null,
          iva: null,
        }] : [];
      }));
    }
    return {
      tipoComprobante,
      compradorNombre,
      compradorIdentificacion,
      base,
      iva,
      retencion,
      retencionRenta,
      retencionIva,
      totalNeto,
      impuestos: taxes.map((tax) => ({ ...tax, base: tax.base * sign, valor: tax.valor * sign })),
      retenciones,
      productos,
    };
  } catch {
    return null;
  }
}

const migrationHistorialClienteMessage =
  "Falta aplicar la migración supabase/migrations/20261110150000_clientes_historial_contable.sql en Supabase para habilitar el historial por cliente.";

function isMissingClientHistoryColumn(detail: string) {
  return detail.includes('"code":"42703"')
    && (detail.includes("cliente_id") || detail.includes("totales_mensuales"));
}

async function cargarFacturas(token: string): Promise<Factura[]> {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/facturas_sri?select=id,cliente_id,clave_acceso,nombre_guardado,fecha_emision,ruc_emisor,razon_social,contribuyente_ruc,tipo_comprobante,estado_extraccion,estado_analisis,motivo_fallo,guardado_en,contribuyente_id,xml_original,xml_parseado,facturas_totales(retencion_renta,retencion_iva,importe_total),facturas_impuestos(tarifa,base_imponible,valor),facturas_detalle(descripcion,cantidad,precio_unitario,subtotal)&order=guardado_en.desc`,
    { headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${token}` } },
  );
  if (!response.ok) {
    const detail = await response.text();
    if (isMissingClientHistoryColumn(detail)) throw new Error(migrationHistorialClienteMessage);
    throw new Error(`No se pudieron cargar las facturas: ${detail || response.statusText}`);
  }
  return response.json();
}

async function cargarBorradores(token: string): Promise<Borrador[]> {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/borradores_analisis?select=contribuyente_ruc,cliente_identificacion,datos,updated_at&order=updated_at.desc`,
    { headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${token}` } },
  );
  if (!response.ok) throw new Error("No se pudieron cargar los documentos temporales.");
  const filas = await response.json() as Array<{
    contribuyente_ruc?: string | null;
    cliente_identificacion?: string | null;
    datos?: { items?: Array<Record<string, unknown>>; contribuyente?: Record<string, unknown> };
    updated_at?: string;
  }>;
  return filas.flatMap((fila) => (fila.datos?.items ?? []).map((item, index) => ({
    id: `${fila.contribuyente_ruc ?? "temporal"}-${fila.updated_at ?? "registro"}-${index}`,
    claveAcceso: typeof item.claveAcceso === "string" ? item.claveAcceso : null,
    ruc: typeof item.ruc === "string" ? item.ruc : null,
    razonSocial: typeof item.razonSocial === "string" ? item.razonSocial : null,
    fecha: typeof item.fecha === "string" ? item.fecha : null,
    contribuyenteRuc: typeof item.contribuyenteRuc === "string"
      ? item.contribuyenteRuc
      : fila.contribuyente_ruc ?? fila.cliente_identificacion ?? null,
    xmlRecibido: typeof item.xmlString === "string" && item.xmlString.trim().length > 0,
    xmlString: typeof item.xmlString === "string" ? item.xmlString : null,
    recibidoEn: typeof item.recibidoEn === "string" ? item.recibidoEn : fila.updated_at ?? null,
    datosContribuyente: item.datosContribuyente && typeof item.datosContribuyente === "object"
      ? item.datosContribuyente as Record<string, unknown>
      : fila.datos?.contribuyente ?? null,
    motivoFallo: typeof item.motivoFallo === "string" ? item.motivoFallo : null,
  })));
}

async function cargarClientes(token: string): Promise<Cliente[]> {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/clientes?select=id,contribuyente_id,ruc,razon_social,correo,telefono,tipo_declaracion,notas,activo&activo=eq.true&order=razon_social.asc`,
    { headers: { apikey: supabaseAnonKey, Authorization: ["Bearer ", token].join("") } },
  );
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`No se pudieron cargar los clientes: ${detail || response.statusText}`);
  }
  return response.json();
}

async function guardarCliente(token: string, userId: string, cliente: Omit<Cliente, "id" | "activo">): Promise<Cliente> {
  const response = await fetch(supabaseUrl + "/rest/v1/clientes?on_conflict=usuario_id,ruc", {
    method: "POST",
    headers: {
      apikey: supabaseAnonKey,
      Authorization: ["Bearer ", token].join(""),
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=representation",
    },
    body: JSON.stringify({ ...cliente, usuario_id: userId, activo: true, actualizado_en: new Date().toISOString() }),
  });
  if (!response.ok) {
    const detail = await response.text();
    if (detail.includes("PGRST204") && detail.includes("tipo_declaracion")) {
      throw new Error(
        "Supabase aún no tiene la columna tipo_declaracion. Aplica la migración supabase/migrations/20261110120000_clientes_tipo_declaracion.sql y vuelve a intentar.",
      );
    }
    throw new Error(`No se pudo guardar el cliente: ${detail || response.statusText}`);
  }
  const saved = await response.json() as Cliente[];
  if (!saved[0]) throw new Error("Supabase no devolvió el cliente guardado.");
  return saved[0];
}

async function cargarResumenesComprasCliente(
  token: string,
  clienteId: string,
): Promise<ResumenCompraMensual[]> {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/resumenes_compras_cliente?select=id,cliente_id,periodo_mes,comprobantes_count,base_compras,iva_compras,total_compras,retencion_iva,retencion_renta,base_nota_credito,iva_nota_credito,base_nota_debito,iva_nota_debito,detalle_tarifas&cliente_id=eq.${encodeURIComponent(clienteId)}&order=periodo_mes.asc`,
    { headers: { apikey: supabaseAnonKey, Authorization: ["Bearer ", token].join("") } },
  );
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`No se pudieron cargar los resúmenes de compras: ${detail || response.statusText}`);
  }
  return response.json();
}

async function guardarResumenesComprasCliente(
  token: string,
  clienteId: string,
  clavesAcceso: string[],
  resumenes: ResumenCompraLote[],
): Promise<void> {
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/guardar_resumenes_compras_cliente`, {
    method: "POST",
    headers: {
      apikey: supabaseAnonKey,
      Authorization: ["Bearer ", token].join(""),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      p_cliente_id: clienteId,
      p_claves_acceso: clavesAcceso,
      p_resumenes: resumenes,
    }),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`No se pudieron guardar los resúmenes de compras: ${detail || response.statusText}`);
  }
  await response.json();
}

async function archivarCliente(token: string, clienteId: string): Promise<void> {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/clientes?id=eq.${encodeURIComponent(clienteId)}&activo=eq.true`,
    {
      method: "PATCH",
      headers: {
        apikey: supabaseAnonKey,
        Authorization: ["Bearer ", token].join(""),
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify({ activo: false, actualizado_en: new Date().toISOString() }),
    },
  );
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`No se pudo archivar el cliente: ${detail || response.statusText}`);
  }
  const saved = await response.json() as Cliente[];
  if (!saved[0]) throw new Error("No se pudo confirmar el archivado del cliente.");
}

async function cargarSeguimientosClientes(token: string): Promise<SeguimientoCliente[]> {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/clientes_seguimiento?select=id,cliente_id,tipo_declaracion,periodo_inicio,periodo_fin,estado,fecha_declaracion,notas&order=periodo_inicio.desc`,
    { headers: { apikey: supabaseAnonKey, Authorization: ["Bearer ", token].join("") } },
  );
  if (!response.ok) throw new Error("No se pudieron cargar los seguimientos.");
  return response.json();
}

async function guardarSeguimientoCliente(
  token: string,
  userId: string,
  seguimiento: Omit<SeguimientoCliente, "id">,
): Promise<SeguimientoCliente> {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/clientes_seguimiento?on_conflict=cliente_id,tipo_declaracion,periodo_inicio,periodo_fin`,
    {
      method: "POST",
      headers: {
        apikey: supabaseAnonKey,
        Authorization: ["Bearer ", token].join(""),
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=representation",
      },
      body: JSON.stringify({ ...seguimiento, usuario_id: userId }),
    },
  );
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`No se pudo actualizar el estado de declaración: ${detail || response.statusText}`);
  }
  const saved = await response.json() as SeguimientoCliente[];
  if (!saved[0]) throw new Error("Supabase no devolvió el seguimiento actualizado.");
  return saved[0];
}

async function cargarComprobantesFacturador(
  token: string,
  contribuyenteId: string | null,
  clienteId?: string,
): Promise<ComprobanteFacturador[]> {
  const filters = clienteId
    ? `&cliente_id=eq.${encodeURIComponent(clienteId)}`
    : contribuyenteId
      ? `&contribuyente_id=eq.${encodeURIComponent(contribuyenteId)}`
      : "";
  if (!filters) return [];
  const response = await fetch(
    `${supabaseUrl}/rest/v1/comprobantes_facturador?select=id,cliente_id,contribuyente_id,clave_autorizacion,fecha_emision,tipo_comprobante,numero_comprobante,identificacion_receptor,razon_social_receptor,valor_total,subtotal_0,subtotal_iva,valor_iva,retencion_renta,retencion_iva,impuestos${filters}&order=fecha_emision.asc`,
    { headers: { apikey: supabaseAnonKey, Authorization: ["Bearer ", token].join("") } },
  );
  if (!response.ok) {
    const detail = await response.text();
    if (isMissingClientHistoryColumn(detail)) throw new Error(migrationHistorialClienteMessage);
    throw new Error(`No se pudieron cargar comprobantes del facturador: ${detail || response.statusText}`);
  }
  return response.json();
}

async function cargarUltimaConsultaFacturador(
  token: string,
  contribuyenteId: string | null,
  clienteId?: string,
): Promise<ConsultaFacturador | null> {
  const filters = [
    contribuyenteId ? `&contribuyente_id=eq.${encodeURIComponent(contribuyenteId)}` : "",
    clienteId ? `&cliente_id=eq.${encodeURIComponent(clienteId)}` : "",
  ].join("");
  if (!filters) return null;
  const response = await fetch(
    `${supabaseUrl}/rest/v1/consultas_facturador?select=id,cliente_id,contribuyente_id,periodo_inicio,periodo_fin,estado,comprobantes_count,total_ventas,totales_mensuales,consultado_en${filters}&estado=in.(completada,parcial)&order=consultado_en.desc&limit=1`,
    { headers: { apikey: supabaseAnonKey, Authorization: ["Bearer ", token].join("") } },
  );
  if (!response.ok) {
    const detail = await response.text();
    if (isMissingClientHistoryColumn(detail)) throw new Error(migrationHistorialClienteMessage);
    throw new Error(`No se pudo cargar el historial del Facturador: ${detail || response.statusText}`);
  }
  const consultas = await response.json() as ConsultaFacturador[];
  return consultas[0] ?? null;
}

async function cargarDatosFacturadorPersistidos(
  token: string,
  contribuyenteId: string | null,
  clienteId?: string,
): Promise<FacturadorResult | null> {
  const [comprobantes, consulta] = await Promise.all([
    cargarComprobantesFacturador(token, contribuyenteId, clienteId),
    cargarUltimaConsultaFacturador(token, contribuyenteId, clienteId),
  ]);
  if (!comprobantes.length && !consulta) return null;

  const comprobantesResult = comprobantes.length
    ? comprobantesToFacturadorResult(comprobantes)
    : null;
  if (!consulta) return comprobantesResult;

  const salesTotal = Number(consulta.total_ventas);
  if (!Number.isFinite(salesTotal)) {
    throw new Error("El historial del Facturador contiene un total de ventas inválido.");
  }
  const monthlyTotals = Object.fromEntries(
    Object.entries(consulta.totales_mensuales ?? {}).map(([month, amount]) => {
      const numericAmount = Number(amount);
      if (!/^\d{4}-\d{2}$/.test(month) || !Number.isFinite(numericAmount)) {
        throw new Error("El historial del Facturador contiene un total mensual inválido.");
      }
      return [month, numericAmount];
    }),
  );

  return {
    consulta_id: consulta.id,
    period_start: consulta.periodo_inicio,
    period_end: consulta.periodo_fin,
    visible_invoice_count: consulta.comprobantes_count,
    invoices: comprobantesResult?.invoices ?? [],
    sales_total: salesTotal,
    monthly_totals: Object.keys(monthlyTotals).length
      ? monthlyTotals
      : comprobantesResult?.monthly_totals ?? {},
    pagination_complete: consulta.estado === "completada",
    pagination_note: "Resumen de la consulta guardado en Supabase.",
  };
}

function comprobantesToFacturadorResult(comprobantes: ComprobanteFacturador[], consultaId = "db"): FacturadorResult {
  const sorted = [...comprobantes].sort((a, b) => a.fecha_emision.localeCompare(b.fecha_emision));
  const invoices: FacturadorInvoice[] = sorted.map((comprobante) => ({
    date: comprobante.fecha_emision,
    document_type: comprobante.tipo_comprobante,
    number: comprobante.numero_comprobante ?? "",
    identification: comprobante.identificacion_receptor ?? "",
    name: comprobante.razon_social_receptor ?? "",
    access_key: comprobante.clave_autorizacion,
    total: String(comprobante.valor_total),
    download_error: null,
    analysis: {
      subtotal_0: comprobante.subtotal_0,
      subtotal_iva: comprobante.subtotal_iva,
      valor_iva: comprobante.valor_iva,
      retencion_renta: comprobante.retencion_renta,
      retencion_iva: comprobante.retencion_iva,
      impuestos: comprobante.impuestos ?? [],
    },
  }));
  const monthlyTotals: Record<string, number> = {};
  for (const comprobante of sorted) {
    const month = comprobante.fecha_emision.slice(0, 7);
    monthlyTotals[month] = (monthlyTotals[month] ?? 0) + Number(comprobante.valor_total);
  }
  return {
    consulta_id: consultaId,
    period_start: sorted[0]?.fecha_emision ?? "",
    period_end: sorted[sorted.length - 1]?.fecha_emision ?? "",
    invoices,
    sales_total: sorted.reduce((sum, comprobante) => sum + Number(comprobante.valor_total), 0),
    monthly_totals: monthlyTotals,
    pagination_complete: true,
    pagination_note: "Restaurado desde Supabase",
  };
}

function etiquetaEstadoExtraccion(estado: string | null) {
  const map: Record<string, string> = {
    PENDIENTE: "Pendiente XML",
    XML_OBTENIDO: "XML listo",
    XML_NO_DISPONIBLE: "Sin XML",
  };
  return estado ? map[estado] ?? estado : "—";
}

function etiquetaEstadoDeclaracion(estado: SeguimientoCliente["estado"] | null) {
  const map: Record<SeguimientoCliente["estado"], string> = {
    pendiente: "Pendiente",
    en_revision: "En revisión",
    declarado: "Declarado",
  };
  return estado ? map[estado] : "Sin registro";
}

function claseEstadoDeclaracion(estado: SeguimientoCliente["estado"] | null) {
  if (estado === "declarado") return "bg-emerald-100 text-emerald-800";
  if (estado === "en_revision") return "bg-amber-100 text-amber-800";
  if (estado === "pendiente") return "bg-blue-100 text-blue-800";
  return "bg-slate-100 text-slate-600";
}

function seguimientoRecientePorCliente(seguimientos: SeguimientoCliente[]) {
  const map = new Map<string, SeguimientoCliente>();
  for (const seguimiento of seguimientos) {
    if (!map.has(seguimiento.cliente_id)) map.set(seguimiento.cliente_id, seguimiento);
  }
  return map;
}

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [contribuyentes, setContribuyentes] = useState<Contribuyente[]>([]);
  const [facturas, setFacturas] = useState<Factura[]>([]);
  const [borradores, setBorradores] = useState<Borrador[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [seguimientos, setSeguimientos] = useState<SeguimientoCliente[]>([]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const refreshData = useCallback(async (token: string) => {
    const [loadedContribuyentes, loadedFacturas, loadedBorradores, loadedClientes, loadedSeguimientos] = await Promise.all([
      cargarContribuyentes(token),
      cargarFacturas(token),
      cargarBorradores(token),
      cargarClientes(token),
      cargarSeguimientosClientes(token),
    ]);
    setContribuyentes(loadedContribuyentes);
    setFacturas(loadedFacturas);
    setBorradores(loadedBorradores);
    setClientes(loadedClientes);
    setSeguimientos(loadedSeguimientos);
  }, []);

  useEffect(() => {
    const saved = window.localStorage.getItem("sysconsa_session");
    if (!saved) return;

    try {
      const parsed = JSON.parse(saved) as Session;
      Promise.resolve().then(() => setSession(parsed));
      Promise.resolve().then(() => refreshData(parsed.access_token)).catch(() => {
        window.localStorage.removeItem("sysconsa_session");
        setSession(null);
      });
    } catch {
      window.localStorage.removeItem("sysconsa_session");
    }
  }, [refreshData]);

  async function iniciarSesion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const nuevaSesion = await supabaseAuth(email.trim(), password);
      window.localStorage.setItem("sysconsa_session", JSON.stringify(nuevaSesion));
      setSession(nuevaSesion);
      await refreshData(nuevaSesion.access_token);
    } catch (exception) {
      setError(exception instanceof Error ? exception.message : "No se pudo iniciar sesión.");
    } finally {
      setLoading(false);
    }
  }

  function actualizarSesion(nuevaSesion: Session) {
    window.localStorage.setItem("sysconsa_session", JSON.stringify(nuevaSesion));
    setSession(nuevaSesion);
  }

  function cerrarSesion() {
    window.localStorage.removeItem("sysconsa_session");
    setSession(null);
    setContribuyentes([]);
    setFacturas([]);
    setBorradores([]);
    setClientes([]);
  }

  if (session) {
    return <Dashboard session={session} contribuyentes={contribuyentes} facturas={facturas} borradores={borradores} clientes={clientes} seguimientos={seguimientos} onRefreshData={refreshData} onLogout={cerrarSesion} onSessionUpdated={actualizarSesion} onClientSaved={(cliente) => setClientes((current) => [...current.filter((item) => item.id !== cliente.id), cliente])} onClientArchived={(clienteId) => setClientes((current) => current.filter((item) => item.id !== clienteId))} onSeguimientoSaved={(seguimiento) => setSeguimientos((current) => [...current.filter((item) => !(item.cliente_id === seguimiento.cliente_id && item.tipo_declaracion === seguimiento.tipo_declaracion && item.periodo_inicio === seguimiento.periodo_inicio && item.periodo_fin === seguimiento.periodo_fin)), seguimiento])} />;
  }

  return (
    <main className="min-h-screen bg-[#081b33] text-white">
      <nav className="mx-auto flex max-w-7xl items-center justify-between px-6 py-6 lg:px-10">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-cyan-400 font-black text-[#081b33]">S</div>
          <span className="text-lg font-bold tracking-tight">Sysconsa</span>
        </div>
        <a href="#acceso" className="rounded-full border border-white/20 px-5 py-2 text-sm font-semibold hover:bg-white/10">Iniciar sesión</a>
      </nav>

      <section className="mx-auto grid max-w-7xl gap-14 px-6 pb-20 pt-14 lg:grid-cols-[1.05fr_.95fr] lg:items-center lg:px-10 lg:pt-20">
        <div>
          <p className="mb-5 inline-flex rounded-full bg-cyan-400/10 px-4 py-2 text-sm font-semibold text-cyan-300">Control tributario inteligente</p>
          <h1 className="max-w-3xl text-5xl font-black leading-tight tracking-tight sm:text-6xl">Tu información del SRI, organizada para decidir mejor.</h1>
          <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-300">Centraliza facturas, retenciones y datos oficiales del contribuyente en un solo panel para tu análisis contable.</p>
          <div className="mt-9 flex flex-wrap gap-4">
            <a href="#acceso" className="rounded-xl bg-cyan-400 px-6 py-3 font-bold text-[#081b33] shadow-lg shadow-cyan-400/20">Acceder al panel</a>
            <a href="#beneficios" className="rounded-xl border border-white/20 px-6 py-3 font-bold text-white hover:bg-white/10">Conocer más</a>
          </div>
        </div>
        <div className="rounded-3xl border border-white/10 bg-white/10 p-5 shadow-2xl backdrop-blur">
          <div className="rounded-2xl bg-white p-5 text-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4"><span className="font-bold">Resumen del contribuyente</span><span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">ACTIVO</span></div>
            <div className="grid grid-cols-2 gap-4 py-5"><div><p className="text-xs text-slate-500">Base sin IVA</p><p className="mt-1 text-2xl font-black">$12,480.50</p></div><div><p className="text-xs text-slate-500">Comprobantes</p><p className="mt-1 text-2xl font-black">148</p></div></div>
            <div className="space-y-3"><div className="h-3 rounded-full bg-cyan-100"><div className="h-3 w-3/4 rounded-full bg-cyan-500" /></div><div className="flex justify-between text-xs text-slate-500"><span>Compras 0%</span><span>Compras 15%</span></div></div>
          </div>
        </div>
      </section>

      <section id="beneficios" className="bg-white px-6 py-16 text-slate-900 lg:px-10">
        <div className="mx-auto grid max-w-7xl gap-5 md:grid-cols-3">
          {["Agrupación por contribuyente", "Retenciones separadas", "Datos oficiales del RUC"].map((title, index) => (
            <article key={title} className="rounded-2xl border border-slate-200 p-6"><span className="text-2xl text-cyan-600">{["◎", "▣", "✓"][index]}</span><h2 className="mt-4 font-bold">{title}</h2><p className="mt-2 text-sm leading-6 text-slate-500">Información trazable y lista para el análisis contable.</p></article>
          ))}
        </div>
      </section>

      <section id="acceso" className="bg-slate-50 px-6 py-16 text-slate-900 lg:px-10">
        <form onSubmit={iniciarSesion} className="mx-auto max-w-md rounded-3xl bg-white p-8 shadow-xl">
          <p className="text-sm font-bold text-cyan-700">Acceso seguro</p><h2 className="mt-2 text-3xl font-black">Bienvenido a Sysconsa</h2><p className="mt-2 text-sm text-slate-500">Usa las mismas credenciales de tu cuenta.</p>
          <label className="mt-7 block text-sm font-semibold">Correo<input value={email} onChange={(event) => setEmail(event.target.value)} type="email" required className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-cyan-500" /></label>
          <label className="mt-4 block text-sm font-semibold">Contraseña<input value={password} onChange={(event) => setPassword(event.target.value)} type="password" required className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-cyan-500" /></label>
          {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <button disabled={loading} className="mt-6 w-full rounded-xl bg-[#0b315a] px-4 py-3 font-bold text-white disabled:opacity-50">{loading ? "Ingresando..." : "Iniciar sesión"}</button>
        </form>
      </section>
    </main>
  );
}

function Dashboard({ session, contribuyentes, facturas, borradores, clientes, seguimientos, onRefreshData, onLogout, onSessionUpdated, onClientSaved, onClientArchived, onSeguimientoSaved }: { session: Session; contribuyentes: Contribuyente[]; facturas: Factura[]; borradores: Borrador[]; clientes: Cliente[]; seguimientos: SeguimientoCliente[]; onRefreshData: (token: string) => Promise<void>; onLogout: () => void; onSessionUpdated: (session: Session) => void; onClientSaved: (cliente: Cliente) => void; onClientArchived: (clienteId: string) => void; onSeguimientoSaved: (seguimiento: SeguimientoCliente) => void }) {
  const [activeView, setActiveView] = useState<"procesador" | "clientes" | "plantillas" | "soporte" | "admin">("procesador");
  const [documentMode, setDocumentMode] = useState<"purchases" | "issued">("purchases");
  const [messageTemplate, setMessageTemplate] = useState("Estimado(a) {nombre}, le saludamos de Sysconsa. Le recordamos que su declaración del SRI vence el {dia_limite}. Por favor envíenos sus comprobantes a tiempo.");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [sidebarMobileOpen, setSidebarMobileOpen] = useState(false);
  const [showStatsPanel, setShowStatsPanel] = useState(false);
  const [showAuditPanel, setShowAuditPanel] = useState(false);
  const [sriClientId, setSriClientId] = useState("");
  const [sriResultFromDb, setSriResultFromDb] = useState(false);
  const [viewingClientId, setViewingClientId] = useState<string | null>(null);
  const [resumenesCompras, setResumenesCompras] = useState<ResumenCompraMensual[]>([]);
  const [cargandoResumenesCompras, setCargandoResumenesCompras] = useState(false);
  const purchaseSummaryRequest = useRef(0);
  const [avisoComprobantesNuevos, setAvisoComprobantesNuevos] = useState<AvisoComprobantesNuevos | null>(null);
  const [reiniciandoContabilidad, setReiniciandoContabilidad] = useState(false);
  const [errorReinicioContabilidad, setErrorReinicioContabilidad] = useState("");

  // Estados de Administración / Superadmin
  const [esSuperadmin, setEsSuperadmin] = useState(() => {
    return session.user?.email?.toLowerCase() === "citic@syscon.com";
  });
  const [usuariosAdmin, setUsuariosAdmin] = useState<UsuarioAdmin[]>([]);
  const [cargandoUsuariosAdmin, setCargandoUsuariosAdmin] = useState(false);
  const [errorUsuariosAdmin, setErrorUsuariosAdmin] = useState("");
  const [adminSuccessMsg, setAdminSuccessMsg] = useState("");
  const [adminErrorMsg, setAdminErrorMsg] = useState("");
  const [nuevoUserEmail, setNuevoUserEmail] = useState("");
  const [nuevoUserPassword, setNuevoUserPassword] = useState("");
  const [nuevoUserNombre, setNuevoUserNombre] = useState("");
  const [nuevoUserPlan, setNuevoUserPlan] = useState("mensual");
  const [nuevoUserDias, setNuevoUserDias] = useState(30);
  const [nuevoUserMonto, setNuevoUserMonto] = useState("");
  const [creandoUsuario, setCreandoUsuario] = useState(false);
  const [extendiendoUsuarioId, setExtendiendoUsuarioId] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    if (session.user?.email?.toLowerCase() === "citic@syscon.com") {
      setEsSuperadmin(true);
      return;
    }
    const uid = session.user?.id;
    if (uid) {
      verificarEsSuperadmin(session.access_token, uid).then((isSuper) => {
        if (!cancel && isSuper) setEsSuperadmin(true);
      });
    }
    return () => { cancel = true; };
  }, [session.access_token, session.user?.id, session.user?.email]);

  const refrescarUsuariosAdmin = useCallback(async () => {
    setCargandoUsuariosAdmin(true);
    setErrorUsuariosAdmin("");
    try {
      const data = await cargarUsuariosAdminApi(session.access_token);
      setUsuariosAdmin(data);
    } catch (e) {
      setErrorUsuariosAdmin(e instanceof Error ? e.message : "Error al cargar usuarios");
    } finally {
      setCargandoUsuariosAdmin(false);
    }
  }, [session.access_token]);

  useEffect(() => {
    if (activeView === "admin" && esSuperadmin) {
      void refrescarUsuariosAdmin();
    }
  }, [activeView, esSuperadmin, refrescarUsuariosAdmin]);

  async function handleCrearUsuarioAdmin(e: FormEvent) {
    e.preventDefault();
    setAdminErrorMsg("");
    setAdminSuccessMsg("");
    if (!nuevoUserEmail || !nuevoUserPassword) {
      setAdminErrorMsg("Correo y contraseña son requeridos.");
      return;
    }
    setCreandoUsuario(true);
    try {
      await crearUsuarioAdminApi(session.access_token, {
        email: nuevoUserEmail.trim(),
        password: nuevoUserPassword,
        nombre_completo: nuevoUserNombre.trim(),
        plan: nuevoUserPlan,
        dias_vigencia: nuevoUserDias,
        monto_pago: nuevoUserMonto ? Number(nuevoUserMonto) : undefined,
      });
      setAdminSuccessMsg(`Usuario ${nuevoUserEmail} creado exitosamente con vigencia activa (${nuevoUserDias} días).`);
      setNuevoUserEmail("");
      setNuevoUserPassword("");
      setNuevoUserNombre("");
      setNuevoUserMonto("");
      await refrescarUsuariosAdmin();
    } catch (err) {
      setAdminErrorMsg(err instanceof Error ? err.message : "Error al crear usuario.");
    } finally {
      setCreandoUsuario(false);
    }
  }

  async function handleExtenderVigenciaAdmin(usuario: UsuarioAdmin, diasAgregar: number) {
    setAdminErrorMsg("");
    setAdminSuccessMsg("");
    setExtendiendoUsuarioId(usuario.id);
    try {
      const baseMs = (usuario.suscripcion?.fecha_fin && !usuario.suscripcion.expirada)
        ? new Date(usuario.suscripcion.fecha_fin).getTime()
        : Date.now();
      const nuevaFechaFin = new Date(baseMs + diasAgregar * 24 * 60 * 60 * 1000).toISOString();

      await extenderSuscripcionAdminApi(session.access_token, {
        usuario_id: usuario.id,
        estado: "activa",
        plan: usuario.suscripcion?.plan ?? "personalizado",
        fecha_fin: nuevaFechaFin,
      });
      setAdminSuccessMsg(`Suscripción de ${usuario.email} extendida por ${diasAgregar} días (hasta ${new Date(nuevaFechaFin).toLocaleDateString()}).`);
      await refrescarUsuariosAdmin();
    } catch (err) {
      setAdminErrorMsg(err instanceof Error ? err.message : "Error al actualizar suscripción.");
    } finally {
      setExtendiendoUsuarioId(null);
    }
  }

  // Estados del Facturador SRI
  const [sriUsername, setSriUsername] = useState("");
  const [sriPassword, setSriPassword] = useState("");
  const [sriContributorId, setSriContributorId] = useState("");
  const [selectedDraftRuc, setSelectedDraftRuc] = useState("");
  const [sriResult, setSriResult] = useState<FacturadorResult | null>(null);
  const [sriError, setSriError] = useState("");
  const [sriLoading, setSriLoading] = useState(false);

  // Filtros de visualización (después de cargar)
  const [viewMode, setViewMode] = useState<"month" | "semester" | "year">("month");
  const [selectedMonths, setSelectedMonths] = useState<string[]>([]);
  const [selectedSemesters, setSelectedSemesters] = useState<string[]>(["S1"]);

  // Estados existentes...
  const [dataRefreshError, setDataRefreshError] = useState("");
  const [dataUpdatedAt, setDataUpdatedAt] = useState<Date | null>(null);
  const [refreshingData, setRefreshingData] = useState(false);
  const [selectedAccessKeys, setSelectedAccessKeys] = useState<string[]>([]);
  const previousPurchaseSelection = useRef({
    contributorId: null as string | null,
    contributorRuc: null as string | null,
    scopeId: null as string | null,
    keys: [] as string[],
  });
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [selectedContributorId, setSelectedContributorId] = useState("");
  const [clientRuc, setClientRuc] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [clientPhone, setClientPhone] = useState("+593 ");
  const [declarationType, setDeclarationType] = useState<Cliente["tipo_declaracion"]>("mensual");
  const [clientNotes, setClientNotes] = useState("");
  const [showClientForm, setShowClientForm] = useState(false);
  const [clientError, setClientError] = useState("");
  const [clientSaveNotice, setClientSaveNotice] = useState("");
  const [savingClient, setSavingClient] = useState(false);
  const [savingPurchaseSummaries, setSavingPurchaseSummaries] = useState(false);
  const [clientStatusError, setClientStatusError] = useState("");
  const [savingDeclarationClientId, setSavingDeclarationClientId] = useState<string | null>(null);
  const [cambioEstadoDeclaracion, setCambioEstadoDeclaracion] = useState<CambioEstadoDeclaracion | null>(null);
  const [clienteParaArchivar, setClienteParaArchivar] = useState<Cliente | null>(null);
  const [archivandoClienteId, setArchivandoClienteId] = useState<string | null>(null);
  const [clientActionError, setClientActionError] = useState("");
  const [showContributorDetails, setShowContributorDetails] = useState(false);

  const draftContributorRucs = new Set(
    borradores.map((borrador) => borrador.contribuyenteRuc).filter((ruc): ruc is string => Boolean(ruc)),
  );
  const draftContributorOptions: OpcionContribuyenteBorrador[] = [...draftContributorRucs].map((ruc) => {
    const borrador = borradores.find((item) => item.contribuyenteRuc === ruc);
    const datos = borrador?.datosContribuyente ?? null;
    const rawOfficial = datos?.datosOficiales;
    const datosOficiales = rawOfficial && typeof rawOfficial === "object"
      ? rawOfficial as Record<string, unknown>
      : datos;
    const contribuyente = contribuyentes.find((item) => item.ruc === ruc);
    return {
      ruc,
      contribuyente,
      razonSocial: contribuyente?.razon_social ?? stringValue(datos?.razonSocial),
      datosOficiales,
    };
  });
  const viewingClient = clientes.find((cliente) => cliente.id === viewingClientId) ?? null;
  const viewingContributor = viewingClient
    ? contribuyentes.find((item) => item.id === viewingClient.contribuyente_id)
      ?? contribuyentes.find((item) => item.ruc === viewingClient.ruc)
    : undefined;
  const selectedDraftOption = viewingClient
    ? draftContributorOptions.find((option) => option.ruc === viewingClient.ruc)
    : draftContributorOptions.find((option) => option.ruc === selectedDraftRuc)
      ?? draftContributorOptions.find((option) => option.contribuyente?.id === sriContributorId)
      ?? draftContributorOptions[0];
  const selectedContributor = viewingClient
    ? viewingContributor ?? selectedDraftOption?.contribuyente
    : contribuyentes.find((item) => item.id === sriContributorId)
      ?? selectedDraftOption?.contribuyente;
  const activeContributorId = viewingClient
    ? viewingContributor?.id ?? null
    : selectedContributor?.id ?? null;
  const activeContributorRuc = viewingClient?.ruc
    ?? selectedContributor?.ruc
    ?? selectedDraftOption?.ruc
    ?? null;
  const selectedContributorOfficial = selectedContributor?.datos_oficiales
    ?? selectedDraftOption?.datosOficiales
    ?? null;
  const officialContributorName = officialValue(selectedContributorOfficial, ["razonSocial"]);
  const selectedContributorName = selectedContributor?.razon_social
    ?? viewingClient?.razon_social
    ?? (officialContributorName !== "—" ? officialContributorName : selectedDraftOption?.razonSocial)
    ?? null;
  const activeClient = viewingClient ?? clientes.find((cliente) => (
    Boolean(activeContributorRuc && cliente.ruc === activeContributorRuc)
  )) ?? clientes.find((cliente) => cliente.contribuyente_id === activeContributorId);
  const purchaseMonthKeys = resumenesCompras
    .map((summary) => mesClaveDesdeFecha(summary.periodo_mes))
    .filter((month): month is string => month !== null);
  const analysisMonthKeys = [...new Set([
    ...Object.keys(sriResult?.monthly_totals ?? {}),
    ...purchaseMonthKeys,
  ])].sort();

  useEffect(() => {
    if (activeContributorRuc) setSriUsername(activeContributorRuc);
  }, [activeContributorRuc]);

  useEffect(() => {
    if (!activeContributorId && !activeClient) return;
    let cancelled = false;
    setSriResult(null);
    setSriResultFromDb(false);
    setDataRefreshError("");
    cargarDatosFacturadorPersistidos(session.access_token, activeContributorId, activeClient?.id)
      .then((result) => {
        if (cancelled || !result) return;
        setSriResult(result);
        setSriResultFromDb(true);
      })
      .catch((exception: unknown) => {
        if (!cancelled) {
          setDataRefreshError(exception instanceof Error ? exception.message : "No se pudo cargar el historial del Facturador.");
        }
      });
    return () => { cancelled = true; };
  }, [activeClient?.id, activeContributorId, session.access_token]);

  // Cuando se carga el resultado, seleccionar todos los meses por defecto
  useEffect(() => {
    if (analysisMonthKeys.length > 0) {
      const currentYearMonths = analysisMonthKeys
        .filter((month) => month.startsWith(`${fechaEcuador().year}-`));
      setSelectedMonths(currentYearMonths);
    }
  }, [analysisMonthKeys.join("|")]);

  // FUNCIÓN CLAVE: Login y carga automática de TODO el año
  async function handleLoginAndLoad(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sriLoading) return;

    const contributorRuc = activeContributorRuc?.trim();
    if (!contributorRuc || !sriPassword) {
      setSriError("Selecciona un contribuyente con RUC e ingresa la clave del Facturador.");
      return;
    }
    setSriLoading(true);
    setSriError("");
    setSriUsername(contributorRuc);

    try {
      const configuredApiUrl = (process.env.NEXT_PUBLIC_FACTURADOR_API_URL ?? "").trim();
      let apiUrl: URL;
      try {
        apiUrl = new URL(configuredApiUrl);
      } catch {
        throw new Error(
          "Configura NEXT_PUBLIC_FACTURADOR_API_URL como URL absoluta, incluyendo https://.",
        );
      }
      const isLocalHttp =
        apiUrl.protocol === "http:" &&
        (apiUrl.hostname === "localhost" || apiUrl.hostname === "127.0.0.1");
      if (
        (apiUrl.protocol !== "https:" && !isLocalHttp) ||
        apiUrl.pathname !== "/" ||
        apiUrl.search ||
        apiUrl.hash
      ) {
        throw new Error(
          "NEXT_PUBLIC_FACTURADOR_API_URL debe ser el dominio HTTPS de la API, sin rutas adicionales.",
        );
      }

      const contributorId = activeContributorId;

      // Cargar TODO el año automáticamente
      const payload = {
        username: contributorRuc,
        password: sriPassword,
        contribuyente_id: contributorId,
        cliente_id: activeClient?.id ?? null,
        period: "year_to_date",
        year: String(fechaEcuador().year),
      };

      const response = await fetch(`${apiUrl.origin}/api/sri/invoices/search`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(payload),
      });

      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.toLowerCase().includes("application/json")) {
        throw new Error(
          `La API respondió con HTTP ${response.status} en un formato inesperado. Revisa los logs de Railway.`,
        );
      }

      const data = await response.json() as FacturadorResult;
      if (!response.ok) {
        throw new Error(typeof data.detail === "string" ? data.detail : "Error al consultar");
      }

      const salesTotal = Number(data.sales_total);
      const monthlyTotals = Object.fromEntries(
        Object.entries(data.monthly_totals).map(([month, amount]) => {
          const numericAmount = Number(amount);
          if (!Number.isFinite(numericAmount)) {
            throw new Error("La API devolvió un total mensual inválido.");
          }
          return [month, numericAmount];
        }),
      );
      if (!Number.isFinite(salesTotal)) {
        throw new Error("La API devolvió un total de ventas inválido.");
      }

      setSriResult((current) => {
        const invoicesByAccessKey = new Map(
          (current?.invoices ?? []).map((invoice) => [invoice.access_key, invoice]),
        );
        for (const invoice of data.invoices ?? []) {
          invoicesByAccessKey.set(invoice.access_key, invoice);
        }
        return {
          ...data,
          sales_total: salesTotal,
          monthly_totals: { ...current?.monthly_totals, ...monthlyTotals },
          invoices: [...invoicesByAccessKey.values()],
          pagination_complete: current?.invoices.length
            ? current.pagination_complete
            : data.pagination_complete,
        };
      });
      setSriResultFromDb(false);
      setSriPassword("");
    } catch (exception) {
      setSriError(exception instanceof Error ? exception.message : "Error");
    } finally {
      setSriLoading(false);
    }
  }

  function logoutFacturador() {
    setSriResult(null);
    setSriResultFromDb(false);
    setSriUsername("");
    setSriPassword("");
    setSriError("");
    setSelectedMonths([]);
    if (activeContributorId || activeClient) {
      cargarDatosFacturadorPersistidos(session.access_token, activeContributorId, activeClient?.id)
        .then((result) => {
          setSriResult(result);
          setSriResultFromDb(Boolean(result));
        })
        .catch((exception: unknown) => {
          setDataRefreshError(exception instanceof Error ? exception.message : "No se pudo cargar el historial del Facturador.");
        });
    }
  }

  function toggleMonthSelection(month: string) {
    setSelectedMonths((current) =>
      current.includes(month) ? current.filter((m) => m !== month) : [...current, month]
    );
  }

  function toggleSemesterSelection(semester: string) {
    setSelectedSemesters((current) => (
      current.includes(semester)
        ? current.filter((item) => item !== semester)
        : [...current, semester]
    ));
  }

  function toggleAllMonths() {
    const allMonths = analysisMonthKeys
      .filter((month) => month.startsWith(`${fechaEcuador().year}-`));
    if (allMonths.every((month) => selectedMonths.includes(month))) {
      setSelectedMonths([]);
    } else {
      setSelectedMonths(allMonths);
    }
  }

  // Calcular totales según el modo de visualización
  const getFilteredTotals = () => {
    if (!sriResult && purchaseMonthKeys.length === 0) {
      return { total: 0, displayData: [] as Array<{ key: string; label: string; amount: number; sublabel: string }> };
    }

    const currentYearPrefix = `${fechaEcuador().year}-`;
    const monthlyTotals = Object.fromEntries(
      analysisMonthKeys
        .filter((month) => month.startsWith(currentYearPrefix))
        .map((month) => [month, Number(sriResult?.monthly_totals[month] ?? 0)]),
    );
    const monthNames = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];
    const currentYear = fechaEcuador().year;

    if (viewMode === "month") {
      const displayData = Object.entries(monthlyTotals).map(([month, amount]) => ({
        key: month,
        label: etiquetaMesDesdeClave(month, currentYear, monthNames),
        amount: Number(amount),
        sublabel: "Valor total extraído del Facturador SRI"
      }));
      const total = displayData
        .filter((item) => selectedMonths.includes(item.key))
        .reduce((sum, d) => sum + d.amount, 0);
      return { total, displayData };
    } else if (viewMode === "semester") {
      const semester1 = Object.entries(monthlyTotals)
        .filter(([key]) => {
          const month = mesNumeroDesdeClave(key);
          return month !== null && month <= 6;
        })
        .reduce((sum, [, value]) => sum + Number(value), 0);
      const semester2 = Object.entries(monthlyTotals)
        .filter(([key]) => {
          const month = mesNumeroDesdeClave(key);
          return month !== null && month >= 7;
        })
        .reduce((sum, [, value]) => sum + Number(value), 0);
      const displayData = [
        { key: "S1", label: `Primer Semestre ${currentYear}`, amount: semester1, sublabel: "Enero — Junio" },
        { key: "S2", label: `Segundo Semestre ${currentYear}`, amount: semester2, sublabel: "Julio — Diciembre" }
      ];
      const total = displayData
        .filter((item) => selectedSemesters.includes(item.key))
        .reduce((sum, item) => sum + item.amount, 0);
      return { total, displayData };
    } else {
      const total = Object.values(monthlyTotals).reduce((sum, value) => sum + Number(value), 0);
      const displayData = [
        { key: "Y", label: `Año ${currentYear}`, amount: total, sublabel: "Total anual de ventas" }
      ];
      return { total, displayData };
    }
  };

  const filteredData = getFilteredTotals();
  const comparisonMonths = new Set(
    viewMode === "month"
      ? selectedMonths
      : viewMode === "semester"
        ? analysisMonthKeys.filter((month) => {
            const number = mesNumeroDesdeClave(month);
            return number !== null && selectedSemesters.includes(number <= 6 ? "S1" : "S2");
          })
        : analysisMonthKeys
          .filter((month) => month.startsWith(`${fechaEcuador().year}-`)),
  );

  async function refreshDashboardData() {
    setRefreshingData(true);
    try {
      await onRefreshData(session.access_token);
      setDataRefreshError("");
      setDataUpdatedAt(new Date());
    } catch (exception) {
      setDataRefreshError(exception instanceof Error ? exception.message : "No se pudieron actualizar los comprobantes.");
    } finally {
      setRefreshingData(false);
    }
  }

  async function guardarResumenSeleccionado() {
    if (!activeClient) {
      setDataRefreshError("Guarda primero la ficha de este cliente para asociar sus resúmenes.");
      return;
    }

    const selectedDrafts = borradores.filter(
        (borrador) => Boolean(
          borrador.contribuyenteRuc === activeClient.ruc
          && borrador.claveAcceso
          && selectedAccessKeys.includes(borrador.claveAcceso),
        ),
    );
    const lote = crearResumenesCompras(selectedDrafts);
    if (lote.clavesAcceso.length === 0) {
      setDataRefreshError("No hay comprobantes seleccionados con XML y fecha válidos para resumir.");
      return;
    }

    setSavingPurchaseSummaries(true);
    setDataRefreshError("");
    try {
      await guardarResumenesComprasCliente(
        session.access_token,
        activeClient.id,
        lote.clavesAcceso,
        lote.resumenes,
      );
      setResumenesCompras(await cargarResumenesComprasCliente(session.access_token, activeClient.id));
      await onRefreshData(session.access_token);
      setSelectedAccessKeys((current) => current.filter((key) => !lote.clavesAcceso.includes(key)));
      const count = lote.resumenes.reduce((total, summary) => total + summary.comprobantes_count, 0);
      setClientSaveNotice(
        `Se guardó el resumen mensual de ${count} comprobantes; no se almacenaron facturas individuales.${lote.noProcesables > 0 ? ` ${lote.noProcesables} comprobantes sin XML o fecha válida quedaron fuera.` : ""}`,
      );
    } catch (exception) {
      setDataRefreshError(exception instanceof Error ? exception.message : "No se pudieron guardar los resúmenes seleccionados.");
    } finally {
      setSavingPurchaseSummaries(false);
    }
  }

  function analizarNuevosComprobantes() {
    if (!avisoComprobantesNuevos) return;
    setViewingClientId(null);
    setSelectedDraftRuc(avisoComprobantesNuevos.contribuyenteRuc ?? "");
    setSriContributorId(
      draftContributorOptions.find((option) => option.ruc === avisoComprobantesNuevos.contribuyenteRuc)
        ?.contribuyente?.id ?? "",
    );
    setSelectedAccessKeys(avisoComprobantesNuevos.clavesAcceso);
    setDocumentMode("purchases");
    setActiveView("procesador");
    setAvisoComprobantesNuevos(null);
    setErrorReinicioContabilidad("");
  }

  function crearFichaDesdeAviso() {
    if (!avisoComprobantesNuevos?.contribuyenteRuc) return;
    const option = draftContributorOptions.find(
      (item) => item.ruc === avisoComprobantesNuevos.contribuyenteRuc,
    );
    setViewingClientId(null);
    setSelectedDraftRuc(avisoComprobantesNuevos.contribuyenteRuc);
    setSriContributorId(option?.contribuyente?.id ?? "");
    setSelectedContributorId(option?.contribuyente?.id ?? "");
    setClientRuc(avisoComprobantesNuevos.contribuyenteRuc);
    setClientName(avisoComprobantesNuevos.contribuyenteNombre ?? option?.razonSocial ?? "");
    setClientError("");
    setClientSaveNotice("");
    setSelectedAccessKeys(avisoComprobantesNuevos.clavesAcceso);
    setAvisoComprobantesNuevos(null);
    setShowClientForm(true);
  }

  async function iniciarNuevaContabilidad() {
    const aviso = avisoComprobantesNuevos;
    const cliente = aviso?.cliente;
    if (!cliente) return;

    setReiniciandoContabilidad(true);
    setErrorReinicioContabilidad("");
    let reinicioCompletado = false;
    try {
      const response = await fetch(`${supabaseUrl}/rest/v1/rpc/reiniciar_contabilidad_cliente`, {
        method: "POST",
        headers: {
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${session.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ p_cliente_id: cliente.id }),
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(detail || response.statusText);
      }

      reinicioCompletado = true;
      setSelectedAccessKeys(aviso.clavesAcceso);
      setAvisoComprobantesNuevos(null);
      setDocumentMode("purchases");
      setActiveView("procesador");
      await onRefreshData(session.access_token);
      const result = await cargarDatosFacturadorPersistidos(session.access_token, activeContributorId, cliente.id);
      setSriResult(result);
      setSriResultFromDb(Boolean(result));
    } catch (exception) {
      const detail = exception instanceof Error ? exception.message : "Error desconocido.";
      if (reinicioCompletado) {
        setDataRefreshError(`La contabilidad se reinició, pero no se pudo actualizar la pantalla: ${detail}`);
      } else {
        setErrorReinicioContabilidad(`No se pudo iniciar una nueva contabilidad: ${detail}`);
      }
    } finally {
      setReiniciandoContabilidad(false);
    }
  }

  function toggleInvoiceSelection(accessKey: string, checked: boolean) {
    setSelectedAccessKeys((current) => (
      checked
        ? current.includes(accessKey) ? current : [...current, accessKey]
        : current.filter((key) => key !== accessKey)
    ));
  }

  function selectContributor(id: string) {
    setSelectedContributorId(id);
    const selected = contribuyentes.find((item) => item.id === id);
    if (selected) {
      setClientRuc(selected.ruc);
      setClientName(selected.razon_social ?? "");
    }
  }

  function abrirFichaClienteDelContribuyente() {
    setSelectedContributorId(selectedContributor?.id ?? "");
    setClientRuc(activeContributorRuc ?? "");
    setClientName(selectedContributorName ?? "");
    setClientError("");
    setShowClientForm(true);
  }

  async function submitClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingClient(true);
    setClientError("");
    setClientSaveNotice("");
    const normalizedPhone = normalizarTelefonoEcuador(clientPhone).trim();
    const selectedContributor = contribuyentes.find(
      (item) => item.id === selectedContributorId && item.ruc === clientRuc.trim(),
    ) ?? contribuyentes.find((item) => item.ruc === clientRuc.trim());
    let clienteGuardado = false;
    try {
      const activeSession = await supabaseRefreshSession(session.refresh_token);
      onSessionUpdated(activeSession);
      const saved = await guardarCliente(activeSession.access_token, activeSession.user.id, {
        contribuyente_id: selectedContributor?.id ?? null,
        ruc: clientRuc.trim(),
        razon_social: clientName.trim(),
        correo: clientEmail.trim() || null,
        telefono: normalizedPhone === "+593" ? null : normalizedPhone,
        tipo_declaracion: declarationType,
        notas: clientNotes.trim() || null,
      });
      onClientSaved(saved);
      clienteGuardado = true;

      const borradoresActuales = await cargarBorradores(activeSession.access_token);
      const borradoresCliente = borradoresActuales.filter(
        (borrador) => borrador.contribuyenteRuc === saved.ruc,
      );
      const resumenLote = crearResumenesCompras(borradoresCliente);
      if (resumenLote.clavesAcceso.length > 0) {
        await guardarResumenesComprasCliente(
          activeSession.access_token,
          saved.id,
          resumenLote.clavesAcceso,
          resumenLote.resumenes,
        );
      }
      const loadedPurchaseSummaries = await cargarResumenesComprasCliente(
        activeSession.access_token,
        saved.id,
      );
      setResumenesCompras(loadedPurchaseSummaries);
      await onRefreshData(activeSession.access_token);

      const cantidadResumida = resumenLote.resumenes.reduce(
        (total, resumen) => total + resumen.comprobantes_count,
        0,
      );
      setClientSaveNotice(
        cantidadResumida > 0 || resumenLote.noProcesables > 0
          ? `Cliente guardado. Se almacenaron resúmenes mensuales de ${cantidadResumida} comprobantes; no se guardaron facturas individuales.${resumenLote.noProcesables > 0 ? ` ${resumenLote.noProcesables} comprobantes sin XML válido o fecha reconocible no se incluyeron.` : ""}`
          : "Cliente guardado. No había comprobantes listos para crear resúmenes mensuales.",
      );
      setShowClientForm(false);
      setSelectedContributorId("");
      setClientRuc("");
      setClientName("");
      setClientEmail("");
      setClientPhone("+593 ");
      setDeclarationType("mensual");
      setClientNotes("");
    } catch (exception) {
      const detail = exception instanceof Error ? exception.message : "Error desconocido.";
      setClientError(
        clienteGuardado
          ? `El cliente quedó guardado, pero sus comprobantes no se confirmaron como permanentes: ${detail}`
          : `No se pudo guardar el cliente: ${detail}`,
      );
    } finally {
      setSavingClient(false);
    }
  }

  function editarCliente(cliente: Cliente) {
    const contributor = contribuyentes.find((item) => item.id === cliente.contribuyente_id);
    setSelectedContributorId(contributor?.id ?? "");
    setClientRuc(cliente.ruc ?? "");
    setClientName(cliente.razon_social);
    setClientEmail(cliente.correo ?? "");
    setClientPhone(normalizarTelefonoEcuador(cliente.telefono ?? ""));
    setDeclarationType(cliente.tipo_declaracion ?? "mensual");
    setClientNotes(cliente.notas ?? "");
    setClientError("");
    setShowClientForm(true);
  }

  function verClienteEnDashboard(cliente: Cliente) {
    const contributor = contribuyentes.find((item) => item.id === cliente.contribuyente_id)
      ?? contribuyentes.find((item) => item.ruc === cliente.ruc);
    setSriContributorId(contributor?.id ?? "");
    setViewingClientId(cliente.id);
    setResumenesCompras([]);
    setCargandoResumenesCompras(true);
    setActiveView("procesador");
    setDocumentMode("purchases");
    const requestId = ++purchaseSummaryRequest.current;
    cargarResumenesComprasCliente(session.access_token, cliente.id)
      .then((summaries) => {
        if (purchaseSummaryRequest.current === requestId) setResumenesCompras(summaries);
      })
      .catch((exception: unknown) => {
        if (purchaseSummaryRequest.current === requestId) {
          setDataRefreshError(
            exception instanceof Error ? exception.message : "No se pudieron cargar los resúmenes guardados.",
          );
        }
      })
      .finally(() => {
        if (purchaseSummaryRequest.current === requestId) setCargandoResumenesCompras(false);
      });
    void refreshDashboardData();
  }

  function construirMensaje(cliente: Cliente) {
    const dueDate = fechaMaximaDeclaracion(cliente.tipo_declaracion, cliente.ruc)?.fecha;
    return messageTemplate
      .replaceAll("{nombre}", cliente.razon_social)
      .replaceAll("{ruc}", cliente.ruc ?? "")
      .replaceAll("{dia_limite}", dueDate ? formatearFecha(dueDate) : "no disponible");
  }

  function solicitarCambioEstadoDeclaracion(
    cliente: Cliente,
    estadoActual: "pendiente" | "declarado",
  ) {
    setClientStatusError("");
    setCambioEstadoDeclaracion({ cliente, estadoActual });
  }

  async function confirmarCambioEstadoDeclaracion() {
    if (!cambioEstadoDeclaracion) return;
    const { cliente, estadoActual } = cambioEstadoDeclaracion;
    const due = fechaMaximaDeclaracion(cliente.tipo_declaracion, cliente.ruc);
    if (!due) {
      setClientStatusError(`No se puede calcular el vencimiento de ${cliente.razon_social}: verifica su RUC.`);
      return;
    }

    const existing = seguimientos.find((item) => (
      item.cliente_id === cliente.id
      && item.tipo_declaracion === cliente.tipo_declaracion
      && item.periodo_inicio === due.periodoInicio
      && item.periodo_fin === due.periodoFin
    ));
    const nextState = estadoActual === "declarado" ? "pendiente" : "declarado";
    setSavingDeclarationClientId(cliente.id);
    setClientStatusError("");
    try {
      const today = fechaEcuador();
      const seguimiento = await guardarSeguimientoCliente(session.access_token, session.user.id, {
        cliente_id: cliente.id,
        tipo_declaracion: cliente.tipo_declaracion,
        periodo_inicio: due.periodoInicio,
        periodo_fin: due.periodoFin,
        estado: nextState,
        fecha_declaracion: nextState === "declarado"
          ? fechaIsoDesdeUTC(today.year, today.month, today.day)
          : null,
        notas: existing?.notas ?? null,
      });
      onSeguimientoSaved(seguimiento);
      setCambioEstadoDeclaracion(null);
    } catch (exception) {
      setClientStatusError(exception instanceof Error ? exception.message : "No se pudo actualizar la declaración.");
    } finally {
      setSavingDeclarationClientId(null);
    }
  }

  async function confirmarArchivadoCliente() {
    if (!clienteParaArchivar) return;
    setArchivandoClienteId(clienteParaArchivar.id);
    setClientActionError("");
    try {
      await archivarCliente(session.access_token, clienteParaArchivar.id);
      onClientArchived(clienteParaArchivar.id);
      if (sriClientId === clienteParaArchivar.id) setSriClientId("");
      setClienteParaArchivar(null);
    } catch (exception) {
      setClientActionError(exception instanceof Error ? exception.message : "No se pudo archivar el cliente.");
    } finally {
      setArchivandoClienteId(null);
    }
  }

  function notificarCliente(cliente: Cliente, canal: "email" | "whatsapp") {
    const message = construirMensaje(cliente);
    if (canal === "email") {
      if (!cliente.correo) return;
      const composeUrl = new URL("https://mail.google.com/mail/");
      composeUrl.searchParams.set("view", "cm");
      composeUrl.searchParams.set("fs", "1");
      composeUrl.searchParams.set("to", cliente.correo);
      composeUrl.searchParams.set("su", "Recordatorio de declaración SRI");
      composeUrl.searchParams.set("body", message);
      window.open(composeUrl.toString(), "_blank", "noopener,noreferrer");
      return;
    }
    const phone = (cliente.telefono ?? "").replace(/\D/g, "");
    if (!phone) return;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
  }

  const maxConsultationDate = ayerEcuadorISO();
  const seguimientoPorCliente = seguimientoRecientePorCliente(seguimientos);
  const selectedContributorClients = clientes.filter(
    (cliente) => cliente.contribuyente_id === activeContributorId
      || (activeContributorRuc && cliente.ruc === activeContributorRuc),
  );
  const visibleFacturas = facturas.filter(
    (factura) => viewingClient
      ? factura.cliente_id === viewingClient.id
        || (!factura.cliente_id && (
          factura.contribuyente_id === viewingContributor?.id
          || factura.contribuyente_ruc === viewingClient.ruc
        ))
      : !activeContributorId
        ? !activeContributorRuc || factura.contribuyente_ruc === activeContributorRuc
        : factura.contribuyente_id === activeContributorId
          || factura.contribuyente_ruc === activeContributorRuc,
  );
  const visibleBorradores = borradores.filter(
    (borrador) => viewingClient
      ? borrador.contribuyenteRuc === viewingClient.ruc
      : !activeContributorRuc || borrador.contribuyenteRuc === activeContributorRuc,
  );
  const normalizedInvoiceSearch = invoiceSearch.replace(/\D/g, "");
  const matchesInvoiceNumber = (accessKey: string | null) => (
    !normalizedInvoiceSearch
      || (accessKey?.slice(24, 39) ?? "").includes(normalizedInvoiceSearch)
  );
  const savedAccessKeys = new Set(visibleFacturas.map((factura) => factura.clave_acceso).filter((key): key is string => Boolean(key)));
  const tableFacturas = visibleFacturas
    .filter((factura) => matchesInvoiceNumber(factura.clave_acceso))
    .sort((a, b) => fechaOrdenable(a.fecha_emision ?? a.guardado_en) - fechaOrdenable(b.fecha_emision ?? b.guardado_en));
  const tableBorradores = visibleBorradores
    .filter((borrador) => matchesInvoiceNumber(borrador.claveAcceso))
    .filter((borrador) => !borrador.claveAcceso || !savedAccessKeys.has(borrador.claveAcceso))
    .sort((a, b) => fechaOrdenable(a.fecha) - fechaOrdenable(b.fecha));
  const groupedInvoices = new Map<string, {
    saved: Factura[];
    drafts: Borrador[];
    summaries: ResumenCompraMensual[];
  }>();
  for (const factura of tableFacturas) {
    const month = mesClaveDesdeFecha(factura.fecha_emision ?? factura.guardado_en) ?? "sin-fecha";
    const group = groupedInvoices.get(month) ?? { saved: [], drafts: [], summaries: [] };
    group.saved.push(factura);
    groupedInvoices.set(month, group);
  }
  for (const borrador of tableBorradores) {
    const month = mesClaveDesdeFecha(borrador.fecha) ?? "sin-fecha";
    const group = groupedInvoices.get(month) ?? { saved: [], drafts: [], summaries: [] };
    group.drafts.push(borrador);
    groupedInvoices.set(month, group);
  }
  for (const summary of resumenesCompras) {
    const month = mesClaveDesdeFecha(summary.periodo_mes) ?? "sin-fecha";
    const group = groupedInvoices.get(month) ?? { saved: [], drafts: [], summaries: [] };
    group.summaries.push(summary);
    groupedInvoices.set(month, group);
  }
  const invoiceMonthGroups = [...groupedInvoices.entries()].sort(([monthA], [monthB]) => {
    if (monthA === "sin-fecha") return 1;
    if (monthB === "sin-fecha") return -1;
    return monthA.localeCompare(monthB);
  });
  const selectableAccessKeys = [
    ...tableFacturas.flatMap((factura) => (
      factura.clave_acceso && factura.estado_extraccion === "XML_OBTENIDO" ? [factura.clave_acceso] : []
    )),
    ...tableBorradores.flatMap((borrador) => (
      borrador.claveAcceso && borrador.xmlRecibido && !borrador.motivoFallo ? [borrador.claveAcceso] : []
    )),
  ];
  const selectedClientDraftCount = tableBorradores.filter(
    (borrador) => Boolean(borrador.claveAcceso && selectedAccessKeys.includes(borrador.claveAcceso)),
  ).length;
  const contributorSelectableAccessKeys = [
    ...visibleFacturas.flatMap((factura) => (
      factura.clave_acceso && factura.estado_extraccion === "XML_OBTENIDO" ? [factura.clave_acceso] : []
    )),
    ...visibleBorradores.flatMap((borrador) => (
      borrador.claveAcceso && borrador.xmlRecibido && !borrador.motivoFallo ? [borrador.claveAcceso] : []
    )),
  ];
  const purchaseKeySignature = contributorSelectableAccessKeys.join("|");
  useEffect(() => {
    const previous = previousPurchaseSelection.current;
    const keys = purchaseKeySignature ? purchaseKeySignature.split("|") : [];
    const contributorChanged = previous.contributorId !== activeContributorId
      || previous.contributorRuc !== activeContributorRuc;
    const scopeId = viewingClient?.id ?? activeContributorId ?? activeContributorRuc;
    const scopeChanged = previous.scopeId !== scopeId;
    if (!contributorChanged && !scopeChanged && previous.keys.join("|") === purchaseKeySignature) return;

    previousPurchaseSelection.current = {
      contributorId: activeContributorId,
      contributorRuc: activeContributorRuc,
      scopeId,
      keys,
    };
    const validKeys = new Set(keys);
    const previouslyKnownKeys = new Set(previous.keys);
    const savedKeys = new Set(
      visibleFacturas
        .map((factura) => factura.clave_acceso)
        .filter((key): key is string => Boolean(key)),
    );
    const newlyArrivedDraftKeys = keys.filter(
      (key) => !previouslyKnownKeys.has(key) && !savedKeys.has(key),
    );
    const newlyVisibleSavedKeys = keys.filter(
      (key) => !previouslyKnownKeys.has(key) && savedKeys.has(key),
    );
    setSelectedAccessKeys((selected) => {
      if (viewingClient && scopeChanged) return [...savedKeys];
      if (contributorChanged) return keys;
      return [...new Set([
        ...selected.filter((key) => validKeys.has(key) && !newlyArrivedDraftKeys.includes(key)),
        ...newlyVisibleSavedKeys,
      ])];
    });
    if (!scopeChanged && !contributorChanged && newlyArrivedDraftKeys.length > 0) {
      const firstDraft = borradores.find((draft) => (
        draft.claveAcceso && newlyArrivedDraftKeys.includes(draft.claveAcceso)
      ));
      const datosOficiales = firstDraft?.datosContribuyente;
      const rawOfficial = datosOficiales?.datosOficiales;
      const official = rawOfficial && typeof rawOfficial === "object"
        ? rawOfficial as Record<string, unknown>
        : datosOficiales;
      const officialName = officialValue(official, ["razonSocial"]);
      const contribuyenteRuc = firstDraft?.contribuyenteRuc ?? activeContributorRuc;
      setAvisoComprobantesNuevos({
        cliente: activeClient ?? clientes.find((client) => client.ruc === contribuyenteRuc) ?? null,
        clavesAcceso: newlyArrivedDraftKeys,
        contribuyenteRuc,
        contribuyenteNombre: officialName !== "—"
          ? officialName
          : selectedContributorName,
      });
    }
  }, [activeClient, activeContributorId, activeContributorRuc, borradores, clientes, purchaseKeySignature, selectedContributorName, viewingClient, visibleFacturas]);

  const purchaseSummary = {
    base: 0,
    iva: 0,
    notaCreditoIva: 0,
    notaDebitoIva: 0,
    retencionRenta: 0,
    retencionIva: 0,
    total: 0,
    baseAtRate: new Map<number, number>(),
    ivaAtRate: new Map<number, number>(),
  };
  const summarizedAccessKeys = new Set<string>();
  const buyerByContributorRuc = new Map<string, { nombre: string; identificacion: string | null }>();
  const toCents = (amount: number) => Math.round((amount + Number.EPSILON) * 100);
  const registerBuyer = (contribuyenteRuc: string | null, preview: XmlPreview | null) => {
    if (!contribuyenteRuc || !preview?.compradorNombre) return;
    const current = buyerByContributorRuc.get(contribuyenteRuc);
    if (!current || (!current.identificacion && preview.compradorIdentificacion)) {
      buyerByContributorRuc.set(contribuyenteRuc, {
        nombre: preview.compradorNombre,
        identificacion: preview.compradorIdentificacion,
      });
    }
  };
  for (const factura of visibleFacturas) {
    registerBuyer(factura.contribuyente_ruc, analizarXmlTemporal(factura.xml_original, factura.clave_acceso));
  }
  for (const borrador of visibleBorradores) {
    registerBuyer(borrador.contribuyenteRuc, analizarXmlTemporal(borrador.xmlString, borrador.claveAcceso));
  }
  const addPurchaseSummary = (
    accessKey: string | null,
    xml: string | null,
    contribuyenteRuc: string | null,
    tipoComprobante: string | null,
    savedTaxes: Factura["facturas_impuestos"] = [],
    savedTotals: FacturaTotales | null = null,
  ) => {
    if (!accessKey || summarizedAccessKeys.has(accessKey)) return;
    const preview = analizarXmlTemporal(xml, accessKey);
    registerBuyer(contribuyenteRuc, preview);
    if (!selectedAccessKeys.includes(accessKey)) return;
    if (!xml && !savedTaxes.length && !savedTotals) return;
    summarizedAccessKeys.add(accessKey);
    const taxes = preview?.impuestos.length
      ? preview.impuestos
      : savedTaxes.map((tax) => ({
          codigo: null,
          tarifa: Number(tax.tarifa),
          base: Number(tax.base_imponible ?? 0),
          valor: Number(tax.valor ?? 0),
        }));
    const documentType = preview?.tipoComprobante ?? tipoComprobante;
    const isCreditNote = documentType === "NOTA_CREDITO" || accessKey.slice(8, 10) === "04";
    const isDebitNote = documentType === "NOTA_DEBITO" || accessKey.slice(8, 10) === "05";
    const isRetentionDocument = documentType === "RETENCION"
      || accessKey.slice(8, 10) === "07"
      || (preview?.retencionRenta !== null && preview?.retencionRenta !== undefined);
    const ivaBaseTaxes = taxes.some((tax) => tax.codigo === "2")
      ? taxes.filter((tax) => tax.codigo === "2")
      : taxes.filter((tax) => tax.codigo === null);
    const ivaTaxes = taxes.some((tax) => tax.codigo === "2")
      ? taxes.filter((tax) => tax.codigo === "2")
      : taxes.filter((tax) => tax.codigo === null && tax.tarifa > 0);
    const ivaTotal = ivaTaxes.reduce((sum, tax) => sum + toCents(tax.valor), 0);
    if (isCreditNote || isDebitNote) {
      if (isCreditNote) purchaseSummary.notaCreditoIva += Math.abs(ivaTotal);
      if (isDebitNote) purchaseSummary.notaDebitoIva += Math.abs(ivaTotal);
    }

    if (!isCreditNote && !isDebitNote) {
      for (const tax of ivaBaseTaxes) {
        const rateBaseCents = toCents(tax.base);
        purchaseSummary.baseAtRate.set(
          tax.tarifa,
          (purchaseSummary.baseAtRate.get(tax.tarifa) ?? 0) + rateBaseCents,
        );
      }

      const taxBaseCents = ivaBaseTaxes.reduce((sum, tax) => sum + toCents(tax.base), 0);
      const invoiceBase = isRetentionDocument
        ? null
        : ivaBaseTaxes.length ? taxBaseCents : preview?.base === null || preview?.base === undefined
          ? null
          : toCents(preview.base);
      if (invoiceBase !== null) purchaseSummary.base += invoiceBase;

      for (const tax of ivaTaxes) {
        const rateIvaCents = toCents(tax.valor);
        purchaseSummary.ivaAtRate.set(
          tax.tarifa,
          (purchaseSummary.ivaAtRate.get(tax.tarifa) ?? 0) + rateIvaCents,
        );
      }
      if (!isRetentionDocument) {
        purchaseSummary.iva += ivaTotal;
      }
    }

    if (preview?.retencionRenta !== null && preview?.retencionRenta !== undefined) {
      purchaseSummary.retencionRenta += toCents(preview.retencionRenta);
    } else if (savedTotals?.retencion_renta !== null && savedTotals?.retencion_renta !== undefined) {
      purchaseSummary.retencionRenta += toCents(Number(savedTotals.retencion_renta));
    }
    if (preview?.retencionIva !== null && preview?.retencionIva !== undefined) {
      purchaseSummary.retencionIva += toCents(preview.retencionIva);
    } else if (savedTotals?.retencion_iva !== null && savedTotals?.retencion_iva !== undefined) {
      purchaseSummary.retencionIva += toCents(Number(savedTotals.retencion_iva));
    }
    const invoiceTotal = preview?.totalNeto ?? savedTotals?.importe_total ?? null;
    if (invoiceTotal !== null && !isRetentionDocument && !isCreditNote && !isDebitNote) {
      purchaseSummary.total += toCents(invoiceTotal);
    }
  };
  for (const factura of visibleFacturas) {
    addPurchaseSummary(
      factura.clave_acceso,
      factura.xml_original,
      factura.contribuyente_ruc,
      factura.tipo_comprobante,
      factura.facturas_impuestos,
      obtenerTotalesFactura(factura),
    );
  }
  for (const borrador of visibleBorradores) {
    addPurchaseSummary(
      borrador.claveAcceso,
      borrador.xmlString,
      borrador.contribuyenteRuc,
      null,
    );
  }
  if (viewingClient) {
    for (const summary of resumenesCompras) {
      const month = mesClaveDesdeFecha(summary.periodo_mes);
      if (!month || !comparisonMonths.has(month)) continue;
      purchaseSummary.base += toCents(Number(summary.base_compras));
      purchaseSummary.iva += toCents(Number(summary.iva_compras));
      purchaseSummary.total += toCents(Number(summary.total_compras));
      purchaseSummary.notaCreditoIva += toCents(Number(summary.iva_nota_credito));
      purchaseSummary.notaDebitoIva += toCents(Number(summary.iva_nota_debito));
      purchaseSummary.retencionIva += toCents(Number(summary.retencion_iva));
      purchaseSummary.retencionRenta += toCents(Number(summary.retencion_renta));
      for (const detail of summary.detalle_tarifas ?? []) {
        purchaseSummary.baseAtRate.set(
          Number(detail.tarifa),
          (purchaseSummary.baseAtRate.get(Number(detail.tarifa)) ?? 0)
            + toCents(Number(detail.base)),
        );
        if (Number(detail.iva) > 0) {
          purchaseSummary.ivaAtRate.set(
            Number(detail.tarifa),
            (purchaseSummary.ivaAtRate.get(Number(detail.tarifa)) ?? 0)
              + toCents(Number(detail.iva)),
          );
        }
      }
    }
  }
  const buyerForRuc = (ruc: string) => buyerByContributorRuc.get(ruc)
    ?? [...buyerByContributorRuc.values()].find((buyer) => (
      buyer.identificacion
      && (
        buyer.identificacion === ruc
        || (/^\d{13}$/.test(ruc) && ruc.slice(0, 10) === buyer.identificacion)
      )
    ));
  const visibleBuyer = [
    ...visibleFacturas.map((factura) => analizarXmlTemporal(factura.xml_original, factura.clave_acceso)),
    ...visibleBorradores.map((borrador) => analizarXmlTemporal(borrador.xmlString, borrador.claveAcceso)),
  ].find((preview) => preview?.compradorNombre);
  const selectedBuyer = (activeContributorRuc
    ? buyerForRuc(activeContributorRuc)
    : null) ?? (visibleBuyer?.compradorNombre
    ? {
        nombre: visibleBuyer.compradorNombre,
        identificacion: visibleBuyer.compradorIdentificacion,
      }
    : [...buyerByContributorRuc.values()][0] ?? null);
  const purchaseRates = [0, 5, 8, 15];
  const allSelectableSelected = selectableAccessKeys.length > 0
    && selectableAccessKeys.every((key) => selectedAccessKeys.includes(key));
  const currentInvoices = sriResult?.invoices.filter((invoice) => !invoice.download_error) ?? [];
  const periodInvoices = currentInvoices.filter((invoice) => {
    const monthKey = mesClaveDesdeFecha(invoice.date);
    return monthKey !== null && comparisonMonths.has(monthKey);
  });
  const salesVatAvailable = Boolean(
    sriResult
      && sriResult.pagination_complete
      && periodInvoices.length > 0
      && currentInvoices.length === sriResult.invoices.length
      && currentInvoices.every((invoice) => mesClaveDesdeFecha(invoice.date) !== null)
      && periodInvoices.every((invoice) => (
        typeof invoice.analysis?.valor_iva === "number"
        && Number.isFinite(invoice.analysis.valor_iva)
      )),
  );
  const generatedVat = periodInvoices.reduce(
    (total, invoice) => total + (invoice.analysis?.valor_iva ?? 0),
    0,
  );
  const salesVatNote = "El Facturador no entregó un desglose completo del IVA de ventas; no se estima un valor a pagar con datos incompletos.";

  const comparativo = construirComparativo(
    viewMode,
    salesVatAvailable ? generatedVat : null,
    purchaseSummary.iva / 100,
    purchaseSummary.notaCreditoIva / 100,
    purchaseSummary.notaDebitoIva / 100,
    purchaseSummary.retencionIva / 100,
    purchaseSummary.retencionRenta / 100,
    filteredData.total,
    purchaseSummary.base / 100,
    salesVatNote,
  );
  const comparativoToneClass: Record<FilaComparativo["tono"], string> = {
    rose: "text-rose-700",
    emerald: "text-emerald-700",
    slate: "text-slate-700",
  };

  const navItems: ReadonlyArray<readonly ["procesador" | "clientes" | "plantillas" | "soporte" | "admin", string, string]> = [
    ["procesador", "🧾", "Procesador SRI"],
    ["clientes", "👥", "Clientes / CRM"],
    ["plantillas", "📋", "Plantillas"],
    ["soporte", "💬", "Soporte"],
    ...(esSuperadmin ? ([["admin", "🛡️", "Usuarios & Pagos"]] as const) : []),
  ];

  function renderNav(compact: boolean) {
    return navItems.map(([view, icon, label]) => (
      <button
        key={view}
        type="button"
        title={compact ? label : undefined}
        onClick={() => { setActiveView(view); setSidebarMobileOpen(false); }}
        className={`flex w-full items-center rounded-xl text-left text-sm font-semibold transition ${
          compact ? "justify-center px-2 py-3" : "gap-3 px-4 py-3"
        } ${
          activeView === view
            ? view === "admin"
              ? "bg-purple-600 text-white shadow-md shadow-purple-600/30"
              : "bg-blue-600 text-white shadow-md shadow-blue-600/20"
            : view === "admin"
              ? "text-purple-300 hover:bg-slate-800 hover:text-white"
              : "text-slate-400 hover:bg-slate-800 hover:text-white"
        }`}
      >
        <span className="w-5 shrink-0 text-center">{icon}</span>
        {!compact && label}
      </button>
    ));
  }

  return (
    <main className="flex h-screen overflow-hidden bg-slate-100 text-slate-800">
      {sidebarMobileOpen && (
        <button type="button" aria-label="Cerrar menú" className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden" onClick={() => setSidebarMobileOpen(false)} />
      )}

      <aside className={`z-40 flex shrink-0 flex-col justify-between bg-slate-900 text-slate-300 shadow-xl transition-all duration-200 ${sidebarCollapsed ? "w-[4.25rem]" : "w-52"} ${sidebarMobileOpen ? "fixed inset-y-0 left-0 w-64" : "hidden lg:flex"}`}>
        <div>
          <div className={`flex items-center border-b border-slate-800 bg-slate-950 ${sidebarCollapsed && !sidebarMobileOpen ? "justify-center p-3" : "gap-3 p-4"}`}>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-lg font-bold text-white shadow-lg shadow-blue-500/30">S</span>
            {(!sidebarCollapsed || sidebarMobileOpen) && (
              <div className="min-w-0"><p className="truncate font-bold leading-tight text-white">SYSCONSA</p><p className="truncate text-[10px] font-medium text-blue-400">ERP Tributario</p></div>
            )}
          </div>
          <nav className="space-y-1 p-2">{renderNav(sidebarCollapsed && !sidebarMobileOpen)}</nav>
        </div>
        <div className={`border-t border-slate-800 bg-slate-950/50 ${sidebarCollapsed && !sidebarMobileOpen ? "p-2" : "p-3"}`}>
          {sidebarCollapsed && !sidebarMobileOpen ? (
            <span className="mx-auto flex size-9 items-center justify-center rounded-full border border-slate-600 bg-slate-700 text-[10px] font-bold text-white">{(session.user?.email ?? "SC").slice(0, 2).toUpperCase()}</span>
          ) : (
            <div className="flex items-center gap-2">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-slate-600 bg-slate-700 text-[10px] font-bold text-white">{(session.user?.email ?? "SC").slice(0, 2).toUpperCase()}</span>
              <div className="min-w-0"><p className="truncate text-[11px] font-semibold text-white">{session.user?.email}</p><p className="text-[9px] font-medium text-emerald-400">● Conectado</p></div>
            </div>
          )}
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="z-10 shrink-0 border-b border-slate-200 bg-white px-3 py-2 shadow-sm sm:px-4">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => { if (window.innerWidth >= 1024) setSidebarCollapsed((current) => !current); else setSidebarMobileOpen((current) => !current); }} className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50" aria-label="Alternar menú">
              <span className="block text-sm leading-none">☰</span>
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="truncate text-xs font-bold text-slate-800">SYSCONSA</p>
                {esSuperadmin && (
                  <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[9px] font-black tracking-wide text-purple-700">
                    SUPERADMIN
                  </span>
                )}
              </div>
              <p className="truncate text-[10px] text-slate-500">{session.user?.email}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {esSuperadmin && (
                <button
                  type="button"
                  onClick={() => setActiveView("admin")}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition sm:px-3 ${
                    activeView === "admin"
                      ? "bg-purple-700 text-white shadow-sm"
                      : "border border-purple-300 bg-purple-50 text-purple-700 hover:bg-purple-100"
                  }`}
                >
                  <span>🛡️</span>
                  <span className="hidden sm:inline">Panel</span> Super Admin
                </button>
              )}
              {activeView === "procesador" && (
                <>
                  <button type="button" disabled={!activeContributorRuc} onClick={abrirFichaClienteDelContribuyente} className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 sm:px-3">+ Cliente</button>
                </>
              )}
              <button type="button" onClick={onLogout} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-50 sm:px-3">Salir</button>
            </div>
          </div>
        </header>

        {clientSaveNotice && <div role="status" className="mx-4 mt-3 flex shrink-0 items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 sm:mx-5">
          <p>{clientSaveNotice}</p>
          <button type="button" onClick={() => setClientSaveNotice("")} aria-label="Cerrar aviso" className="font-bold text-emerald-700">×</button>
        </div>}

        {activeView === "procesador" && (
          <div className="flex min-h-0 flex-1 overflow-hidden">
            <div className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-5">

              <section className="shrink-0">
                {viewingClient && <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs">
                  <p className="font-semibold text-blue-900">Dashboard del cliente: {viewingClient.razon_social}</p>
                  <button type="button" onClick={() => {
                    setViewingClientId(null);
                    setSelectedDraftRuc(draftContributorOptions[0]?.ruc ?? "");
                    setSriContributorId(draftContributorOptions[0]?.contribuyente?.id ?? "");
                  }} className="rounded-md border border-blue-200 bg-white px-2.5 py-1 font-bold text-blue-700 hover:bg-blue-100">Volver a comprobantes en borrador</button>
                </div>}
                <div className="rounded-xl border border-slate-800 bg-slate-900 p-3.5 text-white shadow-md">
                  <div className="flex flex-col justify-between gap-2 border-b border-slate-800 pb-2 md:flex-row md:items-center">
                    <div className="min-w-0">
                      <label htmlFor="selected-contributor" className="block text-[10px] font-bold uppercase tracking-wider text-blue-400">Contribuyente seleccionado</label>
                      <select id="selected-contributor" value={viewingClient ? "" : activeContributorRuc ?? ""} onChange={(event) => {
                        const option = draftContributorOptions.find((item) => item.ruc === event.target.value);
                        setViewingClientId(null);
                        setSelectedDraftRuc(event.target.value);
                        setSriContributorId(option?.contribuyente?.id ?? "");
                      }} className="mt-1 block w-full max-w-2xl truncate bg-transparent text-lg font-black tracking-tight text-white outline-none">
                        <option value="" className="text-slate-900">Selecciona un contribuyente</option>
                        {draftContributorOptions.map((item) => <option key={item.ruc} value={item.ruc} className="text-slate-900">{item.razonSocial ?? "Contribuyente"}</option>)}
                      </select>
                      {draftContributorOptions.length === 0 && !viewingClient && <p className="mt-1 text-[10px] text-slate-400">No hay comprobantes en borrador con RUC identificable.</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-right"><p className="text-[9px] font-semibold uppercase text-slate-400">RUC del contribuyente</p><p className="font-mono text-base font-bold tracking-wider text-amber-400">{activeContributorRuc ?? "—"}</p></div>
                      <button type="button" onClick={() => setShowContributorDetails((current) => !current)} className="flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-[10px] font-bold text-slate-300 hover:bg-slate-700">
                        {showContributorDetails ? "Ocultar detalles" : "Ver detalles"}
                        <span className={`transition-transform ${showContributorDetails ? "rotate-180" : ""}`}>▾</span>
                      </button>
                    </div>
                  </div>
                  {showContributorDetails && (
                    <div className="grid grid-cols-2 gap-2 text-xs md:grid-cols-4 xl:grid-cols-8">
                      {[
                        ["Razón Social", selectedContributorName ?? selectedBuyer?.nombre ?? "—"],
                        ["Estado", selectedContributor?.estado ?? officialValue(selectedContributorOfficial, ["estado", "estadoContribuyenteRuc"])],
                        ["Actividad Principal", selectedContributor?.actividad_principal ?? officialValue(selectedContributorOfficial, ["actividadPrincipal", "actividadEconomicaPrincipal"])],
                        ["Tipo Contribuyente", selectedContributor?.tipo_contribuyente ?? officialValue(selectedContributorOfficial, ["tipoContribuyente"])],
                        ["Régimen", selectedContributor?.regimen ?? officialValue(selectedContributorOfficial, ["regimen"])],
                        ["Obligado Contab.", selectedContributor?.obligado_contabilidad ?? officialValue(selectedContributorOfficial, ["obligadoContabilidad", "obligadoLlevarContabilidad"])],
                        ["Agente Retención", selectedContributor?.agente_retencion ?? officialValue(selectedContributorOfficial, ["agenteRetencion"])],
                        ["Contrib. Especial", selectedContributor?.contribuyente_especial ?? officialValue(selectedContributorOfficial, ["contribuyenteEspecial"])],
                        ["Categoría", selectedContributor?.categoria ?? officialValue(selectedContributorOfficial, ["categoria"])],
                        ["F. Inicio Activ.", selectedContributor?.fecha_inicio_actividades ?? officialValue(selectedContributorOfficial, ["fechaInicioActividades", "informacionFechasContribuyente.fechaInicioActividades"])],
                        ["F. Actualización", selectedContributor?.fecha_actualizacion ?? officialValue(selectedContributorOfficial, ["fechaActualizacion", "informacionFechasContribuyente.fechaActualizacion"])],
                        ["F. Cese Activ.", selectedContributor?.fecha_cese_actividades ?? officialValue(selectedContributorOfficial, ["fechaCeseActividades", "informacionFechasContribuyente.fechaCese"])],
                        ["F. Reinicio Activ.", selectedContributor?.fecha_reinicio_actividades ?? officialValue(selectedContributorOfficial, ["fechaReinicioActividades", "informacionFechasContribuyente.fechaReinicioActividades"])],
                        ["Representantes", officialValue(selectedContributorOfficial, ["representantesLegales"])],
                        ["Transacciones inexistentes", officialValue(selectedContributorOfficial, ["transaccionesInexistente"])],
                      ].map(([label, value]) => <div key={label} className="min-w-0 rounded-lg border border-slate-800 bg-slate-800/60 p-2"><span className="block text-[9px] font-medium uppercase text-slate-400">{label}</span><span className="block min-w-0 break-words font-bold leading-relaxed text-slate-200 [overflow-wrap:anywhere]">{value}</span></div>)}
                    </div>
                  )}
                </div>
              </section>


              <div className="grid shrink-0 grid-cols-1 gap-3 md:grid-cols-12">
                <section className="flex flex-col justify-between overflow-hidden rounded-xl border border-blue-200 bg-white p-3 shadow-sm md:col-span-6">
                  <h2 className="mb-2 border-b border-slate-100 pb-2 text-[11px] font-black uppercase tracking-wider text-slate-900">▦ Desglose unificado de bases imponibles</h2>
                  <div className="my-1 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {purchaseRates.map((rate) => {
                      const tone = rate === 0
                        ? "border-slate-200 bg-slate-50 text-slate-800"
                        : rate === 5
                          ? "border-emerald-200 bg-emerald-50/60 text-emerald-800"
                          : rate === 8
                            ? "border-purple-200 bg-purple-50/60 text-purple-800"
                            : "border-blue-200 bg-blue-50/60 text-blue-800";
                      return <div key={rate} className={`rounded-lg border p-1.5 text-center ${tone}`}><p className="text-[9px] font-bold uppercase">Tarifa {rate}%</p><p className="mt-0.5 text-sm font-black">{formatearCentavos(purchaseSummary.baseAtRate.get(rate) ?? 0)}</p></div>;
                    })}
                  </div>
                  <div className="mt-1 flex items-center justify-between border-t border-slate-100 pt-2"><span className="text-[10px] font-bold text-slate-600">TOTAL BASE IMPONIBLE:</span><strong className="text-base font-black">{formatearCentavos(purchaseSummary.base)}</strong></div>
                </section>
                <section className="flex flex-col justify-between rounded-xl border border-amber-200 bg-white p-3 shadow-sm md:col-span-3">
                  <div><h2 className="text-[11px] font-black uppercase tracking-wider text-amber-800">↗ Retenciones recibidas / aplicadas</h2><p className="mt-0.5 text-[9px] text-slate-500">Desglose por concepto</p></div>
                  <div className="mt-2 space-y-1.5 text-[10px]"><p className="flex items-center justify-between rounded border border-amber-200 bg-white px-2 py-1.5"><span className="font-semibold text-slate-600">Retención Renta:</span><strong className="text-xs text-amber-900">{formatearCentavos(purchaseSummary.retencionRenta)}</strong></p><p className="flex items-center justify-between rounded border border-amber-200 bg-white px-2 py-1.5"><span className="font-semibold text-slate-600">Retención IVA:</span><strong className="text-xs text-amber-900">{formatearCentavos(purchaseSummary.retencionIva)}</strong></p></div>
                </section>
                <section className="flex flex-col justify-between rounded-xl border border-purple-200 bg-white p-3 shadow-sm md:col-span-3">
                  <div><h2 className="text-[11px] font-black uppercase tracking-wider text-purple-900">▤ IVA total generado</h2><p className="mt-0.5 text-[9px] text-slate-500">Monto de IVA consolidado</p><p className="mt-1.5 text-2xl font-black text-purple-900">{formatearCentavos(purchaseSummary.iva)}</p></div>
                  <div className="mt-2 rounded-lg border border-purple-200 bg-purple-50 px-2 py-1.5 text-[9px] text-purple-900"><p className="font-bold uppercase">Crédito tributario / débito</p><p>Listo para Formulario SRI</p></div>
                </section>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm">
                <button onClick={() => setDocumentMode("purchases")} className={`rounded-lg px-3 py-1.5 text-[10px] font-bold transition ${documentMode === "purchases" ? "bg-blue-600 text-white shadow-sm" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>🛒 Módulo de Compras & Gastos</button>
                <button onClick={() => setDocumentMode("issued")} className={`rounded-lg px-3 py-1.5 text-[10px] font-bold transition ${documentMode === "issued" ? "bg-blue-600 text-white shadow-sm" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>▣ Módulo de Ventas Emitidas (Facturador)</button>
                <span className="ml-auto inline-flex items-center gap-1.5 px-2 text-[10px] text-slate-500"><span className="text-emerald-600">◈</span>Emisión / Recepción Facturación Electrónica SRI</span>
              </div>

              {documentMode === "purchases" && (
              <section className="flex min-h-[500px] flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 px-4 py-3 text-white">
                    <div><h2 className="text-xs font-bold uppercase tracking-wider">{viewingClient ? "Resúmenes de Compras por Mes" : "Comprobantes Cargados (Compras & Notas)"}</h2><p className="mt-1 text-[10px] text-slate-400">{dataRefreshError || (dataUpdatedAt ? `Actualizado ${dataUpdatedAt.toLocaleTimeString("es-EC")}` : "Usa Actualizar para consultar los datos más recientes.")}</p></div>
                    <div className="flex items-center gap-3">
                      {activeClient && selectedClientDraftCount > 0 && <button type="button" onClick={() => void guardarResumenSeleccionado()} disabled={savingPurchaseSummaries} className="rounded-lg bg-blue-600 px-3 py-1.5 text-[10px] font-bold text-white hover:bg-blue-700 disabled:opacity-50">{savingPurchaseSummaries ? "Guardando resumen…" : `Guardar resumen (${selectedClientDraftCount})`}</button>}
                      <span className="font-mono text-xs text-slate-400">{tableFacturas.length + tableBorradores.length + (viewingClient ? resumenesCompras.reduce((total, summary) => total + summary.comprobantes_count, 0) : 0)} documentos</span>
                      <button type="button" onClick={() => void refreshDashboardData()} disabled={refreshingData} className="rounded-lg border border-slate-700 px-3 py-1.5 text-[10px] font-bold text-white hover:bg-slate-800 disabled:opacity-50">{refreshingData ? "Actualizando…" : "Actualizar"}</button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-50 px-3 py-2">
                    <label className="flex min-w-56 flex-1 items-center gap-2 sm:max-w-xs">
                      <span className="sr-only">Buscar comprobante por número</span>
                      <input type="search" inputMode="numeric" value={invoiceSearch} onChange={(event) => setInvoiceSearch(event.target.value)} placeholder="Buscar comprobante por número" className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
                    </label>
                    <label className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-slate-700">
                      <input type="checkbox" checked={allSelectableSelected} onChange={(event) => setSelectedAccessKeys((current) => event.target.checked ? [...new Set([...current, ...selectableAccessKeys])] : current.filter((key) => !selectableAccessKeys.includes(key)))} />
                      Seleccionar todos
                    </label>
                  </div>
                  <div className="flex-1 overflow-auto">
                    {viewingClient && cargandoResumenesCompras && <p className="border-b border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-800">Cargando resúmenes guardados…</p>}
                    <table className="w-full min-w-[960px] table-fixed border-collapse text-left text-[11px]">
                      <thead className="sticky top-0 bg-slate-100 text-[10px] font-bold uppercase text-slate-600"><tr><th className="w-9 px-2 py-2 text-center">SEL</th><th className="w-24 px-2 py-2">FECHA</th><th className="w-32 px-2 py-2">NÚMERO</th><th className="w-24 px-2 py-2 text-center">TIPO</th><th className="px-2 py-2">EMISOR / PRODUCTOS Y TARIFAS</th><th className="w-20 px-2 py-2 text-right">TOTAL BASE</th><th className="w-16 px-2 py-2 text-right">IVA TOTAL</th><th className="w-20 px-2 py-2 text-right">RETENCIÓN</th><th className="w-20 px-2 py-2 text-right">TOTAL NETO</th></tr></thead>
                      <tbody className="divide-y divide-slate-200">
                        {invoiceMonthGroups.map(([month, group]) => <Fragment key={month}>
                          <tr className="border-y border-slate-300 bg-slate-100">
                            <td colSpan={9} className="px-3 py-1.5 text-[10px] font-black uppercase tracking-wide text-slate-600">{etiquetaMesComprobantes(month === "sin-fecha" ? null : `${month}-01`)}</td>
                          </tr>
                          {group.summaries.map((summary) => {
                            const taxesByRate = new Map<number, { base: number; iva: number }>();
                            for (const detail of summary.detalle_tarifas ?? []) {
                              const current = taxesByRate.get(Number(detail.tarifa)) ?? { base: 0, iva: 0 };
                              current.base += Number(detail.base);
                              current.iva += Number(detail.iva);
                              taxesByRate.set(Number(detail.tarifa), current);
                            }
                            return <tr key={`purchase-summary-${summary.id}`} className="bg-blue-50/60">
                              <td className="px-2 py-2 text-center text-slate-400">Σ</td>
                              <td className="whitespace-nowrap px-4 py-2 font-mono text-slate-600">{etiquetaMesComprobantes(summary.periodo_mes)}</td>
                              <td className="px-2 py-2 font-bold text-blue-800">{summary.comprobantes_count} resumidos</td>
                              <td className="px-4 py-2"><span className="rounded bg-blue-100 px-1.5 py-1 text-[9px] font-bold uppercase text-blue-800">Resumen mensual</span></td>
                              <td className="px-2 py-2">
                                <span className="block text-[10px] font-semibold text-slate-700">Bases e IVA por tarifa</span>
                                <div className="mt-1 flex flex-wrap gap-1">{[...taxesByRate.entries()].sort(([rateA], [rateB]) => rateA - rateB).map(([rate, values]) => <span key={`${summary.id}-rate-${rate}`} className="rounded bg-white px-1.5 py-0.5 text-[9px] font-semibold text-slate-600">{rate}% Base {formatearMonto(values.base)} · IVA {formatearMonto(values.iva)}</span>)}</div>
                                {(Number(summary.base_nota_credito) > 0 || Number(summary.iva_nota_credito) > 0 || Number(summary.base_nota_debito) > 0 || Number(summary.iva_nota_debito) > 0) && <span className="mt-1 block text-[9px] text-slate-600">Notas: crédito base {formatearMonto(summary.base_nota_credito)} · IVA {formatearMonto(summary.iva_nota_credito)}; débito base {formatearMonto(summary.base_nota_debito)} · IVA {formatearMonto(summary.iva_nota_debito)}</span>}
                              </td>
                              <td className="whitespace-nowrap px-2 py-2 text-right font-mono">{formatearMonto(summary.base_compras)}</td>
                              <td className="whitespace-nowrap px-2 py-2 text-right font-mono text-purple-700">{formatearMonto(summary.iva_compras)}</td>
                              <td className="whitespace-nowrap px-2 py-2 text-right font-mono text-amber-700"><span className="block">IVA {formatearMonto(summary.retencion_iva)}</span><span className="block text-[9px]">Renta {formatearMonto(summary.retencion_renta)}</span></td>
                              <td className="whitespace-nowrap px-2 py-2 text-right font-mono font-bold">{formatearMonto(summary.total_compras)}</td>
                            </tr>;
                          })}
                          {group.saved.map((factura) => {
                          const accessKey = factura.clave_acceso;
                          const preview = analizarXmlTemporal(factura.xml_original, accessKey);
                          const savedTaxes = factura.facturas_impuestos ?? [];
                          const taxes = preview?.impuestos.length
                            ? preview.impuestos.map((tax) => ({
                                codigo: tax.codigo,
                                tarifa: tax.tarifa,
                                base_imponible: tax.base,
                                valor: tax.valor,
                              }))
                            : savedTaxes.map((tax) => ({ ...tax, codigo: null }));
                          const totals = obtenerTotalesFactura(factura);
                          const base = preview?.base ?? taxes.reduce((sum, tax) => sum + Number(tax.base_imponible ?? 0), 0);
                          const iva = preview?.iva ?? taxes.reduce((sum, tax) => sum + Number(tax.valor ?? 0), 0);
                          const analyzedWithholding = totals
                            && (totals.retencion_renta !== null || totals.retencion_iva !== null)
                            ? Number(totals.retencion_renta ?? 0) + Number(totals.retencion_iva ?? 0)
                            : null;
                          const retencion = preview?.retencion
                            ? preview.retencion
                            : analyzedWithholding ?? preview?.retencion ?? null;
                          const totalNeto = preview?.totalNeto ?? totals?.importe_total ?? null;
                          const products = factura.facturas_detalle ?? [];
                          const dateTime = separarFechaHora(factura.fecha_emision ?? factura.guardado_en);
                          return <tr key={`saved-${factura.id}`} className="transition hover:bg-slate-50">
                            <td className="px-2 py-2 text-center"><input aria-label={`Seleccionar factura ${accessKey ?? factura.id}`} type="checkbox" disabled={!accessKey} checked={Boolean(accessKey && selectedAccessKeys.includes(accessKey))} onChange={(event) => accessKey && toggleInvoiceSelection(accessKey, event.target.checked)} /></td>
                            <td className="px-2 py-2 font-mono text-slate-600">
                              <span className="block whitespace-nowrap">{factura.fecha_emision ? formatearFecha(dateTime.fecha) : formatearFecha(dateTime.fecha)}</span>
                              {dateTime.hora && <span className="mt-0.5 block whitespace-nowrap text-[9px] text-slate-400">{dateTime.hora}</span>}
                            </td>
                            <td className="whitespace-nowrap px-2 py-2 font-mono text-slate-700">{accessKey?.slice(24, 39) ?? "—"}</td>
                            <td className="max-w-0 px-2 py-2 text-center"><span className={`inline-block max-w-full break-words rounded px-1 py-1 text-[8px] font-bold uppercase leading-tight ${claseTipoComprobante(preview?.tipoComprobante ?? factura.tipo_comprobante, accessKey)}`}>{etiquetaTipoComprobante(preview?.tipoComprobante ?? factura.tipo_comprobante, accessKey)}</span></td>
                            <td className="min-w-0 px-2 py-2">
                              <span className="block break-words font-bold text-slate-800 [overflow-wrap:anywhere]">{factura.razon_social ?? factura.nombre_guardado ?? "—"}</span>
                              <span className="block text-[10px] text-slate-500">{factura.ruc_emisor ?? factura.contribuyente_ruc ?? ""}</span>
                              {products.length > 0 && <ul className="mt-1 space-y-0.5 break-words text-[9px] italic text-slate-500 [overflow-wrap:anywhere]">{products.slice(0, 4).map((product, index) => <li key={`${factura.id}-summary-${index}`}>↳ {product.descripcion ?? "Concepto"} · {product.subtotal == null ? "" : formatearMonto(product.subtotal)}</li>)}</ul>}
                              {(preview?.productos.length ?? 0) > 0 && <ul className="mt-1 space-y-0.5 break-words text-[9px] italic text-slate-500 [overflow-wrap:anywhere]">{preview?.productos.slice(0, 4).map((product, index) => <li key={`${factura.id}-xml-product-${index}`}>↳ {product.descripcion}{product.tarifa === null ? "" : ` (${product.tarifa}%)`} · Base {product.base == null ? "—" : formatearMonto(product.base)} · IVA {product.iva == null ? "—" : formatearMonto(product.iva)}</li>)}</ul>}
                              {taxes.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{taxes.map((tax, index) => <span key={`${factura.id}-rate-${tax.tarifa}-${index}`} className="max-w-full break-words rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-600">{tax.codigo && tax.codigo !== "2" ? `Impuesto ${tax.codigo}` : "IVA"} {tax.tarifa}% · Base {formatearMonto(tax.base_imponible)} · Valor {formatearMonto(tax.valor)}</span>)}</div>}
                              {preview?.retenciones.map((tax, index) => <span key={`${factura.id}-retencion-${tax.codigoRetencion ?? "sin-codigo"}-${index}`} className="mr-1 mt-1 inline-block max-w-full break-words rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">Retención {tax.codigo === "1" ? "Renta" : tax.codigo === "2" ? "IVA" : tax.codigoRetencion ?? ""} · Base {tax.base == null ? "—" : formatearMonto(tax.base)} · {tax.porcentaje == null ? "" : `${tax.porcentaje}% · `}Valor {formatearMonto(tax.valor)}</span>)}
                              {factura.estado_analisis === "ANALIZADO" && <details className="mt-1">
                                <summary className="cursor-pointer text-[9px] font-bold text-blue-700">Ver análisis y comprobante completo</summary>
                                <div className="mt-2 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
                                  <p className="text-[10px] font-semibold text-slate-700">Bases e impuestos por tarifa</p>
                                  {taxes.length ? taxes.map((tax, index) => <p key={`${factura.id}-${tax.tarifa}-${index}`} className="flex justify-between gap-3 text-[10px] text-slate-700"><span>Base {tax.tarifa}%: {formatearMonto(tax.base_imponible)}</span><strong>Impuesto: {formatearMonto(tax.valor)}</strong></p>) : <p className="text-[10px] text-slate-500">El análisis no registró impuestos desglosados.</p>}
                                  {preview?.retenciones.map((tax, index) => <p key={`${factura.id}-withholding-${tax.codigoRetencion ?? "sin-codigo"}-${index}`} className="flex justify-between gap-3 text-[10px] text-amber-800"><span>Retención {tax.codigo === "1" ? "Renta" : tax.codigo === "2" ? "IVA" : tax.codigoRetencion ?? ""} · Base {tax.base == null ? "—" : formatearMonto(tax.base)} · {tax.porcentaje == null ? "" : `${tax.porcentaje}%`}</span><strong>{formatearMonto(tax.valor)}</strong></p>)}
                                  <p className="text-[10px] text-slate-700">Retención renta: {formatearMonto(totals?.retencion_renta ?? 0)} · IVA: {formatearMonto(totals?.retencion_iva ?? 0)} · Total: {formatearMonto(totals?.importe_total ?? 0)}</p>
                                  <p className="text-[10px] font-bold text-slate-700">Productos / conceptos</p>
                                  {products.length ? <ul className="space-y-1 text-[10px] text-slate-700">{products.map((item, index) => <li key={`${factura.id}-detail-${index}`} className="border-t border-slate-200 pt-1">{item.descripcion ?? "Sin descripción"} · Cant. {item.cantidad ?? "—"} · Unit. {item.precio_unitario == null ? "—" : formatearMonto(item.precio_unitario)} · Subtotal {item.subtotal == null ? "—" : formatearMonto(item.subtotal)}</li>)}</ul> : <p className="text-[10px] text-slate-500">El análisis no registró productos.</p>}
                                  {factura.xml_parseado && <details><summary className="cursor-pointer text-[10px] font-bold text-slate-600">Ver estructura XML parseada</summary><pre className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-900 p-2 text-[9px] text-slate-100">{JSON.stringify(factura.xml_parseado, null, 2)}</pre></details>}
                                </div>
                              </details>}
                            </td>
                            <td className="whitespace-nowrap px-2 py-2 text-right font-mono">{preview?.base != null || taxes.length ? formatearMonto(base) : "—"}</td>
                            <td className="whitespace-nowrap px-2 py-2 text-right font-mono text-purple-700">{preview?.iva != null || taxes.length ? formatearMonto(iva) : "—"}</td>
                            <td className="whitespace-nowrap px-2 py-2 text-right font-mono text-amber-700">{retencion == null ? "—" : formatearMonto(retencion)}</td>
                            <td className="whitespace-nowrap px-2 py-2 text-right font-mono font-bold">{totalNeto == null ? "—" : formatearMonto(totalNeto)}</td>
                          </tr>;
                        })}
                        {group.drafts.map((borrador) => {
                          const accessKey = borrador.claveAcceso;
                          const canAnalyze = Boolean(accessKey && borrador.xmlRecibido && !borrador.motivoFallo);
                          const preview = analizarXmlTemporal(borrador.xmlString, accessKey);
                          const dateTime = separarFechaHora(borrador.fecha);
                          return <tr key={`temporary-${borrador.id}`} className="transition hover:bg-slate-50">
                            <td className="px-2 py-2 text-center">
                              {canAnalyze ? (
                                <input aria-label={`Seleccionar documento ${accessKey ?? borrador.id}`} type="checkbox" disabled={!canAnalyze} checked={Boolean(accessKey && selectedAccessKeys.includes(accessKey))} onChange={(event) => accessKey && toggleInvoiceSelection(accessKey, event.target.checked)} />
                              ) : (
                                <span className="rounded bg-slate-200 px-2 py-1 text-[9px] font-bold text-slate-600">—</span>
                              )}
                            </td>
                            <td className="px-2 py-2 font-mono text-slate-600">
                              <span className="block whitespace-nowrap">{dateTime.fecha}</span>
                              {dateTime.hora && <span className="mt-0.5 block whitespace-nowrap text-[9px] text-slate-400">{dateTime.hora}</span>}
                            </td>
                            <td className="whitespace-nowrap px-2 py-2 font-mono text-slate-700">{accessKey?.slice(24, 39) ?? "—"}</td>
                            <td className="max-w-0 px-2 py-2 text-center"><span className={`inline-block max-w-full break-words rounded px-1 py-1 text-[8px] font-bold uppercase leading-tight ${claseTipoComprobante(preview?.tipoComprobante ?? null, accessKey)}`}>{etiquetaTipoComprobante(preview?.tipoComprobante ?? null, accessKey)}</span></td>
                            <td className="min-w-0 px-2 py-2"><span className="block break-words font-bold text-slate-800 [overflow-wrap:anywhere]">{borrador.razonSocial ?? "Emisor no identificado"}</span><span className="block text-[10px] text-slate-500">{borrador.ruc ?? "RUC no disponible"}</span>
                              {preview?.productos.length ? <ul className="mt-1 space-y-0.5 break-words text-[9px] italic text-slate-500 [overflow-wrap:anywhere]">{preview.productos.slice(0, 4).map((product, index) => <li key={`${borrador.id}-product-${index}`}>↳ {product.descripcion}{product.tarifa === null ? "" : ` (IVA ${product.tarifa}%)`} · Base {product.base == null ? "—" : formatearMonto(product.base)} · IVA {product.iva == null ? "—" : formatearMonto(product.iva)}</li>)}</ul> : <span className="mt-1 block break-words text-[9px] text-slate-500 [overflow-wrap:anywhere]">{borrador.motivoFallo ?? (preview ? "Sin detalle de productos" : canAnalyze ? "No se pudo precargar el XML; el análisis validará su contenido" : "XML no disponible")}</span>}
                              {preview?.impuestos.map((tax, index) => <span key={`${borrador.id}-tax-${tax.codigo ?? "?"}-${tax.tarifa}-${index}`} className="mr-1 mt-1 inline-block max-w-full break-words rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-600">{tax.codigo && tax.codigo !== "2" ? `Impuesto ${tax.codigo}` : "IVA"} {tax.tarifa}% · Base {formatearMonto(tax.base)} · Valor {formatearMonto(tax.valor)}</span>)}
                              {preview?.retenciones.map((tax, index) => <span key={`${borrador.id}-retencion-${tax.codigoRetencion ?? "sin-codigo"}-${index}`} className="mr-1 mt-1 inline-block max-w-full break-words rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">Retención {tax.codigo === "1" ? "Renta" : tax.codigo === "2" ? "IVA" : tax.codigoRetencion ?? ""} · Base {tax.base == null ? "—" : formatearMonto(tax.base)} · {tax.porcentaje == null ? "" : `${tax.porcentaje}% · `}Valor {formatearMonto(tax.valor)}</span>)}
                            </td>
                            <td className="whitespace-nowrap px-2 py-2 text-right font-mono">{preview?.base == null ? "—" : formatearMonto(preview.base)}</td>
                            <td className="whitespace-nowrap px-2 py-2 text-right font-mono text-purple-700">{preview?.iva == null ? "—" : formatearMonto(preview.iva)}</td>
                            <td className="whitespace-nowrap px-2 py-2 text-right font-mono text-amber-700">{preview?.retencion == null ? "—" : formatearMonto(preview.retencion)}</td>
                            <td className="whitespace-nowrap px-2 py-2 text-right font-mono font-bold">{preview?.totalNeto == null ? "—" : formatearMonto(preview.totalNeto)}</td>
                          </tr>;
                        })}
                        </Fragment>)}
                      </tbody>
                    </table>
                    {!cargandoResumenesCompras && invoiceMonthGroups.length === 0 && <p className="p-8 text-center text-xs text-slate-500">{normalizedInvoiceSearch ? "No se encontraron comprobantes con ese número." : viewingClient ? "Todavía no hay resúmenes de compras guardados para este cliente." : "Todavía no hay documentos extraídos. Descarga comprobantes desde la extensión para revisarlos aquí."}</p>}
                  </div>
              </section>
              )}

              {documentMode === "issued" && (
                <section className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  {!sriResult ? (
                    <div className="flex min-h-[360px] flex-1 items-center justify-center rounded-xl border border-slate-200 bg-white p-5">
                    <div className="w-full max-w-[460px] rounded-2xl border border-slate-800 bg-slate-900 p-6 text-white shadow-xl">
                      <div className="mb-5 text-center">
                        <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-xl bg-blue-600">
                          <svg className="size-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
                          </svg>
                        </div>
                        <h2 className="text-base font-black">Inicio de Sesión — Facturador SRI</h2>
                        <p className="mt-1 text-[10px] text-slate-400">
                          Ingresa tus credenciales para adquirir automáticamente el total de ventas del sistema de Administración SRI
                        </p>
                      </div>

                      <form onSubmit={handleLoginAndLoad} className="space-y-3">
                        <div>
                          <label className="mb-1.5 block text-xs font-bold uppercase text-slate-400">
                            RUC FACTURADOR
                          </label>
                          <input
                            required
                            autoComplete="off"
                            value={activeContributorRuc ?? ""}
                            readOnly
                            className="w-full cursor-not-allowed rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-slate-300 outline-none"
                            placeholder="Selecciona un contribuyente"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-bold uppercase text-slate-400">
                            CLAVE DE ACCESO / FIRMA DIGITAL
                          </label>
                          <input
                            required
                            type="password"
                            autoComplete="new-password"
                            value={sriPassword}
                            onChange={(e) => setSriPassword(e.target.value)}
                            className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                            placeholder="••••••••••"
                          />
                        </div>

                        {sriError && (
                          <div className="rounded-lg border border-rose-500/30 bg-rose-950/50 p-3 text-sm text-rose-300">
                            {sriError}
                          </div>
                        )}

                        <button
                          type="submit"
                          className="w-full rounded-lg bg-blue-600 py-2.5 text-xs font-bold text-white shadow-lg shadow-blue-600/30 transition hover:bg-blue-700"
                        >
                          {sriLoading ? "Cargando..." : "Acceder al Facturador y Cargar Ventas"}
                        </button>
                        {!activeContributorRuc && (
                          <p className="text-center text-xs text-slate-400">
                            Selecciona un contribuyente para completar automáticamente su RUC.
                          </p>
                        )}
                      </form>
                    </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                        <div className="flex items-center gap-3">
                          <span className="size-3 rounded-full bg-emerald-500 animate-pulse"></span>
                          <div>
                            <p className="text-sm font-bold text-emerald-900">Sesión Activa: Facturador Electrónico SRI</p>
                            <p className="text-xs text-emerald-700">RUC: {sriUsername} | Conexión Directa SRI - Valores de Ventas Importados</p>
                          </div>
                        </div>
                        <button
                          onClick={logoutFacturador}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
                        >
                           Cerrar Sesión
                        </button>
                      </div>
                      {sriResult.persistence_error && (
                        <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                          {sriResult.persistence_error}
                        </p>
                      )}

                      <div className="rounded-xl border border-slate-200 bg-white p-4">
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                          <div>
                            <h2 className="text-sm font-black uppercase text-slate-800">CONSOLIDADO DE VENTAS EMITIDAS</h2>
                            <p className="text-xs text-slate-500">Selecciona el periodo para realizar la suma automática de ventas</p>
                          </div>

                          <div className="flex gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
                            <button
                              onClick={() => setViewMode("month")}
                              className={`flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-bold transition ${
                                viewMode === "month"
                                  ? "bg-blue-600 text-white shadow-sm"
                                  : "text-slate-600 hover:bg-white"
                              }`}
                            >
                              📅 Mensual
                            </button>
                            <button
                              onClick={() => setViewMode("semester")}
                              className={`flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-bold transition ${
                                viewMode === "semester"
                                  ? "bg-blue-600 text-white shadow-sm"
                                  : "text-slate-600 hover:bg-white"
                              }`}
                            >
                               Semestral
                            </button>
                            <button
                              onClick={() => setViewMode("year")}
                              className={`flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-bold transition ${
                                viewMode === "year"
                                  ? "bg-blue-600 text-white shadow-sm"
                                  : "text-slate-600 hover:bg-white"
                              }`}
                            >
                              📁 Anual
                            </button>
                          </div>
                        </div>

                        <div className="mb-4 flex items-center justify-between rounded-lg border-2 border-blue-500 bg-blue-50 p-4">
                          <div>
                            <p className="text-xs font-bold uppercase text-blue-900">
                              {viewMode === "month" && "Total Ventas del Año"}
                              {viewMode === "semester" && `Total Ventas ${fechaEcuador().year}`}
                              {viewMode === "year" && `Total Ventas ${fechaEcuador().year}`}
                            </p>
                          </div>
                          <p className="text-2xl font-black text-blue-900">
                            {new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" }).format(filteredData.total)}
                          </p>
                        </div>

                        <div className="space-y-3">
                          {viewMode === "month" && (
                            <>
                              <div className="flex items-center gap-2 px-2">
                                <input
                                  type="checkbox"
                                  checked={analysisMonthKeys.length > 0 && analysisMonthKeys.every((month) => selectedMonths.includes(month))}
                                  onChange={toggleAllMonths}
                                  className="size-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                />
                                <span className="text-xs font-bold text-slate-600">Seleccionar todos</span>
                              </div>
                              {filteredData.displayData.map((item) => (
                                <div key={item.key} className={`flex items-center justify-between rounded-xl border-2 p-4 transition ${
                                  selectedMonths.includes(item.key)
                                    ? "border-blue-300 bg-blue-50/50"
                                    : "border-slate-200 bg-white hover:border-slate-300"
                                }`}>
                                  <div className="flex items-center gap-3">
                                    <input
                                      type="checkbox"
                                      checked={selectedMonths.includes(item.key)}
                                      onChange={() => toggleMonthSelection(item.key)}
                                      className="size-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                    />
                                    <div>
                                      <p className="text-sm font-bold text-slate-800">{item.label}</p>
                                      <p className="text-xs text-slate-500">{item.sublabel}</p>
                                    </div>
                                  </div>
                                  <div className="text-right">
                                    <p className="text-sm font-black text-slate-900">
                                      {new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" }).format(item.amount)}
                                    </p>
                                    <p className="text-xs font-semibold text-blue-600">Total Ventas</p>
                                  </div>
                                </div>
                              ))}
                            </>
                          )}

                          {viewMode === "semester" && filteredData.displayData.map((item) => (
                            <div key={item.key} className={`flex items-center justify-between rounded-xl border-2 p-4 transition ${
                              selectedSemesters.includes(item.key)
                                ? "border-blue-300 bg-blue-50/50"
                                : "border-slate-200 bg-white hover:border-slate-300"
                            }`}>
                              <div className="flex items-center gap-3">
                                <input
                                  type="checkbox"
                                  checked={selectedSemesters.includes(item.key)}
                                  onChange={() => toggleSemesterSelection(item.key)}
                                  className="size-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                />
                                <div>
                                  <p className="text-sm font-bold text-slate-800">{item.label}</p>
                                  <p className="text-xs text-slate-500">{item.sublabel}</p>
                                </div>
                              </div>
                              <div className="text-right">
                                <p className="text-sm font-black text-slate-900">
                                  {new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" }).format(item.amount)}
                                </p>
                                <p className="text-xs font-semibold text-blue-600">Total Ventas</p>
                              </div>
                            </div>
                          ))}

                          {viewMode === "year" && filteredData.displayData.map((item) => (
                            <div key={item.key} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                              <div className="flex items-center gap-3">
                                <input type="checkbox" checked readOnly className="size-4 rounded border-slate-300 text-blue-600" />
                                <div>
                                  <p className="text-sm font-bold text-slate-800">{item.label}</p>
                                  <p className="text-xs text-slate-500">{item.sublabel}</p>
                                </div>
                              </div>
                              <div className="text-right">
                                <p className="text-sm font-black text-slate-900">
                                  {new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" }).format(item.amount)}
                                </p>
                                <p className="text-xs font-semibold text-blue-600">Total Ventas</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              )}
            </div>

            <aside className="hidden w-[300px] shrink-0 flex-col gap-3 overflow-y-auto border-l border-slate-200 bg-white p-3 xl:flex">
              <section className="rounded-xl bg-slate-900 p-4 text-white shadow-lg">
                <h2 className="border-b border-slate-700 pb-2 text-xs font-black uppercase tracking-wider">Resumen de Auditoría</h2>
                <div className="mt-3 rounded-xl border border-blue-500/30 bg-blue-950/60 p-3">
                  <p className="text-xs font-bold uppercase text-blue-300">Total Ventas Seleccionadas</p>
                  <p className="text-xs text-blue-200">{viewMode === "month" ? "Mensual" : viewMode === "semester" ? "Semestral" : "Anual"}</p>
                  <p className="mt-3 flex items-end justify-between text-xs font-bold">TOTAL VENTAS:<strong className="font-mono text-xl text-emerald-400">{formatearMonto(filteredData.total)}</strong></p>
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                <h3 className="border-b border-slate-100 pb-2 text-xs font-bold uppercase text-slate-400">Comparativo del Periodo</h3>
                <dl className="mt-2 space-y-2 text-xs">
                  {comparativo.filas.map((fila) => (
                    <div key={fila.etiqueta} className="flex justify-between gap-3">
                      <dt className="text-slate-600">{fila.etiqueta}:</dt>
                      <dd className={`text-right font-bold ${comparativoToneClass[fila.tono]}`}>
                        {fila.monto === null ? "No disponible" : formatearMonto(fila.monto)}
                      </dd>
                    </div>
                  ))}
                </dl>
                {comparativo.nota && <p className="mt-3 rounded-lg bg-blue-50 p-2 text-[10px] leading-relaxed text-blue-800">{comparativo.nota}</p>}
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                <h3 className="border-b border-slate-100 pb-2 text-xs font-bold uppercase text-slate-400">Detalle Consolidado Seleccionado</h3>
                <dl className="mt-2 space-y-1.5 text-xs">
                  {purchaseRates.map((rate) => <Fragment key={rate}>
                    <div className="flex justify-between"><dt className="text-slate-600">Subtotal {rate}%:</dt><dd className="font-bold">{formatearCentavos(purchaseSummary.baseAtRate.get(rate) ?? 0)}</dd></div>
                    {purchaseSummary.ivaAtRate.has(rate) && (
                      <div className="flex justify-between"><dt className="text-slate-600">IVA {rate}%:</dt><dd className="font-bold text-purple-700">{formatearCentavos(purchaseSummary.ivaAtRate.get(rate) ?? 0)}</dd></div>
                    )}
                  </Fragment>)}
                </dl>
                <div className="mt-3 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-100 p-3 text-sm font-black">
                  <span>TOTAL:</span>
                  <span className="text-blue-600">{formatearCentavos(purchaseSummary.total)}</span>
                </div>
              </section>
            </aside>
          </div>
        )}

        {activeView === "clientes" && <section className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-black text-slate-800">Gestión de Clientes & Contabilidad</h1><p className="mt-1 text-xs text-slate-500">Vencimientos según el noveno dígito del RUC/cédula y el tipo de declaración. Verifica excepciones y feriados con el SRI.</p></div><button onClick={() => { setSelectedContributorId(""); setClientRuc(""); setClientName(""); setClientEmail(""); setClientPhone("+593 "); setDeclarationType("mensual"); setClientNotes(""); setClientError(""); setClientStatusError(""); setShowClientForm(true); }} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700">＋ Agregar cliente</button></div>
          {clientStatusError && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">{clientStatusError}</p>}
          {clientActionError && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">{clientActionError}</p>}
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full min-w-[900px] text-left text-xs">
              <thead className="bg-slate-900 text-xs uppercase tracking-wider text-white"><tr><th className="p-3">Cliente / Razón Social</th><th className="p-3">RUC</th><th className="p-3">Contacto</th><th className="p-3 text-center">Tipo declaración</th><th className="p-3">Alerta vencimiento</th><th className="p-3 text-center">Estado declaración</th><th className="p-3 text-center">Acciones</th></tr></thead>
              <tbody className="divide-y divide-slate-200">{clientes.map((cliente) => {
                const contributor = contribuyentes.find((item) => item.id === cliente.contribuyente_id)
                  ?? contribuyentes.find((item) => item.ruc === cliente.ruc);
                const activities = actividadesEconomicas(contributor);
                const due = fechaMaximaDeclaracion(cliente.tipo_declaracion, cliente.ruc);
                const registration = due && seguimientos.find((item) => (
                  item.cliente_id === cliente.id
                  && item.tipo_declaracion === cliente.tipo_declaracion
                  && item.periodo_inicio === due.periodoInicio
                  && item.periodo_fin === due.periodoFin
                ));
                const declared = registration?.estado === "declarado";
                const daysRemaining = due ? diasHastaFecha(due.fecha) : null;
                const stateLabel = declared
                  ? "Declarado"
                  : daysRemaining !== null && daysRemaining <= 4
                    ? daysRemaining < 0 ? "Vencido" : "Urgente"
                    : "Pendiente";
                const stateTone = declared
                  ? "bg-emerald-100 text-emerald-800"
                  : daysRemaining !== null && daysRemaining <= 4
                    ? "bg-rose-100 text-rose-800"
                    : daysRemaining !== null && daysRemaining <= 7
                      ? "bg-amber-100 text-amber-800"
                      : "bg-slate-100 text-slate-700";
                return <tr key={cliente.id} className="hover:bg-slate-50">
                  <td className="p-3">
                    <p className="font-bold text-slate-800">{cliente.razon_social}</p>
                    <p className="mt-1 text-xs text-slate-500">{cliente.notas ?? "—"}</p>
                    {activities.length > 0 && <details className="mt-1 text-[10px] text-slate-500">
                      <summary className="cursor-pointer">Actividades económicas ({activities.length})</summary>
                      <ul className="mt-1 list-inside list-disc">{activities.map((activity) => <li key={activity}>{activity}</li>)}</ul>
                    </details>}
                  </td>
                  <td className="p-3 font-mono">{cliente.ruc ?? "—"}</td>
                  <td className="p-3"><p>{cliente.correo ?? "Sin correo"}</p><p className="mt-1 text-slate-500">{cliente.telefono ?? "Sin teléfono"}</p></td>
                  <td className="p-3 text-center capitalize">{cliente.tipo_declaracion}</td>
                  <td className="p-3">
                    {due
                      ? <><p className="font-semibold">{formatearFecha(due.fecha)}</p><p className="mt-1 text-[10px] text-slate-500">{daysRemaining !== null && daysRemaining < 0 ? `Vencida hace ${Math.abs(daysRemaining)} días` : daysRemaining === 0 ? "Vence hoy" : `Faltan ${daysRemaining} días`}</p></>
                      : <span className="text-rose-700">RUC/cédula inválido</span>}
                  </td>
                  <td className="p-3 text-center">
                    <button
                      type="button"
                      onClick={() => solicitarCambioEstadoDeclaracion(cliente, declared ? "declarado" : "pendiente")}
                      disabled={!due || savingDeclarationClientId === cliente.id}
                      title={declared ? "Cambiar la declaración a pendiente" : "Cambiar la declaración a declarada"}
                      className={`rounded px-2 py-1 text-xs font-bold disabled:cursor-default ${stateTone} disabled:opacity-100`}
                    >
                      {savingDeclarationClientId === cliente.id ? "Guardando…" : stateLabel}
                    </button>
                  </td>
                  <td className="p-3"><div className="flex justify-center gap-2">
                    <button type="button" onClick={() => verClienteEnDashboard(cliente)} className="rounded bg-indigo-50 px-2 py-1 font-bold text-indigo-700 hover:bg-indigo-100">Ver en dashboard</button>
                    <button type="button" onClick={() => editarCliente(cliente)} className="rounded bg-blue-50 px-2 py-1 font-bold text-blue-700 hover:bg-blue-100">Editar</button>
                    <button type="button" onClick={() => notificarCliente(cliente, "email")} disabled={!cliente.correo} title={cliente.correo ? "Preparar correo en Gmail" : "Registra un correo para habilitar esta acción"} className="rounded bg-slate-100 px-2 py-1 font-bold text-slate-600 hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-40">Email</button>
                    <button type="button" onClick={() => notificarCliente(cliente, "whatsapp")} disabled={!cliente.telefono} title={cliente.telefono ? "Abrir WhatsApp con recordatorio" : "Registra un teléfono para habilitar esta acción"} className="rounded bg-emerald-50 px-2 py-1 font-bold text-emerald-700 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-40">WhatsApp</button>
                    <button type="button" onClick={() => { setClientActionError(""); setClienteParaArchivar(cliente); }} title="Archiva al cliente y conserva su historial contable" className="rounded bg-rose-50 px-2 py-1 font-bold text-rose-700 hover:bg-rose-100">Eliminar</button>
                  </div></td>
                </tr>;
              })}</tbody>
            </table>
            {clientes.length === 0 && <p className="p-8 text-center text-xs text-slate-500">No hay clientes guardados. Puedes agregar uno manualmente o vincular un contribuyente oficial.</p>}
          </div>
        </section>}

        {activeView === "plantillas" && <section className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <h1 className="text-xl font-black text-slate-800">Plantilla de Notificación WhatsApp</h1>
          <div className="mt-5 max-w-2xl space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <textarea aria-label="Plantilla de notificación" value={messageTemplate} onChange={(event) => setMessageTemplate(event.target.value)} maxLength={1000} rows={5} className="w-full rounded-lg border border-slate-300 p-3 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500" />
            <p className="text-xs text-slate-500">Campos disponibles: {"{nombre}"}, {"{ruc}"}, {"{dia_limite}"} (fecha máxima estimada según tipo de declaración y noveno dígito).</p>
            <label className="block text-xs font-semibold">Cliente
              <select value={sriClientId} onChange={(event) => setSriClientId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"><option value="">Selecciona cliente</option>{clientes.map((cliente) => <option key={cliente.id} value={cliente.id}>{cliente.razon_social}</option>)}</select>
            </label>
            {clientes.find((cliente) => cliente.id === sriClientId) && <div className="flex flex-wrap gap-2"><button type="button" disabled={!clientes.find((cliente) => cliente.id === sriClientId)?.telefono} onClick={() => { const recipient = clientes.find((cliente) => cliente.id === sriClientId); if (recipient) notificarCliente(recipient, "whatsapp"); }} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-40">Abrir WhatsApp</button><button type="button" disabled={!clientes.find((cliente) => cliente.id === sriClientId)?.correo} onClick={() => { const recipient = clientes.find((cliente) => cliente.id === sriClientId); if (recipient) notificarCliente(recipient, "email"); }} className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-40">Preparar correo</button></div>}
            <button className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700">Guardar Cambios</button>
          </div>
        </section>}

        {activeView === "soporte" && <section className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <h1 className="text-xl font-black text-slate-800">Soporte Técnico Sysconsa</h1>
          <p className="mt-2 text-sm text-slate-600">¿Tienes preguntas sobre el facturador o la integración de comprobantes?</p>
          <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4 text-sm">
            <p><strong>Correo:</strong> soporte@sysconsa.com</p>
            <p><strong>WhatsApp Soporte:</strong> +593 99 999 9999</p>
          </div>
        </section>}

        {activeView === "admin" && esSuperadmin && (
          <section className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-xl font-black text-slate-800">Panel de Administración · Licencias y Pagos</h1>
                <p className="mt-1 text-xs text-slate-500">
                  Crea nuevos usuarios, define tiempo de vigencia por paga y administra el estado de suscripciones activas.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void refrescarUsuariosAdmin()}
                disabled={cargandoUsuariosAdmin}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50"
              >
                {cargandoUsuariosAdmin ? "Actualizando..." : "↻ Recargar lista"}
              </button>
            </div>

            {adminSuccessMsg && (
              <div role="status" className="mb-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-medium text-emerald-900">
                <span>✓ {adminSuccessMsg}</span>
                <button type="button" onClick={() => setAdminSuccessMsg("")} className="font-bold text-emerald-700 hover:text-emerald-900">×</button>
              </div>
            )}

            {adminErrorMsg && (
              <div role="alert" className="mb-4 flex items-center justify-between rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-medium text-red-900">
                <span>⚠ {adminErrorMsg}</span>
                <button type="button" onClick={() => setAdminErrorMsg("")} className="font-bold text-red-700 hover:text-red-900">×</button>
              </div>
            )}

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              <div className="xl:col-span-5">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h2 className="text-sm font-bold text-slate-900">Crear Usuario con Vigencia por Paga</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Registra la cuenta con confirmación de correo automática y tiempo de acceso establecido.
                  </p>

                  <form onSubmit={handleCrearUsuarioAdmin} className="mt-4 space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Nombre Completo</label>
                      <input
                        type="text"
                        value={nuevoUserNombre}
                        onChange={(e) => setNuevoUserNombre(e.target.value)}
                        placeholder="Ej. Ing. Carlos Mendoza"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Correo Electrónico *</label>
                      <input
                        type="email"
                        required
                        value={nuevoUserEmail}
                        onChange={(e) => setNuevoUserEmail(e.target.value)}
                        placeholder="cliente@empresa.com"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Contraseña Temporal *</label>
                      <input
                        type="text"
                        required
                        minLength={6}
                        value={nuevoUserPassword}
                        onChange={(e) => setNuevoUserPassword(e.target.value)}
                        placeholder="Mínimo 6 caracteres"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">Plan / Duración</label>
                        <select
                          value={nuevoUserPlan}
                          onChange={(e) => {
                            const val = e.target.value;
                            setNuevoUserPlan(val);
                            if (val === "prueba") setNuevoUserDias(7);
                            else if (val === "mensual") setNuevoUserDias(30);
                            else if (val === "trimestral") setNuevoUserDias(90);
                            else if (val === "semestral") setNuevoUserDias(180);
                            else if (val === "anual") setNuevoUserDias(365);
                          }}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                        >
                          <option value="mensual">1 Mes (30 días)</option>
                          <option value="trimestral">3 Meses (90 días)</option>
                          <option value="semestral">6 Meses (180 días)</option>
                          <option value="anual">1 Año (365 días)</option>
                          <option value="prueba">Prueba (7 días)</option>
                          <option value="personalizado">Personalizado</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700">Días de Vigencia *</label>
                        <input
                          type="number"
                          required
                          min={1}
                          max={3650}
                          value={nuevoUserDias}
                          onChange={(e) => setNuevoUserDias(Math.max(1, parseInt(e.target.value) || 1))}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Monto / Referencia de Pago (Opcional)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={nuevoUserMonto}
                        onChange={(e) => setNuevoUserMonto(e.target.value)}
                        placeholder="Ej. 25.00"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={creandoUsuario}
                      className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
                    >
                      {creandoUsuario ? "Creando usuario..." : "＋ Crear Usuario y Habilitar Acceso"}
                    </button>
                  </form>
                </div>
              </div>

              <div className="xl:col-span-7">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">Usuarios Registrados y Suscripciones</h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Total de usuarios: {usuariosAdmin.length}
                      </p>
                    </div>
                  </div>

                  {errorUsuariosAdmin && (
                    <div className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">
                      {errorUsuariosAdmin}
                    </div>
                  )}

                  {cargandoUsuariosAdmin && usuariosAdmin.length === 0 ? (
                    <div className="py-12 text-center text-xs text-slate-500">
                      Cargando usuarios...
                    </div>
                  ) : usuariosAdmin.length === 0 ? (
                    <div className="py-12 text-center text-xs text-slate-500">
                      No hay usuarios registrados aún.
                    </div>
                  ) : (
                    <div className="mt-3 divide-y divide-slate-100 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-100 text-[11px] font-bold text-slate-400">
                            <th className="pb-2">Usuario</th>
                            <th className="pb-2">Plan</th>
                            <th className="pb-2">Vigencia</th>
                            <th className="pb-2 text-right">Extender</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {usuariosAdmin.map((u) => {
                            const subs = u.suscripcion;
                            const isExpired = subs ? subs.expirada || (subs.dias_restantes !== null && subs.dias_restantes <= 0) : true;
                            const dias = subs?.dias_restantes ?? 0;

                            return (
                              <tr key={u.id} className="hover:bg-slate-50/60">
                                <td className="py-3 pr-2">
                                  <div className="font-semibold text-slate-900">
                                    {u.nombre_completo || "Sin nombre registrado"}
                                  </div>
                                  <div className="text-[11px] text-slate-500">{u.email}</div>
                                  {u.es_superadmin && (
                                    <span className="mt-0.5 inline-block rounded bg-purple-100 px-1.5 py-0.5 text-[9px] font-bold text-purple-700">
                                      SUPERADMIN
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 pr-2">
                                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 capitalize">
                                    {subs?.plan ?? "Sin plan"}
                                  </span>
                                  <div className="mt-1">
                                    {subs?.estado === "activa" && !isExpired ? (
                                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600">
                                        ● Activa
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600">
                                        ● Vencida
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-3 pr-2">
                                  {subs?.fecha_fin ? (
                                    <>
                                      <div className={`font-bold ${isExpired ? "text-rose-600" : dias <= 5 ? "text-amber-600" : "text-emerald-700"}`}>
                                        {isExpired ? "Vencida" : `${dias} día(s) restante(s)`}
                                      </div>
                                      <div className="text-[10px] text-slate-400">
                                        Hasta {new Date(subs.fecha_fin).toLocaleDateString()}
                                      </div>
                                    </>
                                  ) : (
                                    <span className="text-slate-400 italic">Sin fecha</span>
                                  )}
                                </td>
                                <td className="py-3 text-right">
                                  <div className="flex items-center justify-end gap-1">
                                    <button
                                      type="button"
                                      disabled={extendiendoUsuarioId === u.id}
                                      onClick={() => void handleExtenderVigenciaAdmin(u, 30)}
                                      title="Extender 30 días adicionales"
                                      className="rounded bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-40"
                                    >
                                      +30d
                                    </button>
                                    <button
                                      type="button"
                                      disabled={extendiendoUsuarioId === u.id}
                                      onClick={() => void handleExtenderVigenciaAdmin(u, 90)}
                                      title="Extender 90 días adicionales"
                                      className="rounded bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-40"
                                    >
                                      +90d
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {avisoComprobantesNuevos && <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !reiniciandoContabilidad) {
              setAvisoComprobantesNuevos(null);
              setErrorReinicioContabilidad("");
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="nuevos-comprobantes-titulo"
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"
          >
            <h2 id="nuevos-comprobantes-titulo" className="text-lg font-black text-slate-900">
              Nuevos comprobantes detectados
            </h2>
            <p className="mt-3 text-sm text-slate-600">
              Se recibieron {avisoComprobantesNuevos.clavesAcceso.length} comprobantes de{" "}
              <strong>{avisoComprobantesNuevos.contribuyenteNombre ?? "contribuyente sin nombre disponible"}</strong>
              {avisoComprobantesNuevos.contribuyenteRuc && <> · RUC <span className="font-mono">{avisoComprobantesNuevos.contribuyenteRuc}</span></>}.
              {avisoComprobantesNuevos.cliente && <> Ficha vinculada: <strong>{avisoComprobantesNuevos.cliente.razon_social}</strong>.</>}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              No se agregarán al historial hasta que los revises y confirmes. Puedes seleccionarlos para resumirlos, ignorarlos o iniciar una contabilidad nueva para la ficha vinculada.
            </p>
            {!avisoComprobantesNuevos.cliente && avisoComprobantesNuevos.contribuyenteRuc && <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">Este RUC aún no tiene una ficha guardada. Puedes crearla para conservar sus resúmenes mensuales.</p>}
            {errorReinicioContabilidad && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">{errorReinicioContabilidad}</p>}
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={reiniciandoContabilidad}
                onClick={() => {
                  setAvisoComprobantesNuevos(null);
                  setErrorReinicioContabilidad("");
                }}
                className="rounded-lg bg-slate-100 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-200 disabled:opacity-50"
              >
                Ignorar por ahora
              </button>
              <button
                type="button"
                disabled={reiniciandoContabilidad}
                onClick={analizarNuevosComprobantes}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                Revisar comprobantes
              </button>
              {!avisoComprobantesNuevos.cliente && avisoComprobantesNuevos.contribuyenteRuc && <button
                type="button"
                disabled={reiniciandoContabilidad}
                onClick={crearFichaDesdeAviso}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Crear ficha de este RUC
              </button>}
              {avisoComprobantesNuevos.cliente && <button
                type="button"
                disabled={reiniciandoContabilidad}
                onClick={() => void iniciarNuevaContabilidad()}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {reiniciandoContabilidad ? "Iniciando…" : "Iniciar nueva contabilidad"}
              </button>}
            </div>
          </section>
        </div>}

        {cambioEstadoDeclaracion && <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !savingDeclarationClientId) {
              setCambioEstadoDeclaracion(null);
              setClientStatusError("");
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirmar-estado-declaracion"
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"
          >
            <h2 id="confirmar-estado-declaracion" className="text-lg font-black text-slate-900">
              Confirmar cambio de estado
            </h2>
            <p className="mt-3 text-sm text-slate-600">
              ¿Confirmas cambiar la declaración de <strong>{cambioEstadoDeclaracion.cliente.razon_social}</strong> de{" "}
              <strong>{cambioEstadoDeclaracion.estadoActual === "declarado" ? "declarado" : "pendiente"}</strong> a{" "}
              <strong>{cambioEstadoDeclaracion.estadoActual === "declarado" ? "pendiente" : "declarado"}</strong>?
            </p>
            {clientStatusError && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-xs text-red-700">{clientStatusError}</p>}
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(savingDeclarationClientId)}
                onClick={() => {
                  setCambioEstadoDeclaracion(null);
                  setClientStatusError("");
                }}
                className="rounded-lg bg-slate-100 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-200 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={Boolean(savingDeclarationClientId)}
                onClick={() => void confirmarCambioEstadoDeclaracion()}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {savingDeclarationClientId ? "Guardando…" : "Sí, cambiar estado"}
              </button>
            </div>
          </section>
        </div>}

        {clienteParaArchivar && <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !archivandoClienteId) {
              setClienteParaArchivar(null);
              setClientActionError("");
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirmar-archivado-cliente"
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"
          >
            <h2 id="confirmar-archivado-cliente" className="text-lg font-black text-slate-900">
              Eliminar cliente
            </h2>
            <p className="mt-3 text-sm text-slate-600">
              ¿Deseas quitar a <strong>{clienteParaArchivar.razon_social}</strong> de la lista activa?
              Sus compras, ventas y declaraciones permanecerán guardadas en el historial.
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Este cliente se archiva, no se borra definitivamente. Puedes reactivarlo guardándolo de nuevo con el mismo RUC.
            </p>
            {clientActionError && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-xs text-red-700">{clientActionError}</p>}
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(archivandoClienteId)}
                onClick={() => {
                  setClienteParaArchivar(null);
                  setClientActionError("");
                }}
                className="rounded-lg bg-slate-100 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-200 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={Boolean(archivandoClienteId)}
                onClick={() => void confirmarArchivadoCliente()}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {archivandoClienteId ? "Archivando…" : "Sí, eliminar"}
              </button>
            </div>
          </section>
        </div>}

        {showClientForm && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowClientForm(false); }}>
          <form onSubmit={submitClient} className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div><h2 className="text-sm font-black text-slate-800">Datos de Contacto del Cliente</h2><p className="mt-1 text-xs text-slate-500">Los campos del contribuyente se guardarán en tu cuenta de Supabase.</p></div>
            <label className="block text-xs font-bold text-slate-600">Contribuyente oficial (opcional)
              <select value={selectedContributorId} onChange={(event) => selectContributor(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal">
                <option value="">Registrar datos manualmente</option>{contribuyentes.map((item) => <option key={item.id} value={item.id}>{item.ruc} — {item.razon_social ?? "Sin razón social"}</option>)}
              </select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-bold text-slate-600">RUC / identificación<input value={clientRuc} onChange={(event) => setClientRuc(event.target.value)} required pattern="[0-9]{10,13}" title="Ingresa una identificación de 10 a 13 dígitos" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
              <label className="block text-xs font-bold text-slate-600">Nombre / razón social<input value={clientName} onChange={(event) => setClientName(event.target.value)} required maxLength={200} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
              <label className="block text-xs font-bold text-slate-600">Correo electrónico<input value={clientEmail} onChange={(event) => setClientEmail(event.target.value)} type="email" maxLength={254} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
              <label className="block text-xs font-bold text-slate-600">Teléfono (WhatsApp)<input value={clientPhone} onChange={(event) => setClientPhone(normalizarTelefonoEcuador(event.target.value))} type="tel" maxLength={20} placeholder="+593 99 123 4567" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /><p className="mt-1 text-xs text-slate-500">El código de Ecuador +593 se agrega automáticamente.</p></label>
            </div>
            <label className="block text-xs font-bold text-slate-600">Tipo de Declaración
              <select value={declarationType} onChange={(event) => setDeclarationType(event.target.value as Cliente["tipo_declaracion"])} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal">
                <option value="mensual">Mensual</option>
                <option value="semestral">Semestral</option>
                <option value="anual">Anual</option>
              </select>
            </label>
            <label className="block text-xs font-bold text-slate-600">Notas de seguimiento<textarea value={clientNotes} onChange={(event) => setClientNotes(event.target.value)} maxLength={2000} rows={3} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
            {clientError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{clientError}</p>}
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3"><button type="button" onClick={() => { setShowClientForm(false); setClientError(""); }} className="rounded-lg bg-slate-100 px-4 py-2 text-xs font-bold text-slate-600">Cancelar</button><button disabled={savingClient} className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{savingClient ? "Guardando..." : "Guardar"}</button></div>
          </form>
        </div>}
      </div>
    </main>
  );
}

function formatearFecha(value: string | null) {
  if (!value) return "—";
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  return new Intl.DateTimeFormat("es-EC", {
    dateStyle: "medium",
    ...(dateOnly ? { timeZone: "UTC" } : {}),
  }).format(new Date(value));
}

function formatearMonto(value: number | string) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "$0.00";
  return new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" }).format(amount);
}

function formatearCentavos(value: number) {
  return formatearMonto(value / 100);
}

type FilaComparativo = { etiqueta: string; monto: number | null; tono: "rose" | "emerald" | "slate" };
type ResultadoComparativo = { filas: FilaComparativo[]; nota: string | null };

function construirComparativo(
  modo: "month" | "semester" | "year",
  ivaVentas: number | null,
  ivaCompras: number,
  notaCreditoIva: number,
  notaDebitoIva: number,
  retencionIva: number,
  retencionRenta: number,
  ventasTotal: number,
  comprasTotal: number,
  notaDesgloseVentas: string,
): ResultadoComparativo {
  const filas: FilaComparativo[] = [
    { etiqueta: "Compras (base imponible)", monto: comprasTotal, tono: "slate" },
  ];
  if (notaCreditoIva > 0) {
    filas.push({
      etiqueta: "IVA de nota de crédito (resta)",
      monto: -notaCreditoIva,
      tono: "emerald",
    });
  }
  if (notaDebitoIva > 0) {
    filas.push({
      etiqueta: "IVA de nota de débito (suma)",
      monto: notaDebitoIva,
      tono: "rose",
    });
  }

  if (modo === "year") {
    if (retencionRenta > 0) {
      filas.push({ etiqueta: "Valores retenidos (renta)", monto: retencionRenta, tono: "slate" });
    }
    if (retencionRenta > 0 && comprasTotal > ventasTotal) {
      filas.push({
        etiqueta: "Posible valor a recuperar",
        monto: retencionRenta,
        tono: "emerald",
      });
    } else if (retencionRenta > 0 && ventasTotal > comprasTotal) {
      filas.push({
        etiqueta: "Posible valor a pagar (sin estimar)",
        monto: null,
        tono: "rose",
      });
    }
    return {
      filas,
      nota: "La comparación anual solo indica una posible situación; el impuesto a la renta requiere el cálculo y validación del contador.",
    };
  }

  const ivaComprasAjustado = ivaCompras - notaCreditoIva + notaDebitoIva;
  if (retencionIva > 0) {
    filas.push({
      etiqueta: modo === "semester" || ivaVentas === null
        ? "Retención IVA recuperable"
        : "IVA retenido",
      monto: retencionIva,
      tono: "slate",
    });
  }

  if (modo === "semester") {
    return {
      filas,
      nota: retencionIva > 0
        ? "Recuperable en los próximos 6 meses, a decisión del contador. Si tributa como RIMPE Emprendedor, validar el IVA causado con el contador."
        : "No se estima un valor a pagar semestral solo por tener más ventas que compras. Si tributa como RIMPE Emprendedor, validar el IVA causado con el contador.",
    };
  }

  if (retencionIva > 0 && ivaVentas === null) {
    return { filas, nota: "Recuperable en los próximos 6 meses, a decisión del contador." };
  }
  if (ivaVentas === null) {
    return { filas, nota: notaDesgloseVentas };
  }

  const netVat = ivaVentas - ivaComprasAjustado - retencionIva;
  if (netVat > 0) {
    filas.push({ etiqueta: "Posible valor a pagar", monto: netVat, tono: "rose" });
  } else if (retencionIva > 0) {
    const ivaAntesDeRetencion = Math.max(0, ivaVentas - ivaComprasAjustado);
    const retencionRecuperable = Math.max(0, retencionIva - ivaAntesDeRetencion);
    if (retencionRecuperable > 0) {
      filas.push({
        etiqueta: "Retención IVA recuperable",
        monto: retencionRecuperable,
        tono: "emerald",
      });
    }
  }
  return {
    filas,
    nota: retencionIva > 0 && netVat <= 0
      ? "Recuperable en los próximos 6 meses, a decisión del contador."
      : "Estimación referencial; validar con el contador. No incluye multas ni intereses por declaración tardía.",
  };
}
