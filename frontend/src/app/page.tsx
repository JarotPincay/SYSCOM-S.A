"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";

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
  motivoFallo: string | null;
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
  consulta_id: string;
  period_start: string;
  period_end: string;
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

function obtenerTotalesFactura(factura: Factura): FacturaTotales | null {
  return Array.isArray(factura.facturas_totales)
    ? factura.facturas_totales[0] ?? null
    : factura.facturas_totales;
}

async function cargarFacturas(token: string): Promise<Factura[]> {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/facturas_sri?select=id,clave_acceso,nombre_guardado,fecha_emision,ruc_emisor,razon_social,contribuyente_ruc,tipo_comprobante,estado_extraccion,estado_analisis,motivo_fallo,guardado_en,contribuyente_id,xml_parseado,facturas_totales(retencion_renta,retencion_iva,importe_total),facturas_impuestos(tarifa,base_imponible,valor),facturas_detalle(descripcion,cantidad,precio_unitario,subtotal)&order=guardado_en.desc`,
    { headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${token}` } },
  );
  if (!response.ok) throw new Error("No se pudieron cargar las facturas.");
  return response.json();
}

async function cargarBorradores(token: string): Promise<Borrador[]> {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/borradores_analisis?select=datos,updated_at&order=updated_at.desc`,
    { headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${token}` } },
  );
  if (!response.ok) throw new Error("No se pudieron cargar los borradores.");
  const filas = await response.json() as Array<{
    datos?: { items?: Array<Record<string, unknown>> };
    updated_at?: string;
  }>;
  return filas.flatMap((fila) => (fila.datos?.items ?? []).map((item, index) => ({
    id: `${fila.updated_at ?? "borrador"}-${index}`,
    claveAcceso: typeof item.claveAcceso === "string" ? item.claveAcceso : null,
    ruc: typeof item.ruc === "string" ? item.ruc : null,
    razonSocial: typeof item.razonSocial === "string" ? item.razonSocial : null,
    fecha: typeof item.fecha === "string" ? item.fecha : null,
    contribuyenteRuc: typeof item.contribuyenteRuc === "string" ? item.contribuyenteRuc : null,
    xmlRecibido: typeof item.xmlString === "string" && item.xmlString.trim().length > 0,
    motivoFallo: typeof item.motivoFallo === "string" ? item.motivoFallo : null,
  })));
}

async function cargarClientes(token: string): Promise<Cliente[]> {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/clientes?select=id,contribuyente_id,ruc,razon_social,correo,telefono,dia_limite_declaracion,notas,activo&order=razon_social.asc`,
    { headers: { apikey: supabaseAnonKey, Authorization: ["Be", "arer"].join("") + " " + token } },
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

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [contribuyentes, setContribuyentes] = useState<Contribuyente[]>([]);
  const [facturas, setFacturas] = useState<Factura[]>([]);
  const [borradores, setBorradores] = useState<Borrador[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const refreshData = useCallback(async (token: string) => {
    const [loadedContribuyentes, loadedFacturas, loadedBorradores, loadedClientes] = await Promise.all([
      cargarContribuyentes(token),
      cargarFacturas(token),
      cargarBorradores(token),
      cargarClientes(token),
    ]);
    setContribuyentes(loadedContribuyentes);
    setFacturas(loadedFacturas);
    setBorradores(loadedBorradores);
    setClientes(loadedClientes);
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
    return <Dashboard session={session} contribuyentes={contribuyentes} facturas={facturas} borradores={borradores} clientes={clientes} onRefreshData={refreshData} onLogout={cerrarSesion} onClientSaved={(cliente) => setClientes((current) => [...current.filter((item) => item.id !== cliente.id), cliente])} />;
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

function Dashboard({ session, contribuyentes, facturas, borradores, clientes, onRefreshData, onLogout, onClientSaved }: { session: Session; contribuyentes: Contribuyente[]; facturas: Factura[]; borradores: Borrador[]; clientes: Cliente[]; onRefreshData: (token: string) => Promise<void>; onLogout: () => void; onClientSaved: (cliente: Cliente) => void }) {
  const [activeView, setActiveView] = useState<"procesador" | "clientes" | "plantillas" | "soporte">("procesador");
  const [documentMode, setDocumentMode] = useState<"purchases" | "issued">("purchases");
  const [messageTemplate, setMessageTemplate] = useState("Estimado(a) {nombre}, le recordamos que su declaración del SRI vence el día {dia_limite}. Por favor, envíenos sus comprobantes a tiempo.");
  const [sriUsername, setSriUsername] = useState("");
  const [sriPassword, setSriPassword] = useState("");
  const [sriContributorId, setSriContributorId] = useState("");
  const [sriClientId, setSriClientId] = useState("");
  const [sriPeriod, setSriPeriod] = useState<"month" | "semester" | "year_to_date" | "custom">("month");
  const [sriYear, setSriYear] = useState(() => String(fechaEcuador().year));
  const [sriMonth, setSriMonth] = useState(() => String(fechaEcuador().month));
  const [sriSemester, setSriSemester] = useState(() => String(fechaEcuador().month <= 6 ? 1 : 2));
  const [sriStartDate, setSriStartDate] = useState("");
  const [sriEndDate, setSriEndDate] = useState("");
  const [sriResult, setSriResult] = useState<FacturadorResult | null>(null);
  const [sriError, setSriError] = useState("");
  const [sriLoading, setSriLoading] = useState(false);
  const [sriHistory, setSriHistory] = useState<ConsultaFacturador[]>([]);
  const [sriHistoryError, setSriHistoryError] = useState("");
  const [dataRefreshError, setDataRefreshError] = useState("");
  const [dataUpdatedAt, setDataUpdatedAt] = useState<Date | null>(null);
  const [refreshingData, setRefreshingData] = useState(false);
  const [selectedAccessKeys, setSelectedAccessKeys] = useState<string[]>([]);
  const [analysisBatchName, setAnalysisBatchName] = useState("Comprobantes SRI");
  const [promotingDrafts, setPromotingDrafts] = useState(false);
  const [promotionError, setPromotionError] = useState("");
  const [promotionMessage, setPromotionMessage] = useState("");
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

  useEffect(() => {
    cargarConsultasFacturador(session.access_token)
      .then(setSriHistory)
      .catch((exception: unknown) => {
        setSriHistoryError(exception instanceof Error ? exception.message : "No se pudo cargar el historial.");
      });
  }, [session.access_token]);

  useEffect(() => {
    let active = true;
    let refreshing = false;
    const refresh = async () => {
      if (refreshing || document.visibilityState === "hidden") return;
      refreshing = true;
      if (active) setRefreshingData(true);
      try {
        await onRefreshData(session.access_token);
        if (active) {
          setDataRefreshError("");
          setDataUpdatedAt(new Date());
        }
      } catch (exception) {
        if (active) {
          setDataRefreshError(exception instanceof Error ? exception.message : "No se pudieron actualizar los comprobantes.");
        }
      } finally {
        refreshing = false;
        if (active) setRefreshingData(false);
      }
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    void refresh();
    const interval = window.setInterval(() => void refresh(), 15_000);
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [onRefreshData, session.access_token]);

  async function submitSriConsultation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSriLoading(true);
    setSriError("");
    setSriHistoryError("");
    setSriResult(null);
    try {
      const apiUrl = (process.env.NEXT_PUBLIC_FACTURADOR_API_URL ?? "").trim().replace(/\/$/, "");
      if (!apiUrl) throw new Error("Configura NEXT_PUBLIC_FACTURADOR_API_URL para habilitar el Facturador.");
      const contributorId = sriContributorId || contribuyentes[0]?.id;
      if (!contributorId) throw new Error("Selecciona el contribuyente que se consultará.");
      const payload: Record<string, string> = {
        username: sriUsername.trim(),
        password: sriPassword,
        contribuyente_id: contributorId,
        period: sriPeriod,
      };
      if (sriClientId) payload.cliente_id = sriClientId;
      if (sriPeriod === "month") {
        payload.year = sriYear;
        payload.month = sriMonth;
      } else if (sriPeriod === "semester") {
        payload.year = sriYear;
        payload.semester = sriSemester;
      } else if (sriPeriod === "custom") {
        payload.start_date = sriStartDate;
        payload.end_date = sriEndDate;
      }
      const response = await fetch(`${apiUrl}/api/sri/invoices/search`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: ["Bearer ", session.access_token].join(""),
        },
        body: JSON.stringify(payload),
      });
      const data = await response.json() as FacturadorResult & { detail?: string | Array<{ msg?: string }> };
      if (!response.ok) {
        const detail = Array.isArray(data.detail) ? data.detail.map((item) => item.msg).filter(Boolean).join("; ") : data.detail;
        throw new Error(detail || "No se pudo consultar el Facturador.");
      }
      setSriResult(data);
      try {
        setSriHistory(await cargarConsultasFacturador(session.access_token));
        setSriHistoryError("");
      } catch (historyException) {
        setSriHistoryError(historyException instanceof Error ? historyException.message : "No se pudo actualizar el historial.");
      }
    } catch (exception) {
      setSriError(exception instanceof Error ? exception.message : "No se pudo completar la consulta.");
      try {
        setSriHistory(await cargarConsultasFacturador(session.access_token));
      } catch (historyException) {
        setSriHistoryError(historyException instanceof Error ? historyException.message : "No se pudo actualizar el historial.");
      }
    } finally {
      setSriPassword("");
      setSriUsername("");
      setSriLoading(false);
    }
  }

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

  async function analyzeSelectedDrafts() {
    const selectedDrafts = visibleBorradores.filter(
      (draft) => draft.claveAcceso && selectedAccessKeys.includes(draft.claveAcceso),
    );
    if (!selectedDrafts.length) return;
    setPromotingDrafts(true);
    setPromotionError("");
    setPromotionMessage("");
    try {
      const response = await fetch(`${supabaseUrl}/functions/v1/guardar-definitivo`, {
        method: "POST",
        headers: {
          apikey: supabaseAnonKey,
          Authorization: `******`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          nombre: analysisBatchName.trim(),
          claves_acceso: selectedDrafts.map((draft) => draft.claveAcceso),
        }),
      });
      const result = await response.json() as { success?: boolean; guardadas?: number; error?: string };
      if (!response.ok) throw new Error(result.error ?? "No se pudieron enviar los comprobantes a análisis.");
      setSelectedAccessKeys((current) => current.filter(
        (key) => !selectedDrafts.some((draft) => draft.claveAcceso === key),
      ));
      setPromotionMessage(`${result.guardadas ?? selectedDrafts.length} comprobante(s) enviados al análisis. Los resultados aparecerán cuando el procesador termine.`);
      await onRefreshData(session.access_token);
      setDataUpdatedAt(new Date());
    } catch (exception) {
      setPromotionError(exception instanceof Error ? exception.message : "No se pudieron enviar los comprobantes a análisis.");
    } finally {
      setPromotingDrafts(false);
    }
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
  const activeContributorId = sriContributorId || contribuyentes[0]?.id || "";
  const selectedContributor = contribuyentes.find((item) => item.id === activeContributorId);
  const selectedContributorClients = clientes.filter(
    (cliente) => cliente.contribuyente_id === activeContributorId,
  );
  const visibleFacturas = facturas.filter(
    (factura) => !activeContributorId
      || factura.contribuyente_id === activeContributorId
      || (!factura.contribuyente_id && factura.contribuyente_ruc === selectedContributor?.ruc),
  );
  const visibleBorradores = borradores.filter(
    (borrador) => !selectedContributor || borrador.contribuyenteRuc === selectedContributor.ruc,
  );
  const selectableAccessKeys = [
    ...visibleFacturas.flatMap((factura) => factura.clave_acceso ? [factura.clave_acceso] : []),
    ...visibleBorradores.flatMap((borrador) => (
      borrador.claveAcceso && borrador.xmlRecibido && !borrador.motivoFallo ? [borrador.claveAcceso] : []
    )),
  ];
  const selectedAnalyzedInvoices = visibleFacturas.filter(
    (factura) => factura.clave_acceso
      && selectedAccessKeys.includes(factura.clave_acceso)
      && factura.estado_analisis === "ANALIZADO",
  );
  const selectedTaxBands = selectedAnalyzedInvoices.flatMap((factura) => factura.facturas_impuestos ?? []);
  const selectedAdvice = {
    base: selectedTaxBands.reduce((sum, tax) => sum + Number(tax.base_imponible ?? 0), 0),
    iva: selectedTaxBands.reduce((sum, tax) => sum + Number(tax.valor ?? 0), 0),
    retencionRenta: selectedAnalyzedInvoices.reduce((sum, factura) => sum + Number(obtenerTotalesFactura(factura)?.retencion_renta ?? 0), 0),
    retencionIva: selectedAnalyzedInvoices.reduce((sum, factura) => sum + Number(obtenerTotalesFactura(factura)?.retencion_iva ?? 0), 0),
    total: selectedAnalyzedInvoices.reduce((sum, factura) => sum + Number(obtenerTotalesFactura(factura)?.importe_total ?? 0), 0),
  };
  const analyzedVisibleInvoices = visibleFacturas.filter((factura) => factura.estado_analisis === "ANALIZADO");
  const savedTaxBands = analyzedVisibleInvoices.flatMap((factura) => factura.facturas_impuestos ?? []);
  const savedSalesBase = savedTaxBands.reduce((sum, tax) => sum + Number(tax.base_imponible ?? 0), 0);
  const savedGeneratedVat = savedTaxBands.reduce((sum, tax) => sum + Number(tax.valor ?? 0), 0);
  const savedIncomeWithholding = analyzedVisibleInvoices.reduce((sum, factura) => sum + Number(obtenerTotalesFactura(factura)?.retencion_renta ?? 0), 0);
  const savedVatWithholding = analyzedVisibleInvoices.reduce((sum, factura) => sum + Number(obtenerTotalesFactura(factura)?.retencion_iva ?? 0), 0);
  const savedBaseAtRate = (rate: number) => savedTaxBands
    .filter((tax) => Number(tax.tarifa) === rate)
    .reduce((sum, tax) => sum + Number(tax.base_imponible ?? 0), 0);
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

  return (
    <main className="flex h-screen overflow-hidden bg-slate-100 text-slate-800">
      <aside className="z-20 hidden w-64 shrink-0 flex-col justify-between bg-slate-900 text-slate-300 shadow-xl lg:flex">
        <div>
          <div className="flex items-center gap-3 border-b border-slate-800 bg-slate-950 p-5">
            <span className="flex size-10 items-center justify-center rounded-lg bg-blue-600 text-xl font-bold text-white shadow-lg shadow-blue-500/30">S</span>
            <div><p className="font-bold leading-tight text-white">SYSCONSA</p><p className="text-xs font-medium text-blue-400">ERP Tributario &amp; Contable</p></div>
          </div>
          <nav className="space-y-1 p-4">
            {([
              ["procesador", "▦", "Procesador SRI"],
              ["clientes", "♙", "Gestión Clientes / CRM"],
              ["plantillas", "✉", "Plantillas WhatsApp"],
              ["soporte", "◉", "Soporte Técnico"],
            ] as const).map(([view, icon, label]) => (
              <button key={view} onClick={() => setActiveView(view)} className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-semibold transition ${activeView === view ? "bg-blue-600 text-white shadow-md shadow-blue-600/20" : "text-slate-400 hover:bg-slate-800 hover:text-white"}`}>
                <span className="w-5 text-center">{icon}</span>{label}
              </button>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-3 border-t border-slate-800 bg-slate-950/50 p-4">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-slate-600 bg-slate-700 text-xs font-bold text-white">{(session.user?.email ?? "SC").slice(0, 2).toUpperCase()}</span>
          <div className="min-w-0"><p className="truncate text-xs font-semibold text-white">{session.user?.email}</p><p className="text-[10px] font-medium text-emerald-400">● Conectado a Supabase</p></div>
        </div>
      </aside>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="z-10 shrink-0 border-b border-slate-200 bg-white px-4 py-3 shadow-sm sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 lg:hidden"><span className="flex size-9 items-center justify-center rounded-lg bg-blue-600 font-bold text-white">S</span><span className="text-sm font-black">SYSCONSA</span></div>
            <div className="hidden text-xs text-slate-500 lg:block">{session.user?.email}</div>
            <div className="ml-auto flex items-center gap-2">
              {activeView === "procesador" && <button onClick={() => { selectContributor(activeContributorId); setShowClientForm(true); }} className="flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-emerald-600/20 transition hover:bg-emerald-700">☁ Guardar en Supabase / Cliente</button>}
              <button onClick={onLogout} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">Cerrar sesión</button>
            </div>
          </div>
          <nav className="mt-3 flex gap-1 overflow-x-auto lg:hidden">
            {([
              ["procesador", "Procesador SRI"],
              ["clientes", "Clientes / CRM"],
              ["plantillas", "Plantillas"],
              ["soporte", "Soporte"],
            ] as const).map(([view, label]) => <button key={view} onClick={() => setActiveView(view)} className={`whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold ${activeView === view ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"}`}>{label}</button>)}
          </nav>
        </header>

        {activeView === "procesador" && <>
          <section className="shrink-0 border-b border-slate-200 bg-white px-4 py-3 shadow-sm sm:px-6">
            <div className="mb-2 flex justify-end lg:hidden">
              <label className="sr-only" htmlFor="mobile-contributor">Contribuyente seleccionado</label>
              <select id="mobile-contributor" value={activeContributorId} onChange={(event) => { setSriContributorId(event.target.value); setSriClientId(""); }} className="max-w-[240px] truncate rounded-lg border border-slate-300 px-2 py-1 text-xs">
                <option value="">Seleccionar contribuyente</option>{contribuyentes.map((item) => <option key={item.id} value={item.id}>{item.razon_social ?? item.ruc}</option>)}
              </select>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-3.5 text-white shadow-md">
              <div className="mb-2 flex flex-col justify-between gap-2 border-b border-slate-800 pb-2 md:flex-row md:items-center">
                <div className="min-w-0">
                  <label htmlFor="selected-contributor" className="block text-[10px] font-bold uppercase tracking-wider text-blue-400">Contribuyente seleccionado</label>
                  <select id="selected-contributor" value={activeContributorId} onChange={(event) => { setSriContributorId(event.target.value); setSriClientId(""); }} className="mt-1 block w-full max-w-2xl truncate bg-transparent text-lg font-black tracking-tight text-white outline-none">
                    <option value="" className="text-slate-900">Selecciona un contribuyente</option>
                    {contribuyentes.map((item) => <option key={item.id} value={item.id} className="text-slate-900">{item.razon_social ?? "Sin razón social"}</option>)}
                  </select>
                </div>
                <div className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-right"><p className="text-[9px] font-semibold uppercase text-slate-400">Número de RUC</p><p className="font-mono text-base font-bold tracking-wider text-amber-400">{selectedContributor?.ruc ?? "—"}</p></div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs md:grid-cols-4 xl:grid-cols-6">
                {[
                  ["Estado", selectedContributor?.estado ?? officialValue(selectedContributor, ["estadoContribuyenteRuc", "estado"])],
                  ["Régimen", selectedContributor?.regimen ?? officialValue(selectedContributor, ["regimen", "regimenTributario"])],
                  ["Tipo", selectedContributor?.tipo_contribuyente ?? officialValue(selectedContributor, ["tipoContribuyente", "tipo_contribuyente"])],
                  ["Categoría", selectedContributor?.categoria ?? officialValue(selectedContributor, ["categoria"])],
                  ["Actividad principal", selectedContributor?.actividad_principal ?? officialValue(selectedContributor, ["actividadEconomicaPrincipal", "actividadPrincipal"])],
                  ["Obligado contabilidad", selectedContributor?.obligado_contabilidad ?? officialValue(selectedContributor, ["obligadoLlevarContabilidad", "obligado_contabilidad"])],
                  ["Agente retención", selectedContributor?.agente_retencion ?? officialValue(selectedContributor, ["agenteRetencion", "agente_retencion"])],
                  ["Contribuyente especial", selectedContributor?.contribuyente_especial ?? officialValue(selectedContributor, ["contribuyenteEspecial", "contribuyente_especial"])],
                  ["Contribuyente fantasma", officialValue(selectedContributor, ["contribuyenteFantasma"])],
                  ["Transacciones inexistentes", officialValue(selectedContributor, ["transaccionesInexistente"])],
                  ["Inicio actividades", selectedContributor?.fecha_inicio_actividades ?? officialValue(selectedContributor, ["fechaInicioActividades", "informacionFechasContribuyente.fechaInicioActividades"])],
                  ["Última actualización", selectedContributor?.fecha_actualizacion ?? officialValue(selectedContributor, ["fechaActualizacion", "informacionFechasContribuyente.fechaActualizacion"])],
                  ["Cese de actividades", selectedContributor?.fecha_cese_actividades ?? officialValue(selectedContributor, ["fechaCeseActividades", "informacionFechasContribuyente.fechaCese"])],
                  ["Reinicio actividades", selectedContributor?.fecha_reinicio_actividades ?? officialValue(selectedContributor, ["fechaReinicioActividades", "informacionFechasContribuyente.fechaReinicioActividades"])],
                ].map(([label, value]) => <div key={label} title={value} className="min-w-0 rounded-lg border border-slate-800 bg-slate-800/60 p-2"><span className="block text-[9px] font-medium uppercase text-slate-400">{label}</span><span className="block truncate font-bold text-slate-200">{value}</span></div>)}
              </div>
            </div>
          </section>

          <div className="flex min-h-0 flex-1 overflow-hidden">
            <div className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-5">
              <div className="grid shrink-0 grid-cols-1 gap-4 md:grid-cols-12">
                <section className="flex flex-col justify-between overflow-hidden rounded-xl border-2 border-blue-600/30 bg-white p-4 shadow-md md:col-span-6">
                  <h2 className="mb-2 border-b border-slate-100 pb-2 text-xs font-black uppercase tracking-wider text-slate-800">▦ Desglose unificado de bases imponibles</h2>
                  <div className="my-1 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[0, 5, 8, 15].map((rate) => <div key={rate} className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-center"><p className="text-[10px] font-bold uppercase text-slate-500">Tarifa {rate}%</p><p className="mt-0.5 text-base font-black text-slate-800">{sriResult ? formatearMonto(baseAtRate(rate)) : analyzedVisibleInvoices.length ? formatearMonto(savedBaseAtRate(rate)) : "—"}</p></div>)}
                  </div>
                  <div className="mt-1 flex items-center justify-between border-t border-slate-100 pt-2"><span className="text-xs font-bold text-slate-600">Base imponible visible</span><strong className="text-lg font-black">{sriResult ? formatearMonto(salesBases) : analyzedVisibleInvoices.length ? formatearMonto(savedSalesBase) : "—"}</strong></div>
                </section>
                <section className="flex flex-col justify-between rounded-xl border border-amber-200 bg-amber-50/20 p-4 shadow-sm md:col-span-3">
                  <div><h2 className="text-xs font-bold uppercase tracking-wider text-amber-800">↗ Retenciones recibidas / aplicadas</h2><p className="mt-0.5 text-[10px] text-slate-500">Desglose por concepto</p></div>
                  <div className="mt-3 space-y-2 text-xs"><p className="flex items-center justify-between rounded border border-amber-200 bg-white p-2"><span className="font-semibold text-slate-600">Retención Renta:</span><strong className="text-sm text-amber-900">{sriResult ? formatearMonto(incomeWithholding) : analyzedVisibleInvoices.length ? formatearMonto(savedIncomeWithholding) : "—"}</strong></p><p className="flex items-center justify-between rounded border border-amber-200 bg-white p-2"><span className="font-semibold text-slate-600">Retención IVA:</span><strong className="text-sm text-amber-900">{sriResult ? formatearMonto(vatWithholding) : analyzedVisibleInvoices.length ? formatearMonto(savedVatWithholding) : "—"}</strong></p></div>
                </section>
                <section className="flex flex-col justify-between rounded-xl border border-purple-200 bg-purple-50/20 p-4 shadow-sm md:col-span-3">
                  <div><h2 className="text-xs font-bold uppercase tracking-wider text-purple-900">▤ IVA total generado</h2><p className="mt-0.5 text-[10px] text-slate-500">Monto analizado desde XML</p><p className="mt-2 text-2xl font-black text-purple-900">{sriResult ? formatearMonto(generatedVat) : analyzedVisibleInvoices.length ? formatearMonto(savedGeneratedVat) : "—"}</p></div>
                  <div className="mt-2 rounded-lg border border-purple-200 bg-purple-100/60 p-2 text-xs font-medium text-purple-900"><span className="block text-[10px] font-bold uppercase text-purple-700">Dato referencial</span>No es una liquidación tributaria</div>
                </section>
              </div>
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => setDocumentMode("purchases")} className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold ${documentMode === "purchases" ? "bg-blue-600 text-white shadow-sm" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>▣ Módulo de Compras &amp; Gastos</button>
                  <button onClick={() => setDocumentMode("issued")} className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold ${documentMode === "issued" ? "bg-blue-600 text-white shadow-sm" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>▤ Módulo de Ventas Emitidas (Facturador)</button>
                </div>
                <span className="hidden pr-2 text-xs font-semibold text-slate-500 md:inline">◈ Emisión / Recepción de comprobantes SRI</span>
              </div>

              {documentMode === "purchases" ? (
                <section className="flex min-h-[360px] flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                  <div className="flex items-center justify-between bg-slate-900 px-4 py-3 text-white">
                    <div><h2 className="text-xs font-bold uppercase tracking-wider">Comprobantes cargados (compras y notas)</h2><p className="mt-1 text-[10px] text-slate-400">{dataRefreshError || (dataUpdatedAt ? `Actualizado ${dataUpdatedAt.toLocaleTimeString("es-EC")}` : "Actualizando desde Supabase…")}</p></div>
                    <div className="flex items-center gap-3"><span className="font-mono text-xs text-slate-400">{visibleFacturas.length + visibleBorradores.length} comprobantes</span><button type="button" onClick={() => void refreshDashboardData()} disabled={refreshingData} className="rounded-lg border border-slate-700 px-3 py-1.5 text-[10px] font-bold text-white hover:bg-slate-800 disabled:opacity-50">{refreshingData ? "Actualizando…" : "Actualizar"}</button></div>
                  </div>
                  <div className="grid gap-3 border-b border-slate-200 bg-slate-50 p-3 lg:grid-cols-[1fr_auto] lg:items-end">
                    <div>
                      <p className="text-xs font-bold text-slate-800">Selecciona comprobantes para analizar</p>
                      <p className="mt-1 text-[10px] text-slate-600">Los XML seleccionados se guardan como facturas y el procesador extrae bases, impuestos, retenciones y productos. Los demás borradores se conservan.</p>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-600">
                        <label className="inline-flex items-center gap-1.5 font-semibold"><input type="checkbox" checked={allSelectableSelected} onChange={(event) => setSelectedAccessKeys((current) => event.target.checked ? [...new Set([...current, ...selectableAccessKeys])] : current.filter((key) => !selectableAccessKeys.includes(key)))} />Seleccionar comprobantes analizables</label>
                        <span>{selectedAccessKeys.length} seleccionados</span>
                        <span>{visibleFacturas.filter((invoice) => invoice.estado_analisis === "PENDIENTE_ANALISIS").length} pendientes de análisis</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="min-w-48 flex-1 text-[10px] font-semibold text-slate-600">Nombre del grupo
                        <input value={analysisBatchName} onChange={(event) => setAnalysisBatchName(event.target.value)} maxLength={200} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800" />
                      </label>
                      <button type="button" onClick={() => void analyzeSelectedDrafts()} disabled={promotingDrafts || selectedAccessKeys.every((key) => !visibleBorradores.some((draft) => draft.claveAcceso === key)) || !analysisBatchName.trim()} className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">{promotingDrafts ? "Enviando a análisis…" : `Guardar y analizar (${visibleBorradores.filter((draft) => draft.claveAcceso && selectedAccessKeys.includes(draft.claveAcceso)).length})`}</button>
                    </div>
                    {promotionError && <p role="alert" className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700 lg:col-span-2">{promotionError}</p>}
                    {promotionMessage && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800 lg:col-span-2">{promotionMessage}</p>}
                  </div>
                  {selectedAnalyzedInvoices.length > 0 && <div className="border-b border-blue-100 bg-blue-50/70 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-xs font-black text-blue-950">Asesoría referencial de la selección analizada</h3><p className="mt-1 text-[10px] text-blue-800">{selectedAnalyzedInvoices.length} comprobante(s) procesados. Revisa el detalle por factura antes de tomar decisiones.</p></div><span className="rounded-full bg-blue-100 px-3 py-1 text-[10px] font-bold text-blue-900">No es declaración tributaria</span></div>
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
                      {[["Base imponible", selectedAdvice.base], ["IVA", selectedAdvice.iva], ["Retención renta", selectedAdvice.retencionRenta], ["Retención IVA", selectedAdvice.retencionIva], ["Importe total", selectedAdvice.total]].map(([label, amount]) => <div key={label} className="rounded-lg border border-blue-100 bg-white p-2"><p className="text-[9px] font-semibold uppercase text-slate-500">{label}</p><p className="mt-1 text-xs font-black text-slate-900">{formatearMonto(Number(amount))}</p></div>)}
                    </div>
                  </div>}
                  <div className="flex-1 overflow-auto">
                    <table className="w-full min-w-[850px] border-collapse text-left text-xs">
                      <thead className="sticky top-0 bg-slate-100 text-[10px] font-bold uppercase text-slate-600"><tr><th className="p-3 text-center">Sel.</th><th className="p-3 text-center">Estado</th><th className="p-3">Fecha / registro</th><th className="p-3">Número / clave</th><th className="p-3">Tipo</th><th className="p-3">Emisor / razón social</th><th className="p-3">Extracción</th><th className="p-3">Análisis / datos</th></tr></thead>
                      <tbody className="divide-y divide-slate-200">
                        {visibleFacturas.map((factura) => {
                          const accessKey = factura.clave_acceso;
                          const taxes = factura.facturas_impuestos ?? [];
                          return <tr key={`saved-${factura.id}`} className="transition hover:bg-slate-50">
                            <td className="p-3 text-center"><input aria-label={`Seleccionar factura ${accessKey ?? factura.id}`} type="checkbox" disabled={!accessKey} checked={Boolean(accessKey && selectedAccessKeys.includes(accessKey))} onChange={(event) => accessKey && toggleInvoiceSelection(accessKey, event.target.checked)} /></td>
                            <td className="p-3 text-center"><span className={`rounded px-2 py-0.5 text-[10px] font-bold ${factura.estado_analisis === "ANALIZADO" ? "bg-emerald-100 text-emerald-800" : factura.estado_analisis === "ERROR_PARSEO" ? "bg-rose-100 text-rose-800" : "bg-blue-100 text-blue-800"}`}>{factura.estado_analisis ?? "GUARDADA"}</span></td>
                            <td className="p-3 font-mono text-slate-600">{factura.fecha_emision ? formatearFecha(factura.fecha_emision) : formatearFecha(factura.guardado_en)}</td>
                            <td className="p-3 font-mono text-slate-700">{accessKey ?? "—"}</td>
                            <td className="p-3">{factura.tipo_comprobante ?? tipoComprobanteDesdeClave(accessKey)}</td>
                            <td className="p-3"><span className="font-bold text-slate-800">{factura.razon_social ?? factura.nombre_guardado ?? "—"}</span><span className="block text-[10px] text-slate-500">{factura.ruc_emisor ?? factura.contribuyente_ruc ?? ""}</span></td>
                            <td className="p-3">{factura.estado_extraccion ?? "—"}</td>
                            <td className="p-3">
                              <span>{factura.motivo_fallo ?? factura.estado_analisis ?? "Pendiente"}</span>
                              {factura.estado_analisis === "ANALIZADO" && <details className="mt-1 min-w-56">
                                <summary className="cursor-pointer font-bold text-blue-700">Ver bases, impuestos y productos</summary>
                                <div className="mt-2 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
                                  <p className="text-[10px] font-semibold text-slate-700">Bases e impuestos por tarifa</p>
                                  {taxes.length ? taxes.map((tax) => <p key={`${factura.id}-${tax.tarifa}`} className="flex justify-between gap-3 text-[10px] text-slate-700"><span>Base {tax.tarifa}%: {formatearMonto(tax.base_imponible)}</span><strong>Impuesto: {formatearMonto(tax.valor)}</strong></p>) : <p className="text-[10px] text-slate-500">El análisis no registró impuestos desglosados.</p>}
                                  <p className="text-[10px] text-slate-700">Retención renta: {formatearMonto(obtenerTotalesFactura(factura)?.retencion_renta ?? 0)} · IVA: {formatearMonto(obtenerTotalesFactura(factura)?.retencion_iva ?? 0)} · Total: {formatearMonto(obtenerTotalesFactura(factura)?.importe_total ?? 0)}</p>
                                  <p className="text-[10px] font-bold text-slate-700">Productos / conceptos</p>
                                  {factura.facturas_detalle?.length ? <ul className="space-y-1 text-[10px] text-slate-700">{factura.facturas_detalle.map((item, index) => <li key={`${factura.id}-detail-${index}`} className="border-t border-slate-200 pt-1">{item.descripcion ?? "Sin descripción"} · Cant. {item.cantidad ?? "—"} · Unit. {item.precio_unitario == null ? "—" : formatearMonto(item.precio_unitario)} · Subtotal {item.subtotal == null ? "—" : formatearMonto(item.subtotal)}</li>)}</ul> : <p className="text-[10px] text-slate-500">El análisis no registró productos.</p>}
                                  {factura.xml_parseado && <details><summary className="cursor-pointer text-[10px] font-bold text-slate-600">Ver estructura completa del comprobante</summary><pre className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-900 p-2 text-[9px] text-slate-100">{JSON.stringify(factura.xml_parseado, null, 2)}</pre></details>}
                                </div>
                              </details>}
                            </td>
                          </tr>;
                        })}
                        {visibleBorradores.map((borrador) => {
                          const accessKey = borrador.claveAcceso;
                          const canAnalyze = Boolean(accessKey && borrador.xmlRecibido && !borrador.motivoFallo);
                          return <tr key={`draft-${borrador.id}`} className="bg-amber-50/40 transition hover:bg-amber-50">
                            <td className="p-3 text-center"><input aria-label={`Seleccionar borrador ${accessKey ?? borrador.id}`} type="checkbox" disabled={!canAnalyze} checked={Boolean(accessKey && selectedAccessKeys.includes(accessKey))} onChange={(event) => accessKey && toggleInvoiceSelection(accessKey, event.target.checked)} /></td>
                            <td className="p-3 text-center"><span className={`rounded px-2 py-0.5 text-[10px] font-bold ${borrador.motivoFallo ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"}`}>{borrador.motivoFallo ? "ERROR" : "BORRADOR"}</span></td>
                            <td className="p-3 font-mono text-slate-600">{borrador.fecha ?? "—"}</td>
                            <td className="p-3 font-mono text-slate-700">{accessKey ?? "—"}</td>
                            <td className="p-3">{tipoComprobanteDesdeClave(accessKey)}</td>
                            <td className="p-3"><span className="font-bold text-slate-800">{borrador.razonSocial ?? "Emisor no identificado"}</span><span className="block text-[10px] text-slate-500">{borrador.ruc ?? "RUC no disponible"}</span></td>
                            <td className="p-3">{borrador.motivoFallo ? "Error al extraer" : borrador.xmlRecibido ? "XML recibido" : "Pendiente de descarga"}</td>
                            <td className="p-3">{borrador.motivoFallo ?? (borrador.xmlRecibido ? "Listo para enviar a análisis" : "Pendiente de XML")}</td>
                          </tr>;
                        })}
                      </tbody>
                    </table>
                    {visibleFacturas.length + visibleBorradores.length === 0 && <p className="p-8 text-center text-xs text-slate-500">Todavía no hay comprobantes importados para este contribuyente.</p>}
                  </div>
                </section>
              ) : (
                <section className="flex flex-col gap-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  {sriResult ? <div className="flex flex-col gap-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3">
                      <div className="flex items-center gap-3"><span className="size-3 rounded-full bg-emerald-500" /><div><p className="text-xs font-bold text-blue-900">Consulta temporal al Facturador SRI</p><p className="text-[10px] text-blue-700">Datos consultados y guardados en Supabase · {sriResult.period_start} — {sriResult.period_end}</p></div></div>
                      <button onClick={() => setSriResult(null)} className="text-xs font-bold text-blue-700 hover:underline">Nueva consulta</button>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                      <div><h2 className="text-xs font-black uppercase text-slate-700">Consolidado de ventas emitidas</h2><p className="text-[10px] text-slate-500">{sriResult.invoices.length} documentos en la página obtenida; el SRI puede tener más páginas.</p></div>
                      <div className="text-right"><p className="text-[10px] font-bold uppercase text-slate-500">Total visible</p><p className="font-mono text-xl font-black text-emerald-700">{formatearMonto(sriResult.sales_total)}</p></div>
                    </div>
                    <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900">{sriResult.pagination_complete ? "Consulta completa." : `Consulta parcial. ${sriResult.pagination_note} No usar como total definitivo de impuestos.`}</p>
                    {Object.keys(sriResult.monthly_totals).length > 0 && <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{Object.entries(sriResult.monthly_totals).map(([month, amount]) => <article key={month} className="rounded-lg border border-slate-200 bg-slate-50 p-3"><p className="text-[10px] font-bold uppercase text-slate-500">{month}</p><p className="mt-1 font-mono text-sm font-black">{formatearMonto(amount)}</p></article>)}</div>}
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                        <thead className="bg-slate-100 text-[10px] font-bold uppercase text-slate-600"><tr><th className="p-3">Fecha</th><th className="p-3">Número</th><th className="p-3">Tipo</th><th className="p-3">Cliente / receptor</th><th className="p-3 text-right">Total</th><th className="p-3">XML</th></tr></thead>
                        <tbody className="divide-y divide-slate-200">{sriResult.invoices.map((invoice) => <tr key={`${invoice.access_key}-${invoice.number}`} className="hover:bg-slate-50"><td className="p-3 font-mono">{invoice.date}</td><td className="p-3 font-mono">{invoice.number}</td><td className="p-3">{invoice.document_type}</td><td className="p-3"><span className="font-bold">{invoice.name}</span><span className="block text-[10px] text-slate-500">{invoice.identification}</span></td><td className="p-3 text-right font-mono font-bold">{invoice.total}</td><td className="p-3">{invoice.download_error ? <span className="text-rose-700">{invoice.download_error}</span> : <span className="text-emerald-700">Analizado y guardado</span>}</td></tr>)}</tbody>
                      </table>
                      {sriResult.invoices.length === 0 && <p className="p-6 text-center text-xs text-slate-500">El SRI no devolvió comprobantes para el periodo consultado.</p>}
                    </div>
                  </div> : <div className="mx-auto my-2 w-full max-w-xl space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 text-white shadow-xl sm:p-7">
                    <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-blue-600 text-2xl shadow-lg shadow-blue-500/30">⌑</div>
                    <div className="text-center"><h2 className="text-lg font-black">Consulta de ventas — Facturador SRI</h2><p className="mt-1 text-xs text-slate-400">Las credenciales solo se usan para esta solicitud y no se guardan.</p></div>
                    <form onSubmit={submitSriConsultation} className="space-y-3">
                      <label className="block text-[10px] font-bold uppercase text-slate-400">Usuario del Facturador
                        <input required autoComplete="off" value={sriUsername} onChange={(event) => setSriUsername(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white outline-none focus:ring-2 focus:ring-blue-500" />
                      </label>
                      <label className="block text-[10px] font-bold uppercase text-slate-400">Clave del Facturador
                        <input required type="password" autoComplete="new-password" value={sriPassword} onChange={(event) => setSriPassword(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white outline-none focus:ring-2 focus:ring-blue-500" />
                      </label>
                      <label className="block text-[10px] font-bold uppercase text-slate-400">Cliente vinculado (opcional)
                        <select value={sriClientId} onChange={(event) => setSriClientId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white" disabled={!activeContributorId}>
                          <option value="">Sin cliente asociado</option>{selectedContributorClients.map((cliente) => <option key={cliente.id} value={cliente.id}>{cliente.ruc ?? "Sin RUC"} — {cliente.razon_social}</option>)}
                        </select>
                      </label>
                      <div><p className="mb-1 text-[10px] font-bold uppercase text-slate-400">Periodo de consulta</p><div className="grid grid-cols-4 gap-1 rounded-lg border border-slate-700 bg-slate-800 p-1">
                        {([["month", "Mensual"], ["semester", "Semestral"], ["year_to_date", "Anual"], ["custom", "Rango"]] as const).map(([period, label]) => <button key={period} type="button" onClick={() => setSriPeriod(period)} className={`rounded-md px-2 py-2 text-[10px] font-bold ${sriPeriod === period ? "bg-white text-blue-700 shadow" : "text-slate-300 hover:bg-slate-700"}`}>{label}</button>)}
                      </div></div>
                      {(sriPeriod === "month" || sriPeriod === "semester") && <div className="grid grid-cols-2 gap-3">
                        <label className="block text-[10px] font-bold uppercase text-slate-400">Año<input type="number" min="2000" max="2100" required value={sriYear} onChange={(event) => setSriYear(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white" /></label>
                        {sriPeriod === "month" ? <label className="block text-[10px] font-bold uppercase text-slate-400">Mes<select value={sriMonth} onChange={(event) => setSriMonth(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white">{Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>{new Intl.DateTimeFormat("es-EC", { month: "long" }).format(new Date(2024, index, 1))}</option>)}</select></label> : <label className="block text-[10px] font-bold uppercase text-slate-400">Semestre<select value={sriSemester} onChange={(event) => setSriSemester(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white"><option value="1">Enero — Junio</option><option value="2">Julio — Diciembre</option></select></label>}
                      </div>}
                      {sriPeriod === "custom" && <div className="grid grid-cols-2 gap-3"><label className="block text-[10px] font-bold uppercase text-slate-400">Desde<input required type="date" max={maxConsultationDate} value={sriStartDate} onChange={(event) => setSriStartDate(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 px-2 py-2 text-xs text-white" /></label><label className="block text-[10px] font-bold uppercase text-slate-400">Hasta (máximo ayer)<input required type="date" max={maxConsultationDate} value={sriEndDate} onChange={(event) => setSriEndDate(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 px-2 py-2 text-xs text-white" /></label></div>}
                      {sriPeriod === "year_to_date" && <p className="rounded-lg bg-slate-800 p-2 text-[10px] text-slate-300">Año fiscal actual · hasta ayer ({maxConsultationDate})</p>}
                      {sriError && <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-950/50 p-2 text-xs text-rose-200">{sriError}</p>}
                      <button disabled={sriLoading || !activeContributorId} className="w-full rounded-xl bg-blue-600 py-2.5 text-xs font-bold text-white shadow-lg shadow-blue-600/30 transition hover:bg-blue-700 disabled:opacity-50">{sriLoading ? "Consultando y guardando XML..." : "Acceder al Facturador y cargar ventas"}</button>
                    </form>
                    {sriHistoryError && <p role="alert" className="text-xs text-rose-300">{sriHistoryError}</p>}
                  </div>}
                  {sriHistory.length > 0 && <div className="border-t border-slate-200 pt-4"><h3 className="text-xs font-bold text-slate-700">Historial de consultas</h3><div className="mt-2 max-h-48 overflow-auto"><table className="w-full min-w-[580px] text-left text-[10px]"><thead className="sticky top-0 bg-slate-100 uppercase text-slate-500"><tr><th className="p-2">Periodo</th><th className="p-2">Modalidad</th><th className="p-2">Estado</th><th className="p-2">XML</th><th className="p-2 text-right">Ventas visibles</th></tr></thead><tbody className="divide-y divide-slate-200">{sriHistory.map((consulta) => <tr key={consulta.id}><td className="p-2">{consulta.periodo_inicio} — {consulta.periodo_fin}</td><td className="p-2">{consulta.modalidad}</td><td className="p-2">{consulta.estado}{consulta.mensaje_error && <span className="block text-rose-700">{consulta.mensaje_error}</span>}</td><td className="p-2">{consulta.comprobantes_count}</td><td className="p-2 text-right">{formatearMonto(consulta.total_ventas)}</td></tr>)}</tbody></table></div></div>}
                </section>
              )}
            </div>

            <aside className="hidden w-[300px] shrink-0 flex-col gap-3 overflow-y-auto border-l border-slate-200 bg-white p-3 xl:flex">
              <section className="rounded-xl bg-slate-900 p-4 text-white shadow-lg">
                <h2 className="border-b border-slate-700 pb-2 text-xs font-black uppercase tracking-wider">▤ Resumen de auditoría</h2>
                <div className="mt-3 rounded-xl border border-blue-500/30 bg-blue-950/60 p-3">
                  <p className="text-[9px] font-bold uppercase text-blue-300">Total ventas visibles <span className="float-right rounded bg-blue-500/20 px-1.5">{sriResult ? (sriPeriod === "month" ? "MENSUAL" : sriPeriod === "semester" ? "SEMESTRAL" : "ANUAL") : "PENDIENTE"}</span></p>
                  <p className="mt-3 flex items-end justify-between text-xs font-bold">Total ventas:<strong className="font-mono text-xl text-emerald-400">{sriResult ? formatearMonto(sriResult.sales_total) : "—"}</strong></p>
                </div>
              </section>
              <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                <h3 className="border-b border-slate-100 pb-2 text-[10px] font-bold uppercase text-slate-400">Comparativo del periodo</h3>
                <dl className="mt-2 space-y-2 text-xs"><div className="flex justify-between"><dt className="text-slate-600">Base compras:</dt><dd className="font-bold">{facturas.some((factura) => factura.estado_analisis === "ANALIZADO") ? "Análisis disponible en comprobantes" : "Sin análisis cargado"}</dd></div><div className="flex justify-between"><dt className="text-slate-600">Base ventas:</dt><dd className="font-bold">{sriResult ? formatearMonto(salesBases) : "—"}</dd></div><div className="flex justify-between"><dt className="text-slate-600">Retención IVA:</dt><dd className="font-bold text-amber-700">{sriResult ? formatearMonto(vatWithholding) : "—"}</dd></div></dl>
                <p className="mt-3 rounded bg-slate-50 p-2 text-[9px] leading-4 text-slate-500">La comparación completa requiere importar y analizar las compras del mismo periodo. Ventas visibles no equivale a una declaración.</p>
              </section>
              <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                <h3 className="border-b border-slate-100 pb-2 text-[10px] font-bold uppercase text-slate-400">Detalle consolidado visible</h3>
                <dl className="mt-2 space-y-1.5 text-xs">{[15, 8, 5, 0].map((rate) => <div key={rate} className="flex justify-between"><dt className="text-slate-600">Base {rate}%:</dt><dd className="font-bold">{sriResult ? formatearMonto(baseAtRate(rate)) : "—"}</dd></div>)}<div className="flex justify-between border-t border-slate-100 pt-1"><dt className="text-slate-600">IVA analizado:</dt><dd className="font-bold text-purple-700">{sriResult ? formatearMonto(generatedVat) : "—"}</dd></div></dl>
                <div className="mt-3 space-y-1.5 rounded-lg border border-amber-100 bg-amber-50/50 p-2"><p className="text-[10px] font-bold uppercase text-amber-800">Retenciones SRI</p><p className="flex justify-between text-xs"><span>Renta:</span><strong className="text-amber-700">{sriResult ? formatearMonto(incomeWithholding) : "—"}</strong></p><p className="flex justify-between text-xs"><span>IVA:</span><strong className="text-amber-700">{sriResult ? formatearMonto(vatWithholding) : "—"}</strong></p></div>
                <div className="mt-3 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-100 p-3 text-sm font-black"><span>Total visible:</span><span className="text-blue-600">{sriResult ? formatearMonto(sriResult.sales_total) : "—"}</span></div>
              </section>
            </aside>
          </div>
        </>}

        {activeView === "clientes" && <section className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-black text-slate-800">Gestión de Clientes &amp; Contabilidad</h1><p className="mt-1 text-xs text-slate-500">Clientes, datos de contacto y fechas límite configuradas</p></div><button onClick={() => { setSelectedContributorId(""); setClientRuc(""); setClientName(""); setClientEmail(""); setClientPhone(""); setDeadlineDay(""); setClientNotes(""); setShowClientForm(true); }} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700">＋ Agregar cliente</button></div>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full min-w-[900px] text-left text-xs">
              <thead className="bg-slate-900 text-[10px] uppercase tracking-wider text-white"><tr><th className="p-3">Cliente / Razón Social</th><th className="p-3">RUC</th><th className="p-3">Contacto</th><th className="p-3 text-center">Día límite</th><th className="p-3">Alertas</th><th className="p-3 text-center">Estado</th><th className="p-3 text-center">Acciones</th></tr></thead>
              <tbody className="divide-y divide-slate-200">{clientes.map((cliente) => <tr key={cliente.id} className="hover:bg-slate-50"><td className="p-3"><p className="font-bold text-slate-800">{cliente.razon_social}</p><p className="mt-1 text-[10px] text-slate-500">{cliente.notas ?? "—"}</p></td><td className="p-3 font-mono">{cliente.ruc ?? "—"}</td><td className="p-3"><p>{cliente.correo ?? "Sin correo"}</p><p className="mt-1 text-slate-500">{cliente.telefono ?? "Sin teléfono"}</p></td><td className="p-3 text-center">{cliente.dia_limite_declaracion ? `Día ${cliente.dia_limite_declaracion}` : "Sin configurar"}</td><td className="p-3">{cliente.dia_limite_declaracion ? "Fecha habitual registrada" : "Configura el día límite del cliente"}</td><td className="p-3 text-center"><span className={`rounded px-2 py-1 text-[10px] font-bold ${cliente.activo ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{cliente.activo ? "ACTIVO" : "INACTIVO"}</span></td><td className="p-3"><div className="flex justify-center gap-2"><button onClick={() => editarCliente(cliente)} className="rounded bg-blue-50 px-2 py-1 font-bold text-blue-700 hover:bg-blue-100">Editar</button><button onClick={() => notificarCliente(cliente, "email")} disabled={!cliente.correo} title={cliente.correo ? "Preparar correo de recordatorio" : "Registra un correo para habilitar esta acción"} className="rounded bg-slate-100 px-2 py-1 font-bold text-slate-600 hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-40">Email</button><button onClick={() => notificarCliente(cliente, "whatsapp")} disabled={!cliente.telefono} title={cliente.telefono ? "Abrir WhatsApp con recordatorio" : "Registra un teléfono para habilitar esta acción"} className="rounded bg-emerald-50 px-2 py-1 font-bold text-emerald-700 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-40">WhatsApp</button></div></td></tr>)}</tbody>
            </table>
            {clientes.length === 0 && <p className="p-8 text-center text-xs text-slate-500">No hay clientes guardados. Puedes agregar uno manualmente o vincular un contribuyente oficial.</p>}
          </div>
        </section>}

        {activeView === "plantillas" && <section className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <h1 className="text-xl font-black text-slate-800">Plantilla de Notificación WhatsApp</h1>
          <p className="mt-1 text-xs text-slate-500">Personaliza el mensaje y ábrelo con el cliente seleccionado. La plantilla se mantiene en esta vista durante la sesión.</p>
          <div className="mt-5 max-w-2xl space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <textarea aria-label="Plantilla de notificación" value={messageTemplate} onChange={(event) => setMessageTemplate(event.target.value)} maxLength={1000} rows={5} className="w-full rounded-lg border border-slate-300 p-3 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500" />
            <p className="text-[10px] text-slate-500">Campos disponibles: {"{nombre}"}, {"{ruc}"}, {"{dia_limite}"}.</p>
            <label className="block text-xs font-semibold">Cliente
              <select value={sriClientId} onChange={(event) => setSriClientId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"><option value="">Selecciona cliente</option>{clientes.map((cliente) => <option key={cliente.id} value={cliente.id}>{cliente.razon_social}</option>)}</select>
            </label>
            {clientes.find((cliente) => cliente.id === sriClientId) && <div className="flex flex-wrap gap-2"><button type="button" disabled={!clientes.find((cliente) => cliente.id === sriClientId)?.telefono} onClick={() => { const recipient = clientes.find((cliente) => cliente.id === sriClientId); if (recipient) notificarCliente(recipient, "whatsapp"); }} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-40">Abrir WhatsApp</button><button type="button" disabled={!clientes.find((cliente) => cliente.id === sriClientId)?.correo} onClick={() => { const recipient = clientes.find((cliente) => cliente.id === sriClientId); if (recipient) notificarCliente(recipient, "email"); }} className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-40">Preparar correo</button></div>}
          </div>
        </section>}

        {activeView === "soporte" && <section className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <h1 className="text-xl font-black text-slate-800">Soporte Técnico Sysconsa</h1>
          <div className="mt-5 max-w-xl space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs text-slate-600">Estado de la aplicación y servicios conectados.</p>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900"><p className="font-bold">Cuenta autenticada</p><p className="mt-1">{session.user?.email ?? session.user.id}</p></div>
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-xs text-blue-900"><p className="font-bold">Datos y servicios</p><p className="mt-1">Supabase conectado. El servicio de consulta del Facturador requiere su URL configurada para iniciar consultas.</p></div>
            <p className="text-[10px] text-slate-500">Las consultas del Facturador pueden estar parciales mientras no se haya implementado la paginación de resultados del SRI.</p>
          </div>
        </section>}

        {showClientForm && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowClientForm(false); }}>
          <form onSubmit={submitClient} className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div><h2 className="text-sm font-black text-slate-800">{selectedContributorId ? "Datos de contacto del cliente" : "Agregar cliente"}</h2><p className="mt-1 text-xs text-slate-500">Los campos del contribuyente se guardarán en tu cuenta de Supabase.</p></div>
            <label className="block text-xs font-bold text-slate-600">Contribuyente oficial (opcional)
              <select value={selectedContributorId} onChange={(event) => selectContributor(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal">
                <option value="">Registrar datos manualmente</option>{contribuyentes.map((item) => <option key={item.id} value={item.id}>{item.ruc} — {item.razon_social ?? "Sin razón social"}</option>)}
              </select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-bold text-slate-600">RUC / identificación<input value={clientRuc} onChange={(event) => setClientRuc(event.target.value)} required pattern="[0-9]{10,13}" title="Ingresa una identificación de 10 a 13 dígitos" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
              <label className="block text-xs font-bold text-slate-600">Nombre / razón social<input value={clientName} onChange={(event) => setClientName(event.target.value)} required maxLength={200} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
              <label className="block text-xs font-bold text-slate-600">Correo electrónico<input value={clientEmail} onChange={(event) => setClientEmail(event.target.value)} type="email" maxLength={254} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
              <label className="block text-xs font-bold text-slate-600">Teléfono / WhatsApp<input value={clientPhone} onChange={(event) => setClientPhone(event.target.value)} type="tel" maxLength={30} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
            </div>
            <label className="block text-xs font-bold text-slate-600">Día límite habitual de declaración<input value={deadlineDay} onChange={(event) => setDeadlineDay(event.target.value)} type="number" min="1" max="31" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
            <label className="block text-xs font-bold text-slate-600">Notas de seguimiento<textarea value={clientNotes} onChange={(event) => setClientNotes(event.target.value)} maxLength={2000} rows={3} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
            {clientError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{clientError}</p>}
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3"><button type="button" onClick={() => { setShowClientForm(false); setClientError(""); }} className="rounded-lg bg-slate-100 px-4 py-2 text-xs font-bold text-slate-600">Cancelar</button><button disabled={savingClient} className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{savingClient ? "Guardando..." : "Guardar cliente"}</button></div>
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
  if (!Number.isFinite(amount)) return "—";
  return new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" }).format(amount);
}
