"use client";

import { FormEvent, useEffect, useState } from "react";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

type Session = { access_token: string; user: { email?: string } };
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
    { headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${token}` } },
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

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [contribuyentes, setContribuyentes] = useState<Contribuyente[]>([]);
  const [facturas, setFacturas] = useState<Factura[]>([]);
  const [borradores, setBorradores] = useState<Borrador[]>([]);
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
      Promise.all([cargarContribuyentes(parsed.access_token), cargarFacturas(parsed.access_token), cargarBorradores(parsed.access_token)]).then(([loadedContribuyentes, loadedFacturas, loadedBorradores]) => {
        setContribuyentes(loadedContribuyentes);
        setFacturas(loadedFacturas);
        setBorradores(loadedBorradores);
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
      const [loadedContribuyentes, loadedFacturas, loadedBorradores] = await Promise.all([
        cargarContribuyentes(nuevaSesion.access_token),
        cargarFacturas(nuevaSesion.access_token),
        cargarBorradores(nuevaSesion.access_token),
      ]);
      setContribuyentes(loadedContribuyentes);
      setFacturas(loadedFacturas);
      setBorradores(loadedBorradores);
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
  }

  if (session) {
    return <Dashboard session={session} contribuyentes={contribuyentes} facturas={facturas} borradores={borradores} onLogout={cerrarSesion} />;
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

function Dashboard({ session, contribuyentes, facturas, borradores, onLogout }: { session: Session; contribuyentes: Contribuyente[]; facturas: Factura[]; borradores: Borrador[]; onLogout: () => void }) {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white px-6 py-5 lg:px-10"><div className="mx-auto flex max-w-7xl items-center justify-between"><div className="flex items-center gap-3"><div className="flex size-10 items-center justify-center rounded-xl bg-blue-700 font-black text-white">S</div><div><p className="font-bold">Sysconsa</p><p className="text-xs text-slate-500">Panel tributario</p></div></div><div className="flex items-center gap-4"><span className="hidden text-sm text-slate-500 sm:block">{session.user?.email}</span><button onClick={onLogout} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold hover:bg-slate-50">Cerrar sesión</button></div></div></header>
      <div className="mx-auto max-w-7xl space-y-8 px-6 py-8 lg:px-10"><div><p className="text-sm font-semibold text-blue-700">Resumen general</p><h1 className="mt-1 text-3xl font-black">Tus contribuyentes</h1></div>
        <div className="grid gap-4 md:grid-cols-4"><Metric label="Contribuyentes" value={String(contribuyentes.length)} detail="Consultados oficialmente" /><Metric label="Facturas" value={String(facturas.length)} detail="Guardadas en Supabase" /><Metric label="Borradores" value={String(borradores.length)} detail="Pendientes de guardar" /><Metric label="Estado" value={contribuyentes.every((item) => item.estado === "ACTIVO") ? "Activo" : "Revisar"} detail="Según datos del SRI" /></div>
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="border-b border-slate-100 px-6 py-5"><h2 className="font-bold">Contribuyentes registrados</h2><p className="mt-1 text-sm text-slate-500">Facturas y retenciones se relacionan mediante contribuyente_id.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-6 py-3">Contribuyente</th><th className="px-6 py-3">RUC</th><th className="px-6 py-3">Régimen</th><th className="px-6 py-3">Actividad</th><th className="px-6 py-3">Estado</th></tr></thead><tbody className="divide-y divide-slate-100">{contribuyentes.map((item) => <tr key={item.id}><td className="px-6 py-4 font-semibold">{item.razon_social ?? "Sin razón social"}</td><td className="px-6 py-4 font-mono text-xs">{item.ruc}</td><td className="px-6 py-4">{item.regimen ?? "—"}</td><td className="max-w-xs px-6 py-4 text-slate-500">{item.actividad_principal ?? "—"}</td><td className="px-6 py-4"><span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">{item.estado ?? "—"}</span></td></tr>)}</tbody></table>{contribuyentes.length === 0 && <p className="p-10 text-center text-sm text-slate-500">Aún no hay contribuyentes registrados.</p>}</div></section>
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

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">{label}</p><p className="mt-3 text-3xl font-black">{value}</p><p className="mt-1 text-xs text-slate-500">{detail}</p></article>;
}
