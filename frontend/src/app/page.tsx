"use client";

import { FormEvent, useEffect, useState } from "react";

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
  datos_oficiales: Record<string, unknown> | null;
};
type Factura = {
  id: string;
  clave_acceso: string | null;
  nombre_guardado: string | null;
  tipo_comprobante: string | null;
  estado_extraccion: string | null;
  estado_analisis: string | null;
  guardado_en: string | null;
  contribuyente_id: string | null;
};

type Borrador = {
  id: string;
  claveAcceso: string | null;
  ruc: string | null;
  razonSocial: string | null;
  fecha: string | null;
  contribuyenteRuc: string | null;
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
  total: string;
  download_error: string | null;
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
    `${supabaseUrl}/rest/v1/contribuyentes?select=id,ruc,razon_social,estado,regimen,actividad_principal,obligado_contabilidad,datos_oficiales&order=actualizado_en.desc`,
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
    };
  });
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

async function cargarFacturas(token: string): Promise<Factura[]> {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/facturas_sri?select=id,clave_acceso,nombre_guardado,tipo_comprobante,estado_extraccion,estado_analisis,guardado_en,contribuyente_id&order=guardado_en.desc`,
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

  useEffect(() => {
    const saved = window.localStorage.getItem("sysconsa_session");
    if (!saved) return;

    try {
      const parsed = JSON.parse(saved) as Session;
      Promise.resolve().then(() => setSession(parsed));
      Promise.all([cargarContribuyentes(parsed.access_token), cargarFacturas(parsed.access_token), cargarBorradores(parsed.access_token), cargarClientes(parsed.access_token)]).then(([loadedContribuyentes, loadedFacturas, loadedBorradores, loadedClientes]) => {
        setContribuyentes(loadedContribuyentes);
        setFacturas(loadedFacturas);
        setBorradores(loadedBorradores);
        setClientes(loadedClientes);
      }).catch(() => {
        window.localStorage.removeItem("sysconsa_session");
        setSession(null);
      });
    } catch {
      window.localStorage.removeItem("sysconsa_session");
    }
  }, []);

  async function iniciarSesion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const nuevaSesion = await supabaseAuth(email.trim(), password);
      window.localStorage.setItem("sysconsa_session", JSON.stringify(nuevaSesion));
      setSession(nuevaSesion);
      const [loadedContribuyentes, loadedFacturas, loadedBorradores, loadedClientes] = await Promise.all([
        cargarContribuyentes(nuevaSesion.access_token),
        cargarFacturas(nuevaSesion.access_token),
        cargarBorradores(nuevaSesion.access_token),
        cargarClientes(nuevaSesion.access_token),
      ]);
      setContribuyentes(loadedContribuyentes);
      setFacturas(loadedFacturas);
      setBorradores(loadedBorradores);
      setClientes(loadedClientes);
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
    return <Dashboard session={session} contribuyentes={contribuyentes} facturas={facturas} borradores={borradores} clientes={clientes} onLogout={cerrarSesion} onClientSaved={(cliente) => setClientes((current) => [...current.filter((item) => item.id !== cliente.id), cliente])} />;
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

function Dashboard({ session, contribuyentes, facturas, borradores, clientes, onLogout, onClientSaved }: { session: Session; contribuyentes: Contribuyente[]; facturas: Factura[]; borradores: Borrador[]; clientes: Cliente[]; onLogout: () => void; onClientSaved: (cliente: Cliente) => void }) {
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

  async function submitSriConsultation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSriLoading(true);
    setSriError("");
    setSriHistoryError("");
    setSriResult(null);
    try {
      const apiUrl = (process.env.NEXT_PUBLIC_FACTURADOR_API_URL ?? "").trim().replace(/\/$/, "");
      if (!apiUrl) throw new Error("Configura NEXT_PUBLIC_FACTURADOR_API_URL para habilitar el Facturador.");
      if (!sriContributorId) throw new Error("Selecciona el contribuyente que se consultará.");
      const payload: Record<string, string> = {
        username: sriUsername.trim(),
        password: sriPassword,
        contribuyente_id: sriContributorId,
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

  const maxConsultationDate = ayerEcuadorISO();
  const selectedContributorClients = clientes.filter(
    (cliente) => cliente.contribuyente_id === sriContributorId,
  );

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white px-6 py-5 lg:px-10"><div className="mx-auto flex max-w-7xl items-center justify-between"><div className="flex items-center gap-3"><div className="flex size-10 items-center justify-center rounded-xl bg-blue-700 font-black text-white">S</div><div><p className="font-bold">Sysconsa</p><p className="text-xs text-slate-500">Panel tributario</p></div></div><div className="flex items-center gap-4"><span className="hidden text-sm text-slate-500 sm:block">{session.user?.email}</span><button onClick={onLogout} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold hover:bg-slate-50">Cerrar sesión</button></div></div></header>
      <div className="mx-auto max-w-7xl space-y-8 px-6 py-8 lg:px-10"><div><p className="text-sm font-semibold text-blue-700">Resumen general</p><h1 className="mt-1 text-3xl font-black">Tus contribuyentes</h1></div>
        <div className="grid gap-4 md:grid-cols-4"><Metric label="Contribuyentes" value={String(contribuyentes.length)} detail="Consultados oficialmente" /><Metric label="Facturas" value={String(facturas.length)} detail="Guardadas en Supabase" /><Metric label="Borradores" value={String(borradores.length)} detail="Pendientes de guardar" /><Metric label="Estado" value={contribuyentes.every((item) => item.estado === "ACTIVO") ? "Activo" : "Revisar"} detail="Según datos del SRI" /></div>
        <section className="overflow-hidden rounded-2xl border border-blue-200 bg-white shadow-sm">
          <div className="border-b border-blue-100 bg-blue-50 px-6 py-5">
            <h2 className="font-bold text-blue-950">Consultar Facturador del SRI</h2>
            <p className="mt-1 text-sm text-blue-800">Las credenciales del SRI se usan solo durante esta consulta y se borran del formulario al terminar. Nunca se guardan. Esta versión consulta facturas de la primera página; no incluye otros tipos de comprobante ni páginas adicionales.</p>
          </div>
          <form onSubmit={submitSriConsultation} className="grid gap-4 p-6 md:grid-cols-2 xl:grid-cols-3">
            <label className="text-sm font-semibold">Contribuyente
              <select required value={sriContributorId} onChange={(event) => { setSriContributorId(event.target.value); setSriClientId(""); }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                <option value="">Selecciona un contribuyente</option>
                {contribuyentes.map((item) => <option key={item.id} value={item.id}>{item.ruc} — {item.razon_social ?? "Sin razón social"}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold">Cliente asociado (opcional)
              <select value={sriClientId} onChange={(event) => setSriClientId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2" disabled={!sriContributorId}>
                <option value="">Sin cliente asociado</option>
                {selectedContributorClients.map((cliente) => <option key={cliente.id} value={cliente.id}>{cliente.ruc ?? "Sin RUC"} — {cliente.razon_social}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold">Usuario del Facturador
              <input required autoComplete="off" value={sriUsername} onChange={(event) => setSriUsername(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="text-sm font-semibold">Clave del Facturador
              <input required type="password" autoComplete="new-password" value={sriPassword} onChange={(event) => setSriPassword(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="text-sm font-semibold">Periodo
              <select value={sriPeriod} onChange={(event) => setSriPeriod(event.target.value as typeof sriPeriod)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                <option value="month">Mensual</option>
                <option value="semester">Semestral</option>
                <option value="year_to_date">Anual (año actual)</option>
                <option value="custom">Rango personalizado</option>
              </select>
            </label>
            {(sriPeriod === "month" || sriPeriod === "semester") && (
              <label className="text-sm font-semibold">Año
                <input type="number" min="2000" max="2100" required value={sriYear} onChange={(event) => setSriYear(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
            )}
            {sriPeriod === "month" && (
              <label className="text-sm font-semibold">Mes
                <select value={sriMonth} onChange={(event) => setSriMonth(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  {Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>{new Intl.DateTimeFormat("es-EC", { month: "long" }).format(new Date(2024, index, 1))}</option>)}
                </select>
              </label>
            )}
            {sriPeriod === "semester" && (
              <label className="text-sm font-semibold">Semestre
                <select value={sriSemester} onChange={(event) => setSriSemester(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"><option value="1">Primer semestre</option><option value="2">Segundo semestre</option></select>
              </label>
            )}
            {sriPeriod === "custom" && <>
              <label className="text-sm font-semibold">Desde
                <input required type="date" max={maxConsultationDate} value={sriStartDate} onChange={(event) => setSriStartDate(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="text-sm font-semibold">Hasta (máximo ayer)
                <input required type="date" max={maxConsultationDate} value={sriEndDate} onChange={(event) => setSriEndDate(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
            </>}
            {sriError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 md:col-span-2 xl:col-span-3">{sriError}</p>}
            <div className="flex items-end md:col-span-2 xl:col-span-3">
              <button disabled={sriLoading || contribuyentes.length === 0} className="rounded-lg bg-blue-700 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{sriLoading ? "Consultando y guardando comprobantes..." : "Iniciar consulta"}</button>
            </div>
          </form>
          {sriResult && <div className="border-t border-slate-100 p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div><h3 className="font-bold">Resultado guardado</h3><p className="mt-1 text-sm text-slate-500">{sriResult.period_start} al {sriResult.period_end} · {sriResult.invoices.length} comprobantes de la página consultada</p></div>
              <div className="text-right"><p className="text-sm text-slate-500">Ventas visibles</p><p className="text-2xl font-black">{formatearMonto(sriResult.sales_total)}</p></div>
            </div>
            <p role="status" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              {sriResult.pagination_complete ? "Consulta completa." : "Consulta parcial: " + sriResult.pagination_note + " No usar como total definitivo de impuestos."}
            </p>
            {Object.keys(sriResult.monthly_totals).length > 1 && <div className="mt-4 flex flex-wrap gap-2">{Object.entries(sriResult.monthly_totals).map(([month, amount]) => <span key={month} className="rounded-lg bg-slate-100 px-3 py-2 text-sm">{month}: <strong>{formatearMonto(amount)}</strong></span>)}</div>}
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Fecha</th><th className="px-4 py-3">Tipo</th><th className="px-4 py-3">Comprobante</th><th className="px-4 py-3">Receptor</th><th className="px-4 py-3">Total</th><th className="px-4 py-3">XML</th></tr></thead>
                <tbody className="divide-y divide-slate-100">{sriResult.invoices.map((invoice) => <tr key={invoice.number}><td className="px-4 py-3">{invoice.date}</td><td className="px-4 py-3">{invoice.document_type}</td><td className="px-4 py-3 font-mono text-xs">{invoice.number}</td><td className="px-4 py-3">{invoice.name}<br /><span className="text-xs text-slate-500">{invoice.identification}</span></td><td className="px-4 py-3">{invoice.total}</td><td className="px-4 py-3">{invoice.download_error ? <span className="text-red-700">{invoice.download_error}</span> : <span className="text-emerald-700">Analizado y guardado</span>}</td></tr>)}</tbody>
              </table>
              {sriResult.invoices.length === 0 && <p className="p-6 text-center text-sm text-slate-500">El SRI no devolvió comprobantes visibles para ese periodo.</p>}
            </div>
          </div>}
          <div className="border-t border-slate-100 px-6 py-5">
            <h3 className="font-bold">Historial de consultas</h3>
            {sriHistoryError && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{sriHistoryError}</p>}
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Periodo</th><th className="px-4 py-3">Modalidad</th><th className="px-4 py-3">Estado</th><th className="px-4 py-3">XML guardados</th><th className="px-4 py-3">Ventas visibles</th><th className="px-4 py-3">Consultado</th></tr></thead>
                <tbody className="divide-y divide-slate-100">{sriHistory.map((consulta) => <tr key={consulta.id}><td className="px-4 py-3">{consulta.periodo_inicio} — {consulta.periodo_fin}</td><td className="px-4 py-3">{consulta.modalidad}</td><td className="px-4 py-3">{consulta.estado}{consulta.mensaje_error && <span className="block text-xs text-red-700">{consulta.mensaje_error}</span>}</td><td className="px-4 py-3">{consulta.comprobantes_count}</td><td className="px-4 py-3">{formatearMonto(consulta.total_ventas)}</td><td className="px-4 py-3">{formatearFecha(consulta.consultado_en)}</td></tr>)}</tbody>
              </table>
              {sriHistory.length === 0 && !sriHistoryError && <p className="p-4 text-sm text-slate-500">Todavía no hay consultas guardadas.</p>}
            </div>
          </div>
        </section>
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-6 py-5">
            <div><h2 className="font-bold">Contribuyentes registrados</h2><p className="mt-1 text-sm text-slate-500">Datos oficiales del SRI; puedes guardarlos como clientes para seguimiento.</p></div>
            <button onClick={() => setShowClientForm((visible) => !visible)} className="shrink-0 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700">Guardar cliente</button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-6 py-3">Contribuyente</th><th className="px-6 py-3">RUC</th><th className="px-6 py-3">Régimen</th><th className="px-6 py-3">Actividad</th><th className="px-6 py-3">Estado</th><th className="px-6 py-3">Cliente</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{contribuyentes.map((item) => <tr key={item.id}><td className="px-6 py-4 font-semibold">{item.razon_social ?? "Sin razón social"}</td><td className="px-6 py-4 font-mono text-xs">{item.ruc}</td><td className="px-6 py-4">{item.regimen ?? "—"}</td><td className="max-w-xs px-6 py-4 text-slate-500">{item.actividad_principal ?? "—"}</td><td className="px-6 py-4">{item.estado ?? "—"}</td><td className="px-6 py-4">{clientes.some((cliente) => cliente.contribuyente_id === item.id) ? <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">Guardado</span> : <button onClick={() => { selectContributor(item.id); setShowClientForm(true); }} className="font-semibold text-blue-700 hover:underline">Guardar como cliente</button>}</td></tr>)}</tbody>
            </table>
            {contribuyentes.length === 0 && <p className="p-10 text-center text-sm text-slate-500">Aún no hay contribuyentes registrados.</p>}
          </div>
          {showClientForm && (
            <form onSubmit={submitClient} className="grid gap-4 border-t border-slate-100 bg-slate-50 p-6 md:grid-cols-2">
              <label className="text-sm font-semibold md:col-span-2">Contribuyente oficial (opcional)
                <select value={selectedContributorId} onChange={(event) => selectContributor(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="">Registrar datos manualmente</option>
                  {contribuyentes.map((item) => <option key={item.id} value={item.id}>{item.ruc} — {item.razon_social ?? "Sin razón social"}</option>)}
                </select>
              </label>
              <label className="text-sm font-semibold">RUC / identificación
                <input value={clientRuc} onChange={(event) => setClientRuc(event.target.value)} required pattern="[0-9]{10,13}" title="Ingresa una identificación de 10 a 13 dígitos" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="text-sm font-semibold">Nombre / razón social
                <input value={clientName} onChange={(event) => setClientName(event.target.value)} required maxLength={200} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="text-sm font-semibold">Correo de contacto
                <input value={clientEmail} onChange={(event) => setClientEmail(event.target.value)} type="email" maxLength={254} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="text-sm font-semibold">Teléfono / WhatsApp
                <input value={clientPhone} onChange={(event) => setClientPhone(event.target.value)} type="tel" maxLength={30} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="text-sm font-semibold">Día límite habitual de declaración
                <input value={deadlineDay} onChange={(event) => setDeadlineDay(event.target.value)} type="number" min="1" max="31" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="text-sm font-semibold md:col-span-2">Notas de seguimiento
                <textarea value={clientNotes} onChange={(event) => setClientNotes(event.target.value)} maxLength={2000} rows={3} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              {clientError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 md:col-span-2">{clientError}</p>}
              <div className="flex justify-end gap-3 md:col-span-2">
                <button type="button" onClick={() => { setShowClientForm(false); setClientError(""); }} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold">Cancelar</button>
                <button disabled={savingClient} className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-bold text-white disabled:opacity-50">{savingClient ? "Guardando..." : "Guardar cliente"}</button>
              </div>
            </form>
          )}
        </section>
        <section className="overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-sm">
          <div className="border-b border-emerald-100 bg-emerald-50 px-6 py-5"><h2 className="font-bold text-emerald-950">Clientes y seguimiento</h2><p className="mt-1 text-sm text-emerald-800">La contabilidad guardada se conserva en las facturas vinculadas al contribuyente oficial.</p></div>
          <div className="grid gap-4 p-5 md:grid-cols-2">{clientes.map((cliente) => {
            const contributor = contribuyentes.find((item) => item.id === cliente.contribuyente_id);
            const invoiceCount = contributor ? facturas.filter((factura) => factura.contribuyente_id === contributor.id).length : 0;
            return <article key={cliente.id} className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-start justify-between gap-3"><div><h3 className="font-bold">{cliente.razon_social}</h3><p className="font-mono text-xs text-slate-500">{cliente.ruc ?? "Sin RUC"}</p></div><span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">{invoiceCount} comprobantes</span></div>
              <div className="mt-3 space-y-1 text-sm text-slate-600"><p>{cliente.correo || "Sin correo"} · {cliente.telefono || "Sin teléfono"}</p><p>{cliente.dia_limite_declaracion ? "Día habitual de declaración: " + cliente.dia_limite_declaracion : "Día de declaración no configurado"}</p>{cliente.notas && <p className="mt-2 whitespace-pre-wrap text-slate-500">{cliente.notas}</p>}</div>
            </article>;
          })}{clientes.length === 0 && <p className="p-5 text-sm text-slate-500 md:col-span-2">Aún no guardas clientes. Puedes guardar un contribuyente oficial o ingresar sus datos manualmente.</p>}</div>
        </section>
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="border-b border-slate-100 px-6 py-5"><h2 className="font-bold">Facturas guardadas</h2><p className="mt-1 text-sm text-slate-500">Comprobantes asociados a tu cuenta y a sus contribuyentes.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-6 py-3">Comprobante</th><th className="px-6 py-3">Clave de acceso</th><th className="px-6 py-3">Extracción</th><th className="px-6 py-3">Análisis</th><th className="px-6 py-3">Fecha</th></tr></thead><tbody className="divide-y divide-slate-100">{facturas.map((factura) => <tr key={factura.id}><td className="px-6 py-4 font-semibold">{factura.nombre_guardado ?? factura.tipo_comprobante ?? "Factura"}</td><td className="px-6 py-4 font-mono text-xs">{factura.clave_acceso ?? "—"}</td><td className="px-6 py-4">{factura.estado_extraccion ?? "—"}</td><td className="px-6 py-4">{factura.estado_analisis ?? "—"}</td><td className="px-6 py-4 text-slate-500">{formatearFecha(factura.guardado_en)}</td></tr>)}</tbody></table>{facturas.length === 0 && <p className="p-10 text-center text-sm text-slate-500">No hay facturas definitivas guardadas todavía.</p>}</div></section>
        <section className="overflow-hidden rounded-2xl border border-amber-200 bg-white shadow-sm">
          <div className="border-b border-amber-100 bg-amber-50 px-6 py-5">
            <h2 className="font-bold text-amber-950">Facturas en borradores</h2>
            <p className="mt-1 text-sm text-amber-800">Comprobantes extraídos que todavía no se han guardado como definitivos.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-6 py-3">Comprobante</th><th className="px-6 py-3">Clave de acceso</th><th className="px-6 py-3">RUC</th><th className="px-6 py-3">Fecha</th><th className="px-6 py-3">Estado</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{borradores.map((borrador) => <tr key={borrador.id}><td className="px-6 py-4 font-semibold">{borrador.razonSocial ?? "Comprobante extraído"}</td><td className="px-6 py-4 font-mono text-xs">{borrador.claveAcceso ?? "—"}</td><td className="px-6 py-4">{borrador.contribuyenteRuc ?? borrador.ruc ?? "—"}</td><td className="px-6 py-4 text-slate-500">{borrador.fecha ?? "—"}</td><td className="px-6 py-4"><span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700">{borrador.motivoFallo ? "Con error" : "Pendiente"}</span></td></tr>)}</tbody>
            </table>
            {borradores.length === 0 && <p className="p-10 text-center text-sm text-slate-500">No hay comprobantes en borradores.</p>}
          </div>
        </section>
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

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">{label}</p><p className="mt-3 text-3xl font-black">{value}</p><p className="mt-1 text-xs text-slate-500">{detail}</p></article>;
}
