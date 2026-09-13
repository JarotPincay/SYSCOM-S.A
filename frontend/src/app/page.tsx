const clientes = [
  { identificacion: "1315121903001", comprobantes: 7, estado: "Analizado" },
  { identificacion: "1315121903", comprobantes: 22, estado: "Analizado" },
];

const metricas = [
  { label: "Clientes activos", value: "2", detail: "Identificaciones detectadas" },
  { label: "Comprobantes", value: "29", detail: "Listos para consultar" },
  { label: "Análisis", value: "100%", detail: "Procesamiento completado" },
];

function Icon({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex size-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
      {children}
    </span>
  );
}

export default function Home() {
  return (
    <main className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-slate-200 bg-white px-5 py-7 lg:block">
        <div className="flex items-center gap-3 px-2">
          <div className="flex size-10 items-center justify-center rounded-xl bg-blue-700 text-lg font-bold text-white">
            S
          </div>
          <div>
            <p className="font-semibold tracking-tight text-slate-900">Sysconsa</p>
            <p className="text-xs text-slate-500">Panel tributario</p>
          </div>
        </div>

        <nav className="mt-12 space-y-2 text-sm">
          <a className="flex items-center gap-3 rounded-xl bg-blue-50 px-3 py-2.5 font-semibold text-blue-700" href="#">
            <Icon>⌂</Icon>
            Resumen
          </a>
          <a className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-slate-600 hover:bg-slate-50" href="#clientes">
            <Icon>◎</Icon>
            Clientes
          </a>
          <a className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-slate-600 hover:bg-slate-50" href="#comprobantes">
            <Icon>▤</Icon>
            Comprobantes
          </a>
        </nav>

        <div className="absolute bottom-7 left-5 right-5 rounded-2xl bg-slate-900 p-4 text-white">
          <p className="text-xs font-semibold text-blue-300">Próximamente</p>
          <p className="mt-2 text-sm leading-5 text-slate-200">Filtros por periodo y reportes descargables.</p>
        </div>
      </aside>

      <section className="lg:ml-64">
        <header className="border-b border-slate-200 bg-white px-6 py-5 sm:px-10">
          <div className="mx-auto flex max-w-7xl items-center justify-between">
            <div>
              <p className="text-sm font-medium text-blue-700">Resumen general</p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">Buenos días</h1>
            </div>
            <div className="flex items-center gap-3">
              <span className="hidden text-right sm:block">
                <span className="block text-sm font-semibold text-slate-800">Contador</span>
                <span className="block text-xs text-slate-500">Sesión activa</span>
              </span>
              <div className="flex size-10 items-center justify-center rounded-full bg-blue-100 font-semibold text-blue-700">C</div>
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-7xl space-y-8 px-6 py-8 sm:px-10">
          <div className="grid gap-4 md:grid-cols-3">
            {metricas.map((metrica) => (
              <article key={metrica.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm text-slate-500">{metrica.label}</p>
                <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">{metrica.value}</p>
                <p className="mt-1 text-xs text-slate-500">{metrica.detail}</p>
              </article>
            ))}
          </div>

          <section id="clientes" className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col gap-2 border-b border-slate-100 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-semibold text-slate-900">Clientes identificados</h2>
                <p className="mt-1 text-sm text-slate-500">Agrupados por identificación detectada en el XML.</p>
              </div>
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">Sincronizado</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-6 py-3 font-semibold">Identificación</th>
                    <th className="px-6 py-3 font-semibold">Comprobantes</th>
                    <th className="px-6 py-3 font-semibold">Estado</th>
                    <th className="px-6 py-3 font-semibold">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {clientes.map((cliente) => (
                    <tr key={cliente.identificacion} className="text-slate-700">
                      <td className="px-6 py-4 font-mono text-xs font-semibold text-slate-900">{cliente.identificacion}</td>
                      <td className="px-6 py-4">{cliente.comprobantes}</td>
                      <td className="px-6 py-4"><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">{cliente.estado}</span></td>
                      <td className="px-6 py-4"><button className="font-semibold text-blue-700 hover:text-blue-900">Ver detalle</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section id="comprobantes" className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
            <p className="text-sm font-semibold text-slate-700">Conexión con Supabase preparada para el siguiente paso</p>
            <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-500">
              Esta primera pantalla valida la estructura visual. A continuación conectaremos autenticación y datos reales sin exponer claves privadas.
            </p>
          </section>
        </div>
      </section>
    </main>
  );
}
