"use client";

import { FormEvent, Fragment, useCallback, useEffect, useState } from "react";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

type Session = { access_token: string; user: { id: string; email?: string } };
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
  dia_limite_declaracion: number | null;
  notas: string | null;
  activo: boolean;
};
type ConsultaFacturador = {
  id: string;
  contribuyente_id: string | null;
  periodo_inicio: string;
  periodo_fin: string;
  modalidad: string;
  estado: "en_proceso" | "completada" | "parcial" | "error";
  comprobantes_count: number;
  total_ventas: number;
  consultado_en: string;
  mensaje_error: string | null;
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
type ComprobanteFacturador = {
  id: string;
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
  consulta_id: string;
  period_start: string;
  period_end: string;
  visible_invoice_count?: number;
  invoices: FacturadorInvoice[];
  sales_total: number;
  monthly_totals: Record<string, number>;
  pagination_complete: boolean;
  pagination_note: string;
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

function ayerEcuadorISO() {
  const { year, month, day } = fechaEcuador();
  return new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
}

function mesNumeroDesdeClave(clave: string) {
  const month = Number(clave.split("-").at(-1));
  return Number.isInteger(month) && month >= 1 && month <= 12 ? month : null;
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

function officialValue(contributor: Contribuyente | undefined, keys: string[]) {
  if (!contributor) return "—";
  const official = contributor.datos_oficiales ?? {};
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
    const elementsNamed = (node: Element | Document, tag: string) =>
      Array.from(node.getElementsByTagName("*")).filter((element) => element.localName === tag);
    const firstText = (node: Element | Document, tag: string) =>
      elementsNamed(node, tag)[0]?.textContent?.trim() ?? "";
    const numberValue = (node: Element | Document, tag: string) => {
      const value = Number(firstText(node, tag));
      return firstText(node, tag) && Number.isFinite(value) ? value : null;
    };
    const code = accessKey?.slice(8, 10);
    const creditNote = code === "04" || rootType === "notaCredito";
    const retentionDocument = code === "07" || elements.some((element) => element.localName === "comprobanteRetencion");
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
      const base = numberValue(tax, "baseImponible") ?? 0;
      const valor = numberValue(tax, "valor") ?? 0;
      const effectiveRate = base > 0 && valor > 0 ? Math.round((valor / base) * 10000) / 100 : null;
      const tarifa = numberValue(tax, "tarifa")
        ?? (effectiveRate !== null ? effectiveRate : rateFor(tax));
      const key = `${codigo ?? "?"}:${tarifa}`;
      const current = taxesByTypeAndRate.get(key) ?? { codigo, tarifa, base: 0, valor: 0 };
      current.base += base;
      current.valor += valor;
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
        ? elementsNamed(documentXml, "impuesto").filter((tax) => firstText(tax, "valorRetenido"))
        : [];
    const retenciones = withholdingTaxes.map((tax) => ({
      codigo: firstText(tax, "codigo") || null,
      codigoRetencion: firstText(tax, "codigoRetencion") || null,
      base: numberValue(tax, "baseImponible"),
      porcentaje: numberValue(tax, "porcentajeRetener"),
      valor: numberValue(tax, "valorRetenido") ?? 0,
    }));
    if (retentionDocument) {
      const supportingDocuments = elementsNamed(documentXml, "docSustento");
      if (base === null) {
        base = supportingDocuments.length
          ? supportingDocuments.reduce((sum, document) => sum + (numberValue(document, "totalSinImpuestos") ?? 0), 0)
          : retenciones.reduce((sum, tax) => sum + (tax.base ?? 0), 0);
      }
      if (supportingDocuments.length) {
        base = supportingDocuments.reduce((sum, document) => sum + (numberValue(document, "totalSinImpuestos") ?? 0), 0);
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
    for (const withholding of retenciones) withholding.valor *= sign;
    const productos = elementsNamed(documentXml, "detalle").flatMap((detail) => {
      const description = firstText(detail, "descripcion");
      if (!description) return [];
      const taxesInDetail = elementsNamed(detail, "impuesto");
      const detailBase = numberValue(detail, "precioTotalSinImpuesto")
        ?? (() => {
          const quantity = numberValue(detail, "cantidad");
          const unitPrice = numberValue(detail, "precioUnitario");
          return quantity !== null && unitPrice !== null ? quantity * unitPrice : null;
        })();
      const ivaDetailTaxes = taxesInDetail.filter((tax) => firstText(tax, "codigo") === "2");
      const detailTaxes = (ivaDetailTaxes.length ? ivaDetailTaxes : taxesInDetail)
        .filter((tax) => rateFor(tax) > 0);
      return [{
        descripcion: description,
        base: detailBase === null ? null : detailBase * sign,
        tarifa: taxesInDetail.length ? rateFor(taxesInDetail[0]) : null,
        iva: detailTaxes.length
          ? detailTaxes.reduce((sum, tax) => sum + (numberValue(tax, "valor") ?? 0), 0) * sign
          : null,
      }];
    });
    if (productos.length === 0 && code === "05") {
      productos.push(...elementsNamed(documentXml, "motivo").flatMap((reason) => {
        const description = firstText(reason, "razon");
        const amount = numberValue(reason, "valor");
        return description ? [{
          descripcion: description,
          base: amount === null ? null : amount * sign,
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

async function cargarFacturas(token: string): Promise<Factura[]> {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/facturas_sri?select=id,clave_acceso,nombre_guardado,fecha_emision,ruc_emisor,razon_social,contribuyente_ruc,tipo_comprobante,estado_extraccion,estado_analisis,motivo_fallo,guardado_en,contribuyente_id,xml_original,xml_parseado,facturas_totales(retencion_renta,retencion_iva,importe_total),facturas_impuestos(tarifa,base_imponible,valor),facturas_detalle(descripcion,cantidad,precio_unitario,subtotal)&order=guardado_en.desc`,
    { headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${token}` } },
  );
  if (!response.ok) throw new Error("No se pudieron cargar las facturas.");
  return response.json();
}

async function cargarBorradores(token: string): Promise<Borrador[]> {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/borradores_analisis?select=contribuyente_ruc,datos,updated_at&order=updated_at.desc`,
    { headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${token}` } },
  );
  if (!response.ok) throw new Error("No se pudieron cargar los documentos temporales.");
  const filas = await response.json() as Array<{
    contribuyente_ruc?: string | null;
    datos?: { items?: Array<Record<string, unknown>>; contribuyente?: Record<string, unknown> };
    updated_at?: string;
  }>;
  return filas.flatMap((fila) => (fila.datos?.items ?? []).map((item, index) => ({
    id: `${fila.contribuyente_ruc ?? "temporal"}-${fila.updated_at ?? "registro"}-${index}`,
    claveAcceso: typeof item.claveAcceso === "string" ? item.claveAcceso : null,
    ruc: typeof item.ruc === "string" ? item.ruc : null,
    razonSocial: typeof item.razonSocial === "string" ? item.razonSocial : null,
    fecha: typeof item.fecha === "string" ? item.fecha : null,
    contribuyenteRuc: typeof item.contribuyenteRuc === "string" ? item.contribuyenteRuc : fila.contribuyente_ruc ?? null,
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
    `${supabaseUrl}/rest/v1/clientes?select=id,contribuyente_id,ruc,razon_social,correo,telefono,dia_limite_declaracion,notas,activo&order=razon_social.asc`,
    { headers: { apikey: supabaseAnonKey, Authorization: ["Bearer ", token].join("") } },
  );
  if (!response.ok) throw new Error("No se pudieron cargar los clientes.");
  return response.json();
}

async function guardarCliente(token: string, userId: string, cliente: Omit<Cliente, "id" | "activo">) {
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
  if (!response.ok) throw new Error("No se pudo guardar el cliente.");
  return response.json() as Promise<Cliente[]>;
}

async function cargarConsultasFacturador(token: string): Promise<ConsultaFacturador[]> {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/consultas_facturador?select=id,contribuyente_id,periodo_inicio,periodo_fin,modalidad,estado,comprobantes_count,total_ventas,consultado_en,mensaje_error&order=consultado_en.desc&limit=20`,
    { headers: { apikey: supabaseAnonKey, Authorization: ["Bearer ", token].join("") } },
  );
  if (!response.ok) throw new Error("No se pudo cargar el historial del Facturador.");
  return response.json();
}

async function cargarSeguimientosClientes(token: string): Promise<SeguimientoCliente[]> {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/clientes_seguimiento?select=id,cliente_id,tipo_declaracion,periodo_inicio,periodo_fin,estado,fecha_declaracion,notas&order=periodo_inicio.desc`,
    { headers: { apikey: supabaseAnonKey, Authorization: ["Bearer ", token].join("") } },
  );
  if (!response.ok) throw new Error("No se pudieron cargar los seguimientos.");
  return response.json();
}

async function cargarComprobantesFacturador(token: string, contribuyenteId: string): Promise<ComprobanteFacturador[]> {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/comprobantes_facturador?select=id,contribuyente_id,clave_autorizacion,fecha_emision,tipo_comprobante,numero_comprobante,identificacion_receptor,razon_social_receptor,valor_total,subtotal_0,subtotal_iva,valor_iva,retencion_renta,retencion_iva,impuestos&contribuyente_id=eq.${contribuyenteId}&order=fecha_emision.asc`,
    { headers: { apikey: supabaseAnonKey, Authorization: ["Bearer ", token].join("") } },
  );
  if (!response.ok) throw new Error("No se pudieron cargar comprobantes del facturador.");
  return response.json();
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

  function cerrarSesion() {
    window.localStorage.removeItem("sysconsa_session");
    setSession(null);
    setContribuyentes([]);
    setFacturas([]);
    setBorradores([]);
    setClientes([]);
  }

  if (session) {
    return <Dashboard session={session} contribuyentes={contribuyentes} facturas={facturas} borradores={borradores} clientes={clientes} seguimientos={seguimientos} onRefreshData={refreshData} onLogout={cerrarSesion} onClientSaved={(cliente) => setClientes((current) => [...current.filter((item) => item.id !== cliente.id), cliente])} />;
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

function Dashboard({ session, contribuyentes, facturas, borradores, clientes, seguimientos, onRefreshData, onLogout, onClientSaved }: { session: Session; contribuyentes: Contribuyente[]; facturas: Factura[]; borradores: Borrador[]; clientes: Cliente[]; seguimientos: SeguimientoCliente[]; onRefreshData: (token: string) => Promise<void>; onLogout: () => void; onClientSaved: (cliente: Cliente) => void }) {
  const [activeView, setActiveView] = useState<"procesador" | "clientes" | "plantillas" | "soporte">("procesador");
  const [documentMode, setDocumentMode] = useState<"purchases" | "issued">("purchases");
  const [messageTemplate, setMessageTemplate] = useState("Estimado(a) {nombre}, le saludamos de Sysconsa. Le recordamos que su declaración del SRI vence el {fecha_limite}. Por favor envíenos sus comprobantes a tiempo.");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [sidebarMobileOpen, setSidebarMobileOpen] = useState(false);
  const [showStatsPanel, setShowStatsPanel] = useState(false);
  const [showAuditPanel, setShowAuditPanel] = useState(false);
  const [sriClientId, setSriClientId] = useState("");
  const [sriResultFromDb, setSriResultFromDb] = useState(false);

  // Estados del Facturador SRI
  const [sriUsername, setSriUsername] = useState("");
  const [sriPassword, setSriPassword] = useState("");
  const [sriContributorId, setSriContributorId] = useState("");
  const [sriResult, setSriResult] = useState<FacturadorResult | null>(null);
  const [sriError, setSriError] = useState("");
  const [sriLoading, setSriLoading] = useState(false);
  const [sriHistory, setSriHistory] = useState<ConsultaFacturador[]>([]);

  // Filtros de visualización (después de cargar)
  const [viewMode, setViewMode] = useState<"month" | "semester" | "year">("month");
  const [selectedMonths, setSelectedMonths] = useState<string[]>([]);

  // Estados existentes...
  const [dataRefreshError, setDataRefreshError] = useState("");
  const [dataUpdatedAt, setDataUpdatedAt] = useState<Date | null>(null);
  const [refreshingData, setRefreshingData] = useState(false);
  const [selectedAccessKeys, setSelectedAccessKeys] = useState<string[]>([]);
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [selectedContributorId, setSelectedContributorId] = useState("");
  const [clientRuc, setClientRuc] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [deadlineDay, setDeadlineDay] = useState("");
  const [clientNotes, setClientNotes] = useState("");
  const [showClientForm, setShowClientForm] = useState(false);
  const [clientError, setClientError] = useState("");
  const [savingClient, setSavingClient] = useState(false);
  const [showContributorDetails, setShowContributorDetails] = useState(false);

  useEffect(() => {
    cargarConsultasFacturador(session.access_token)
      .then(setSriHistory)
      .catch(() => {});
  }, [session.access_token]);

  const activeContributorId = sriContributorId || contribuyentes[0]?.id || "";

  useEffect(() => {
    const contributor = contribuyentes.find((item) => item.id === activeContributorId);
    if (contributor) setSriUsername(contributor.ruc);
  }, [activeContributorId, contribuyentes]);

  useEffect(() => {
    if (!activeContributorId) return;
    let cancelled = false;
    setSriResult(null);
    setSriResultFromDb(false);
    cargarComprobantesFacturador(session.access_token, activeContributorId)
      .then((comprobantes) => {
        if (cancelled || !comprobantes.length) return;
        setSriResult(comprobantesToFacturadorResult(comprobantes));
        setSriResultFromDb(true);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [activeContributorId, session.access_token]);

  // Cuando se carga el resultado, seleccionar todos los meses por defecto
  useEffect(() => {
    if (sriResult && Object.keys(sriResult.monthly_totals).length > 0) {
      const allMonths = Object.keys(sriResult.monthly_totals);
      setSelectedMonths(allMonths);
    }
  }, [sriResult]);

  // FUNCIÓN CLAVE: Login y carga automática de TODO el año
  async function handleLoginAndLoad(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!sriUsername.trim() || !sriPassword) {
      setSriError("Ingresa el RUC y la clave del Facturador para continuar.");
      return;
    }

    setSriLoading(true);
    setSriError("");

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

      const contributorId = sriContributorId || contribuyentes[0]?.id;
      if (!contributorId) throw new Error("Selecciona el contribuyente");

      // Cargar TODO el año automáticamente
      const payload = {
        username: sriUsername.trim(),
        password: sriPassword,
        contribuyente_id: contributorId,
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

      setSriResult({ ...data, sales_total: salesTotal, monthly_totals: monthlyTotals });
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
    if (activeContributorId) {
      cargarComprobantesFacturador(session.access_token, activeContributorId)
        .then((comprobantes) => {
          if (comprobantes.length) {
            setSriResult(comprobantesToFacturadorResult(comprobantes));
            setSriResultFromDb(true);
          }
        })
        .catch(() => {});
    }
  }

  function toggleMonthSelection(month: string) {
    setSelectedMonths((current) =>
      current.includes(month) ? current.filter((m) => m !== month) : [...current, month]
    );
  }

  function toggleAllMonths() {
    if (!sriResult) return;
    const allMonths = Object.keys(sriResult.monthly_totals);
    if (allMonths.every((month) => selectedMonths.includes(month))) {
      setSelectedMonths([]);
    } else {
      setSelectedMonths(allMonths);
    }
  }

  // Calcular totales según el modo de visualización
  const getFilteredTotals = () => {
    if (!sriResult) return { total: 0, displayData: [] as Array<{ key: string; label: string; amount: number; sublabel: string }> };

    const monthlyTotals = sriResult.monthly_totals;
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
      return { total: semester1 + semester2, displayData };
    } else {
      const total = Object.values(monthlyTotals).reduce((sum, value) => sum + Number(value), 0);
      const displayData = [
        { key: "Y", label: `Año ${currentYear}`, amount: total, sublabel: "Total anual de ventas" }
      ];
      return { total, displayData };
    }
  };

  const filteredData = getFilteredTotals();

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

  async function submitClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingClient(true);
    setClientError("");
    const selectedContributor = contribuyentes.find(
      (item) => item.id === selectedContributorId && item.ruc === clientRuc.trim(),
    );
    try {
      const saved = await guardarCliente(session.access_token, session.user.id, {
        contribuyente_id: selectedContributor?.id ?? null,
        ruc: clientRuc.trim(),
        razon_social: clientName.trim(),
        correo: clientEmail.trim() || null,
        telefono: clientPhone.trim() || null,
        dia_limite_declaracion: deadlineDay ? Number(deadlineDay) : null,
        notas: clientNotes.trim() || null,
      });
      if (!saved[0]) throw new Error("Supabase no devolvió el cliente guardado.");
      onClientSaved(saved[0]);
      setShowClientForm(false);
      setSelectedContributorId("");
      setClientRuc("");
      setClientName("");
      setClientEmail("");
      setClientPhone("");
      setDeadlineDay("");
      setClientNotes("");
    } catch (exception) {
      setClientError(exception instanceof Error ? exception.message : "No se pudo guardar el cliente.");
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
    setClientPhone(cliente.telefono ?? "");
    setDeadlineDay(cliente.dia_limite_declaracion?.toString() ?? "");
    setClientNotes(cliente.notas ?? "");
    setClientError("");
    setShowClientForm(true);
  }

  function construirMensaje(cliente: Cliente) {
    return messageTemplate
      .replaceAll("{nombre}", cliente.razon_social)
      .replaceAll("{ruc}", cliente.ruc ?? "")
      .replaceAll("{dia_limite}", cliente.dia_limite_declaracion?.toString() ?? "no configurado");
  }

  function notificarCliente(cliente: Cliente, canal: "email" | "whatsapp") {
    const message = construirMensaje(cliente);
    if (canal === "email") {
      if (!cliente.correo) return;
      const subject = encodeURIComponent("Recordatorio de declaración SRI");
      window.location.href = `mailto:${encodeURIComponent(cliente.correo)}?subject=${subject}&body=${encodeURIComponent(message)}`;
      return;
    }
    const phone = (cliente.telefono ?? "").replace(/\D/g, "");
    if (!phone) return;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
  }

  const maxConsultationDate = ayerEcuadorISO();
  const selectedContributor = contribuyentes.find((item) => item.id === activeContributorId);
  const seguimientoPorCliente = seguimientoRecientePorCliente(seguimientos);
  const selectedContributorClients = clientes.filter(
    (cliente) => cliente.contribuyente_id === activeContributorId,
  );
  const visibleFacturas = facturas.filter(
    (factura) => !activeContributorId
      || factura.contribuyente_id === activeContributorId
      || (!factura.contribuyente_id && factura.contribuyente_ruc === selectedContributor?.ruc),
  );
  const visibleBorradores = borradores.filter(
    (borrador) => !activeContributorId
      || borrador.contribuyenteRuc === selectedContributor?.ruc,
  );
  const normalizedInvoiceSearch = invoiceSearch.replace(/\D/g, "");
  const matchesInvoiceNumber = (accessKey: string | null) => (
    !normalizedInvoiceSearch
      || (accessKey?.slice(24, 39) ?? "").includes(normalizedInvoiceSearch)
  );
  const tableFacturas = visibleFacturas.filter((factura) => matchesInvoiceNumber(factura.clave_acceso));
  const tableBorradores = visibleBorradores.filter((borrador) => matchesInvoiceNumber(borrador.claveAcceso));
  const selectableAccessKeys = [
    ...tableFacturas.flatMap((factura) => (
      factura.clave_acceso && factura.estado_extraccion === "XML_OBTENIDO" ? [factura.clave_acceso] : []
    )),
    ...tableBorradores.flatMap((borrador) => (
      borrador.claveAcceso && borrador.xmlRecibido && !borrador.motivoFallo ? [borrador.claveAcceso] : []
    )),
  ];
  const purchaseSummary = {
    base: 0,
    iva: 0,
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
  for (const factura of facturas) {
    registerBuyer(factura.contribuyente_ruc, analizarXmlTemporal(factura.xml_original, factura.clave_acceso));
  }
  for (const borrador of borradores) {
    registerBuyer(borrador.contribuyenteRuc, analizarXmlTemporal(borrador.xmlString, borrador.claveAcceso));
  }
  const addPurchaseSummary = (
    accessKey: string | null,
    xml: string | null,
    contribuyenteRuc: string | null,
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
    const isRetentionDocument = preview?.retencionRenta !== null
      && preview?.retencionRenta !== undefined;
    const ivaBaseTaxes = taxes.some((tax) => tax.codigo === "2")
      ? taxes.filter((tax) => tax.codigo === "2")
      : taxes.filter((tax) => tax.codigo === null);
    const ivaTaxes = taxes.some((tax) => tax.codigo === "2")
      ? taxes.filter((tax) => tax.codigo === "2")
      : taxes.filter((tax) => tax.codigo === null && tax.tarifa > 0);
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
      purchaseSummary.iva += ivaTaxes.reduce((sum, tax) => sum + toCents(tax.valor), 0);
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
    if (invoiceTotal !== null && !isRetentionDocument) {
      purchaseSummary.total += toCents(invoiceTotal);
    }
  };
  for (const factura of visibleFacturas) {
    addPurchaseSummary(
      factura.clave_acceso,
      factura.xml_original,
      factura.contribuyente_ruc,
      factura.facturas_impuestos,
      obtenerTotalesFactura(factura),
    );
  }
  for (const borrador of visibleBorradores) {
    addPurchaseSummary(borrador.claveAcceso, borrador.xmlString, borrador.contribuyenteRuc);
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
  const selectedBuyer = visibleBuyer?.compradorNombre
    ? {
        nombre: visibleBuyer.compradorNombre,
        identificacion: visibleBuyer.compradorIdentificacion,
      }
    : selectedContributor?.ruc
      ? buyerForRuc(selectedContributor.ruc) ?? null
      : [...buyerByContributorRuc.values()][0] ?? null;
  const purchaseRates = [...purchaseSummary.baseAtRate.keys()]
    .sort((a, b) => a - b);
  const allSelectableSelected = selectableAccessKeys.length > 0
    && selectableAccessKeys.every((key) => selectedAccessKeys.includes(key));
  const currentInvoices = sriResult?.invoices.filter((invoice) => !invoice.download_error) ?? [];
  const salesBases = currentInvoices.reduce(
    (total, invoice) => total + (invoice.analysis?.subtotal_0 ?? 0) + (invoice.analysis?.subtotal_iva ?? 0),
    0,
  );
  const generatedVat = currentInvoices.reduce(
    (total, invoice) => total + (invoice.analysis?.valor_iva ?? 0),
    0,
  );
  const incomeWithholding = currentInvoices.reduce(
    (total, invoice) => total + (invoice.analysis?.retencion_renta ?? 0),
    0,
  );
  const vatWithholding = currentInvoices.reduce(
    (total, invoice) => total + (invoice.analysis?.retencion_iva ?? 0),
    0,
  );
  const taxBands = currentInvoices.flatMap((invoice) => invoice.analysis?.impuestos ?? []);
  const baseAtRate = (rate: number) => taxBands
    .filter((tax) => Number(tax.tarifa) === rate)
    .reduce((total, tax) => total + (tax.base_imponible ?? 0), 0);
  const vatAtRate = (rate: number) => taxBands
    .filter((tax) => Number(tax.tarifa) === rate)
    .reduce((total, tax) => total + (tax.valor ?? 0), 0);

  const comparativoEsAnual = false; // Simplificado para este contexto
  const comparativoBaseCompras = purchaseSummary.base / 100;
  const comparativoBaseVentas = sriResult ? salesBases : 0;
  const comparativoRetencion = purchaseSummary.retencionIva / 100;
  const comparativoEtiquetaRetencion = "Retención IVA";
  const comparativo = construirComparativo(
    comparativoBaseCompras,
    comparativoBaseVentas,
    comparativoRetencion,
    comparativoEtiquetaRetencion,
  );
  const comparativoToneClass: Record<FilaComparativo["tono"], string> = {
    rose: "text-rose-700",
    emerald: "text-emerald-700",
    slate: "text-slate-700",
  };

  const navItems = [
    ["procesador", "▦", "Procesador SRI"],
    ["clientes", "♙", "Clientes / CRM"],
    ["plantillas", "✉", "Plantillas"],
    ["soporte", "◉", "Soporte"],
  ] as const;

  function renderNav(compact: boolean) {
    return navItems.map(([view, icon, label]) => (
      <button
        key={view}
        type="button"
        title={compact ? label : undefined}
        onClick={() => { setActiveView(view); setSidebarMobileOpen(false); }}
        className={`flex w-full items-center rounded-xl text-left text-sm font-semibold transition ${compact ? "justify-center px-2 py-3" : "gap-3 px-4 py-3"} ${activeView === view ? "bg-blue-600 text-white shadow-md shadow-blue-600/20" : "text-slate-400 hover:bg-slate-800 hover:text-white"}`}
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

      <aside className={`z-40 flex shrink-0 flex-col justify-between bg-slate-900 text-slate-300 shadow-xl transition-all duration-200 ${sidebarCollapsed ? "w-[4.25rem]" : "w-56"} ${sidebarMobileOpen ? "fixed inset-y-0 left-0 w-64" : "hidden lg:flex"}`}>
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
              <p className="truncate text-xs font-bold text-slate-800">SYSCONSA</p>
              <p className="truncate text-[10px] text-slate-500">{session.user?.email}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {activeView === "procesador" && (
                <>
                  <button type="button" onClick={() => { selectContributor(activeContributorId); setShowClientForm(true); }} className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-emerald-700 sm:px-3">+ Cliente</button>
                </>
              )}
              <button type="button" onClick={onLogout} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-50 sm:px-3">Salir</button>
            </div>
          </div>
        </header>

        {activeView === "procesador" && (
          <div className="flex min-h-0 flex-1 overflow-hidden">
            <div className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-5">

              <section className="shrink-0">
                <div className="rounded-xl border border-slate-800 bg-slate-900 p-3.5 text-white shadow-md">
                  <div className="flex flex-col justify-between gap-2 border-b border-slate-800 pb-2 md:flex-row md:items-center">
                    <div className="min-w-0">
                      <label htmlFor="selected-contributor" className="block text-[10px] font-bold uppercase tracking-wider text-blue-400">Contribuyente seleccionado</label>
                      <select id="selected-contributor" value={activeContributorId} onChange={(event) => setSriContributorId(event.target.value)} className="mt-1 block w-full max-w-2xl truncate bg-transparent text-lg font-black tracking-tight text-white outline-none">
                        <option value="" className="text-slate-900">Selecciona un contribuyente</option>
                        {contribuyentes.map((item) => <option key={item.id} value={item.id} className="text-slate-900">{buyerForRuc(item.ruc)?.nombre ?? item.razon_social ?? "Sin razón social"}</option>)}
                      </select>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-right"><p className="text-[9px] font-semibold uppercase text-slate-400">{selectedBuyer?.identificacion ? "Identificación comprador" : "Número de RUC"}</p><p className="font-mono text-base font-bold tracking-wider text-amber-400">{selectedBuyer?.identificacion ?? selectedContributor?.ruc ?? "—"}</p></div>
                      <button type="button" onClick={() => setShowContributorDetails((current) => !current)} className="flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-[10px] font-bold text-slate-300 hover:bg-slate-700">
                        {showContributorDetails ? "Ocultar detalles" : "Ver detalles"}
                        <span className={`transition-transform ${showContributorDetails ? "rotate-180" : ""}`}>▾</span>
                      </button>
                    </div>
                  </div>
                  {showContributorDetails && (
                    <div className="grid grid-cols-2 gap-2 text-xs md:grid-cols-4 xl:grid-cols-8">
                      {[
                        // Datos principales del contribuyente
                        ["Identificación comprador", selectedBuyer?.identificacion ?? selectedContributor?.ruc ?? "—"],
                        ["Razón Social", selectedBuyer?.nombre ?? selectedContributor?.razon_social ?? "—"],
                        ["Estado", selectedContributor?.estado ?? "—"],
                        ["Actividad Principal", selectedContributor?.actividad_principal ?? "—"],
                        ["Tipo Contribuyente", selectedContributor?.tipo_contribuyente ?? "—"],
                        ["Régimen", selectedContributor?.regimen ?? "—"],
                        ["Obligado Contab.", selectedContributor?.obligado_contabilidad ?? "—"],
                        ["Agente Retención", selectedContributor?.agente_retencion ?? "—"],
                        ["Contrib. Especial", selectedContributor?.contribuyente_especial ?? "—"],
                        ["Categoría", selectedContributor?.categoria ?? "—"],
                        ["F. Inicio Activ.", selectedContributor?.fecha_inicio_actividades ?? "—"],
                        ["F. Actualización", selectedContributor?.fecha_actualizacion ?? "—"],
                        ["F. Cese Activ.", selectedContributor?.fecha_cese_actividades ?? "—"],
                        ["F. Reinicio Activ.", selectedContributor?.fecha_reinicio_actividades ?? "—"],

                        // Datos oficiales (datos_oficiales)
                        ["Of. Representantes", officialValue(selectedContributor, ["representantesLegales"])],
                        ["Of. Estado RUC", officialValue(selectedContributor, ["estadoContribuyenteRuc"])],
                        ["Of. trans. Inexistente", officialValue(selectedContributor, ["transaccionesInexistente"])],
                        ["Of. Obl. Contab.", officialValue(selectedContributor, ["obligadoLlevarContabilidad"])],
                      ].map(([label, value]) => <div key={label} className="min-w-0 rounded-lg border border-slate-800 bg-slate-800/60 p-2"><span className="block text-[9px] font-medium uppercase text-slate-400">{label}</span><span className="block font-bold text-slate-200">{value}</span></div>)}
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

              {documentMode === "purchases" ? (
                <section className="flex min-h-[500px] flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                  <div className="flex items-center justify-between bg-slate-900 px-4 py-3 text-white">
                    <div><h2 className="text-xs font-bold uppercase tracking-wider">Comprobantes Cargados (Compras & Notas)</h2><p className="mt-1 text-[10px] text-slate-400">{dataRefreshError || (dataUpdatedAt ? `Actualizado ${dataUpdatedAt.toLocaleTimeString("es-EC")}` : "Usa Actualizar para consultar los datos más recientes.")}</p></div>
                    <div className="flex items-center gap-3"><span className="font-mono text-xs text-slate-400">{visibleFacturas.length + visibleBorradores.length} documentos</span><button type="button" onClick={() => void refreshDashboardData()} disabled={refreshingData} className="rounded-lg border border-slate-700 px-3 py-1.5 text-[10px] font-bold text-white hover:bg-slate-800 disabled:opacity-50">{refreshingData ? "Actualizando…" : "Actualizar"}</button></div>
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
                    <table className="w-full min-w-[1250px] text-left text-xs border-collapse">
                      <thead className="sticky top-0 bg-slate-100 text-[11px] font-bold uppercase text-slate-600"><tr><th className="p-3 text-center w-10">SEL</th><th className="p-3">FECHA</th><th className="p-3">NÚMERO</th><th className="p-3">TIPO</th><th className="p-3">EMISOR / PRODUCTOS Y TARIFAS</th><th className="p-3 text-right">TOTAL BASE</th><th className="p-3 text-right">IVA TOTAL</th><th className="p-3 text-right">RETENCIÓN</th><th className="p-3 text-right">TOTAL NETO</th></tr></thead>
                      <tbody className="divide-y divide-slate-200">
                        {tableFacturas.map((factura) => {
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
                          const displaySavedProducts = preview?.productos.length ? [] : products;
                          return <tr key={`saved-${factura.id}`} className="transition hover:bg-slate-50">
                            <td className="p-3 text-center"><input aria-label={`Seleccionar factura ${accessKey ?? factura.id}`} type="checkbox" disabled={!accessKey} checked={Boolean(accessKey && selectedAccessKeys.includes(accessKey))} onChange={(event) => accessKey && toggleInvoiceSelection(accessKey, event.target.checked)} /></td>
                            <td className="p-3 font-mono text-slate-600">{factura.fecha_emision ? formatearFecha(factura.fecha_emision) : formatearFecha(factura.guardado_en)}</td>
                            <td className="p-3 font-mono text-slate-700">{accessKey?.slice(24, 39) ?? "—"}</td>
                            <td className="p-3"><span className="rounded bg-blue-100 px-2 py-1 text-[9px] font-bold text-blue-800">{etiquetaTipoComprobante(preview?.tipoComprobante ?? factura.tipo_comprobante, accessKey)}</span></td>
                            <td className="p-3">
                              <span className="font-bold text-slate-800">{factura.razon_social ?? factura.nombre_guardado ?? "—"}</span>
                              <span className="block text-[10px] text-slate-500">{factura.ruc_emisor ?? factura.contribuyente_ruc ?? ""}</span>
                              {displaySavedProducts.length > 0 && <ul className="mt-1 space-y-0.5 text-[9px] italic text-slate-500">{displaySavedProducts.slice(0, 4).map((product, index) => <li key={`${factura.id}-summary-${index}`}>↳ {product.descripcion ?? "Concepto"} · {product.subtotal == null ? "" : formatearMonto(product.subtotal)}</li>)}</ul>}
                              {(preview?.productos.length ?? 0) > 0 && <ul className="mt-1 space-y-0.5 text-[9px] italic text-slate-500">{preview?.productos.slice(0, 4).map((product, index) => <li key={`${factura.id}-xml-product-${index}`}>↳ {product.descripcion}{product.tarifa === null ? "" : ` (${product.tarifa}%)`} · Base {product.base == null ? "—" : formatearMonto(product.base)} · IVA {product.iva == null ? "—" : formatearMonto(product.iva)}</li>)}</ul>}
                              {taxes.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{taxes.map((tax, index) => <span key={`${factura.id}-rate-${tax.tarifa}-${index}`} className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-600">{tax.codigo && tax.codigo !== "2" ? `Impuesto ${tax.codigo}` : "IVA"} {tax.tarifa}% · Base {formatearMonto(tax.base_imponible)} · Valor {formatearMonto(tax.valor)}</span>)}</div>}
                              {preview?.retenciones.map((tax, index) => <span key={`${factura.id}-withholding-${tax.codigoRetencion ?? "ret"}-${index}`} className="mr-1 mt-1 inline-block rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">Retención {tax.codigo === "1" ? "Renta" : tax.codigo === "2" ? "IVA" : tax.codigoRetencion ?? ""} · Base {tax.base == null ? "—" : formatearMonto(tax.base)} · {tax.porcentaje == null ? "" : `${formatearPorcentaje(tax.porcentaje)}% · `}Valor {formatearMonto(tax.valor)}</span>)}
                              {factura.estado_analisis === "ANALIZADO" && <details className="mt-1">
                                <summary className="cursor-pointer text-[9px] font-bold text-blue-700">Ver análisis y comprobante completo</summary>
                                <div className="mt-2 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
                                  <p className="text-[10px] font-semibold text-slate-700">Bases e impuestos por tarifa</p>
                                  {taxes.length ? taxes.map((tax, index) => <p key={`${factura.id}-${tax.tarifa}-${index}`} className="flex justify-between gap-3 text-[10px] text-slate-700"><span>Base {tax.tarifa}%: {formatearMonto(tax.base_imponible)}</span><strong>Impuesto: {formatearMonto(tax.valor)}</strong></p>) : <p className="text-[10px] text-slate-500">El análisis no registró impuestos desglosados.</p>}
                                  {preview?.retenciones.map((tax, index) => <p key={`${factura.id}-retencion-${tax.codigoRetencion ?? "ret"}-${index}`} className="flex justify-between gap-3 text-[10px] text-amber-800"><span>Retención {tax.codigo === "1" ? "Renta" : tax.codigo === "2" ? "IVA" : tax.codigoRetencion ?? ""} · Base {tax.base == null ? "—" : formatearMonto(tax.base)} · {tax.porcentaje == null ? "" : `${formatearPorcentaje(tax.porcentaje)}%`}</span><strong>{formatearMonto(tax.valor)}</strong></p>)}
                                  <p className="text-[10px] text-slate-700">Retención renta: {formatearMonto(totals?.retencion_renta ?? 0)} · IVA: {formatearMonto(totals?.retencion_iva ?? 0)} · Total: {formatearMonto(totals?.importe_total ?? 0)}</p>
                                  <p className="text-[10px] font-bold text-slate-700">Productos / conceptos</p>
                                  {preview?.productos.length ? <ul className="space-y-1 text-[10px] text-slate-700">{preview.productos.map((item, index) => <li key={`${factura.id}-preview-detail-${index}`} className="border-t border-slate-200 pt-1">{item.descripcion} · Base {item.base == null ? "—" : formatearMonto(item.base)} · IVA {item.iva == null ? "—" : formatearMonto(item.iva)}</li>)}</ul> : products.length ? <ul className="space-y-1 text-[10px] text-slate-700">{products.map((item, index) => <li key={`${factura.id}-detail-${index}`} className="border-t border-slate-200 pt-1">{item.descripcion ?? "Sin descripción"} · Cant. {item.cantidad ?? "—"} · Unit. {item.precio_unitario == null ? "—" : formatearMonto(item.precio_unitario)} · Subtotal {item.subtotal == null ? "—" : formatearMonto(item.subtotal)}</li>)}</ul> : <p className="text-[10px] text-slate-500">El análisis no registró productos o conceptos.</p>}
                                  {factura.xml_parseado && <details><summary className="cursor-pointer text-[10px] font-bold text-slate-600">Ver estructura XML parseada</summary><pre className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-900 p-2 text-[9px] text-slate-100">{JSON.stringify(factura.xml_parseado, null, 2)}</pre></details>}
                                </div>
                              </details>}
                            </td>
                            <td className="p-3 text-right font-mono">{preview?.base != null || taxes.length ? formatearMonto(base) : "—"}</td>
                            <td className="p-3 text-right font-mono text-purple-700">{preview?.iva != null || taxes.length ? formatearMonto(iva) : "—"}</td>
                            <td className="p-3 text-right font-mono text-amber-700">{retencion == null ? "—" : formatearMonto(retencion)}</td>
                            <td className="p-3 text-right font-mono font-bold">{totalNeto == null ? "—" : formatearMonto(totalNeto)}</td>
                          </tr>;
                        })}
                        {tableBorradores.map((borrador) => {
                          const accessKey = borrador.claveAcceso;
                          const canAnalyze = Boolean(accessKey && borrador.xmlRecibido && !borrador.motivoFallo);
                          const preview = analizarXmlTemporal(borrador.xmlString, accessKey);
                          return <tr key={`temporary-${borrador.id}`} className="transition hover:bg-slate-50">
                            <td className="p-3 text-center">
                              {canAnalyze ? (
                                <input aria-label={`Seleccionar documento ${accessKey ?? borrador.id}`} type="checkbox" disabled={!canAnalyze} checked={Boolean(accessKey && selectedAccessKeys.includes(accessKey))} onChange={(event) => accessKey && toggleInvoiceSelection(accessKey, event.target.checked)} />
                              ) : (
                                <span className="rounded bg-slate-200 px-2 py-1 text-[9px] font-bold text-slate-600">—</span>
                              )}
                            </td>
                            <td className="p-3 font-mono text-slate-600">{borrador.fecha ?? "—"}</td>
                            <td className="p-3 font-mono text-slate-700">{accessKey?.slice(24, 39) ?? "—"}</td>
                            <td className="p-3"><span className="rounded bg-blue-100 px-2 py-1 text-[9px] font-bold text-blue-800">{etiquetaTipoComprobante(preview?.tipoComprobante ?? null, accessKey)}</span></td>
                            <td className="p-3"><span className="font-bold text-slate-800">{borrador.razonSocial ?? "Emisor no identificado"}</span><span className="block text-[10px] text-slate-500">{borrador.ruc ?? "RUC no disponible"}</span>
                              {preview?.productos.length ? <ul className="mt-1 space-y-0.5 text-[9px] italic text-slate-500">{preview.productos.slice(0, 4).map((product, index) => <li key={`${borrador.id}-product-${index}`}>↳ {product.descripcion}{product.tarifa === null ? "" : ` (IVA ${product.tarifa}%)`} · Base {product.base == null ? "—" : formatearMonto(product.base)} · IVA {product.iva == null ? "—" : formatearMonto(product.iva)}</li>)}</ul> : <span className="mt-1 block text-[9px] text-slate-500">{borrador.motivoFallo ?? (preview ? "Sin detalle de productos" : canAnalyze ? "No se pudo precargar el XML; el análisis validará su contenido" : "XML no disponible")}</span>}
                              {preview?.impuestos.map((tax, index) => <span key={`${borrador.id}-tax-${tax.codigo ?? "?"}-${tax.tarifa}-${index}`} className="mr-1 mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-600">{tax.codigo && tax.codigo !== "2" ? `Impuesto ${tax.codigo}` : "IVA"} {tax.tarifa}% · Base {formatearMonto(tax.base)} · Valor {formatearMonto(tax.valor)}</span>)}
                              {preview?.retenciones.map((tax, index) => <span key={`${borrador.id}-withholding-${tax.codigoRetencion ?? "ret"}-${index}`} className="mr-1 mt-1 inline-block rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">Retención {tax.codigo === "1" ? "Renta" : tax.codigo === "2" ? "IVA" : tax.codigoRetencion ?? ""} · Base {tax.base == null ? "—" : formatearMonto(tax.base)} · {tax.porcentaje == null ? "" : `${formatearPorcentaje(tax.porcentaje)}% · `}Valor {formatearMonto(tax.valor)}</span>)}
                            </td>
                            <td className="p-3 text-right font-mono">{preview?.base == null ? "—" : formatearMonto(preview.base)}</td>
                            <td className="p-3 text-right font-mono text-purple-700">{preview?.iva == null ? "—" : formatearMonto(preview.iva)}</td>
                            <td className="p-3 text-right font-mono text-amber-700">{preview?.retencion == null ? "—" : formatearMonto(preview.retencion)}</td>
                            <td className="p-3 text-right font-mono font-bold">{preview?.totalNeto == null ? "—" : formatearMonto(preview.totalNeto)}</td>
                          </tr>;
                        })}
                      </tbody>
                    </table>
                    {tableFacturas.length + tableBorradores.length === 0 && <p className="p-8 text-center text-xs text-slate-500">{normalizedInvoiceSearch ? "No se encontraron comprobantes con ese número." : "Todavía no hay documentos extraídos. Descarga comprobantes desde la extensión para revisarlos aquí."}</p>}
                  </div>
                </section>
              ) : (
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
                            value={sriUsername}
                            onChange={(e) => setSriUsername(e.target.value)}
                            className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                            placeholder="Ej: 1315121903"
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
                          disabled={sriLoading || !activeContributorId}
                          className="w-full rounded-lg bg-blue-600 py-2.5 text-xs font-bold text-white shadow-lg shadow-blue-600/30 transition hover:bg-blue-700 disabled:opacity-50"
                        >
                          {sriLoading ? "Cargando..." : "Acceder al Facturador y Cargar Ventas"}
                        </button>
                        {!activeContributorId && <p className="text-center text-xs text-slate-400">Selecciona primero el contribuyente</p>}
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
                                  checked={Object.keys(sriResult.monthly_totals).length > 0 && Object.keys(sriResult.monthly_totals).every((month) => selectedMonths.includes(month))}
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
                  {sriHistory.length > 0 && <div className="border-t border-slate-200 pt-4"><h3 className="text-xs font-bold text-slate-700">Historial de consultas</h3><div className="mt-2 max-h-48 overflow-auto"><table className="w-full min-w-[580px] text-left text-xs"><thead className="sticky top-0 bg-slate-100 uppercase text-slate-500"><tr><th className="p-2">Periodo</th><th className="p-2">Modalidad</th><th className="p-2">Estado</th><th className="p-2">Facturas visibles</th><th className="p-2 text-right">Ventas visibles</th></tr></thead><tbody className="divide-y divide-slate-200">{sriHistory.map((consulta) => <tr key={consulta.id}><td className="p-2">{consulta.periodo_inicio} — {consulta.periodo_fin}</td><td className="p-2">{consulta.modalidad}</td><td className="p-2">{consulta.estado}{consulta.mensaje_error && <span className="block text-rose-700">{consulta.mensaje_error}</span>}</td><td className="p-2">{consulta.comprobantes_count}</td><td className="p-2 text-right">{formatearMonto(consulta.total_ventas)}</td></tr>)}</tbody></table></div></div>}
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
                  <div className="flex justify-between"><dt className="text-slate-600">Base Compras:</dt><dd className="font-bold">{formatearMonto(comparativoBaseCompras)}</dd></div>
                  <div className="flex justify-between"><dt className="text-slate-600">Base Ventas:</dt><dd className="font-bold">{sriResult ? formatearMonto(comparativoBaseVentas) : "$0.00"}</dd></div>
                  <div className="flex justify-between"><dt className="text-slate-600">Retención IVA:</dt><dd className="font-bold text-amber-700">{formatearMonto(comparativoRetencion)}</dd></div>
                </dl>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                <h3 className="border-b border-slate-100 pb-2 text-xs font-bold uppercase text-slate-400">Detalle Consolidado Seleccionado</h3>
                <p className="mt-2 text-[10px] text-slate-500">El subtotal 0% sí forma parte de la base; su IVA generado es $0,00.</p>
                <dl className="mt-2 space-y-1.5 text-xs">
                  {purchaseRates.map((rate) => <Fragment key={rate}>
                    <div className="flex justify-between"><dt className="text-slate-600">Subtotal {rate}%:</dt><dd className="font-bold">{documentMode === "purchases" ? formatearCentavos(purchaseSummary.baseAtRate.get(rate) ?? 0) : sriResult ? formatearMonto(baseAtRate(rate)) : "$0.00"}</dd></div>
                    <div className="flex justify-between"><dt className="text-slate-600">IVA {rate}%:</dt><dd className="font-bold text-purple-700">{documentMode === "purchases" ? formatearCentavos(purchaseSummary.ivaAtRate.get(rate) ?? 0) : sriResult ? formatearMonto(vatAtRate(rate)) : "$0.00"}</dd></div>
                  </Fragment>)}
                </dl>
                <div className="mt-3 space-y-1.5 rounded-lg border border-amber-100 bg-amber-50/50 p-2">
                  <p className="text-xs font-bold uppercase text-amber-800">Retenciones SRI</p>
                  <p className="flex justify-between text-xs"><span>Retención Renta:</span><strong className="text-amber-700">{documentMode === "purchases" ? formatearCentavos(purchaseSummary.retencionRenta) : sriResult ? formatearMonto(incomeWithholding) : "$0.00"}</strong></p>
                  <p className="flex justify-between text-xs"><span>Retención IVA:</span><strong className="text-amber-700">{documentMode === "purchases" ? formatearCentavos(purchaseSummary.retencionIva) : sriResult ? formatearMonto(vatWithholding) : "$0.00"}</strong></p>
                </div>
                <div className="mt-3 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-100 p-3 text-sm font-black">
                  <span>TOTAL:</span>
                  <span className="text-blue-600">{formatearCentavos(purchaseSummary.total)}</span>
                </div>
              </section>
            </aside>
          </div>
        )}

        {activeView === "clientes" && <section className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-black text-slate-800">Gestión de Clientes & Contabilidad</h1><p className="mt-1 text-xs text-slate-500">Listado ordenado por fecha límite de declaración SRI</p></div><button onClick={() => { setSelectedContributorId(""); setClientRuc(""); setClientName(""); setClientEmail(""); setClientPhone(""); setDeadlineDay(""); setClientNotes(""); setShowClientForm(true); }} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700">＋ Agregar cliente</button></div>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full min-w-[900px] text-left text-xs">
              <thead className="bg-slate-900 text-xs uppercase tracking-wider text-white"><tr><th className="p-3">Cliente / Razón Social</th><th className="p-3">RUC</th><th className="p-3">Contacto</th><th className="p-3 text-center">Día Límite</th><th className="p-3">Alerta Vencimiento</th><th className="p-3 text-center">Estado Declaración</th><th className="p-3 text-center">Acciones</th></tr></thead>
              <tbody className="divide-y divide-slate-200">{clientes.map((cliente) => <tr key={cliente.id} className="hover:bg-slate-50"><td className="p-3"><p className="font-bold text-slate-800">{cliente.razon_social}</p><p className="mt-1 text-xs text-slate-500">{cliente.notas ?? "—"}</p></td><td className="p-3 font-mono">{cliente.ruc ?? "—"}</td><td className="p-3"><p>{cliente.correo ?? "Sin correo"}</p><p className="mt-1 text-slate-500">{cliente.telefono ?? "Sin teléfono"}</p></td><td className="p-3 text-center">{cliente.dia_limite_declaracion ? `Día ${cliente.dia_limite_declaracion}` : "Sin configurar"}</td><td className="p-3">{cliente.dia_limite_declaracion ? "Fecha habitual registrada" : "Configura el día límite del cliente"}</td><td className="p-3 text-center"><span className={`rounded px-2 py-1 text-xs font-bold ${cliente.activo ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{cliente.activo ? "ACTIVO" : "INACTIVO"}</span></td><td className="p-3"><div className="flex justify-center gap-2"><button onClick={() => editarCliente(cliente)} className="rounded bg-blue-50 px-2 py-1 font-bold text-blue-700 hover:bg-blue-100">Editar</button><button onClick={() => notificarCliente(cliente, "email")} disabled={!cliente.correo} title={cliente.correo ? "Preparar correo de recordatorio" : "Registra un correo para habilitar esta acción"} className="rounded bg-slate-100 px-2 py-1 font-bold text-slate-600 hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-40">Email</button><button onClick={() => notificarCliente(cliente, "whatsapp")} disabled={!cliente.telefono} title={cliente.telefono ? "Abrir WhatsApp con recordatorio" : "Registra un teléfono para habilitar esta acción"} className="rounded bg-emerald-50 px-2 py-1 font-bold text-emerald-700 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-40">WhatsApp</button></div></td></tr>)}</tbody>
            </table>
            {clientes.length === 0 && <p className="p-8 text-center text-xs text-slate-500">No hay clientes guardados. Puedes agregar uno manualmente o vincular un contribuyente oficial.</p>}
          </div>
        </section>}

        {activeView === "plantillas" && <section className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <h1 className="text-xl font-black text-slate-800">Plantilla de Notificación WhatsApp</h1>
          <div className="mt-5 max-w-2xl space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <textarea aria-label="Plantilla de notificación" value={messageTemplate} onChange={(event) => setMessageTemplate(event.target.value)} maxLength={1000} rows={5} className="w-full rounded-lg border border-slate-300 p-3 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500" />
            <p className="text-xs text-slate-500">Campos disponibles: {"{nombre}"}, {"{ruc}"}, {"{dia_limite}"}.</p>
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
              <label className="block text-xs font-bold text-slate-600">Teléfono (WhatsApp)<input value={clientPhone} onChange={(event) => setClientPhone(event.target.value)} type="tel" maxLength={30} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /><p className="mt-1 text-xs text-slate-500">Incluye código de país, sin espacios ni símbolos.</p></label>
            </div>
            <label className="block text-xs font-bold text-slate-600">Día límite habitual de declaración<input value={deadlineDay} onChange={(event) => setDeadlineDay(event.target.value)} type="number" min="1" max="31" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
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
  return new Intl.DateTimeFormat("es-EC", { dateStyle: "medium" }).format(new Date(value));
}

function formatearMonto(value: number | string) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "$0.00";
  return new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" }).format(amount);
}

function formatearPorcentaje(value: number) {
  return new Intl.NumberFormat("es-EC", { maximumFractionDigits: 2 }).format(value);
}

function formatearCentavos(value: number) {
  return formatearMonto(value / 100);
}

type FilaComparativo = { etiqueta: string; monto: number; tono: "rose" | "emerald" | "slate" };
type ResultadoComparativo = { filas: FilaComparativo[]; nota: string | null };

function construirComparativo(
  baseCompras: number,
  baseVentas: number,
  retencion: number,
  etiquetaRetencion: string,
): ResultadoComparativo {
  const diferenciaBase = baseVentas - baseCompras;

  if (diferenciaBase > 0) {
    const retencionUsada = Math.min(retencion, diferenciaBase);
    const valorAPagarFinal = diferenciaBase - retencionUsada;
    const retencionSobrante = retencion - retencionUsada;

    if (valorAPagarFinal > 0) {
      return { filas: [{ etiqueta: "Valor a pagar", monto: valorAPagarFinal, tono: "rose" }], nota: null };
    }
    const filas: FilaComparativo[] = [{ etiqueta: "Valor a pagar", monto: 0, tono: "slate" }];
    if (retencionSobrante > 0) {
      filas.push({ etiqueta: `${etiquetaRetencion} recuperable`, monto: retencionSobrante, tono: "emerald" });
    }
    return {
      filas,
      nota: retencionSobrante > 0 ? "Recuperable en los próximos 6 meses, a decisión del contador." : null,
    };
  }

  const creditoArrastre = Math.abs(diferenciaBase);
  const hayVentasRegistradas = baseVentas > 0;
  const filas: FilaComparativo[] = [];
  if (hayVentasRegistradas) {
    filas.push({ etiqueta: "Crédito tributario (se arrastra)", monto: creditoArrastre, tono: "slate" });
  }
  if (retencion > 0) {
    filas.push({ etiqueta: `${etiquetaRetencion} recuperable`, monto: retencion, tono: "emerald" });
  }
  return {
    filas,
    nota: !hayVentasRegistradas
      ? "Aún no hay ventas registradas en este periodo para comparar."
      : retencion > 0
        ? "Recuperable en los próximos 6 meses, a decisión del contador."
        : null,
  };
}
