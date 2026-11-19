# Sysconsa · Extractor SRI

## Arquitectura

```
Extensión Chrome (login + extracción)
        │  XML autorizado desde el portal SRI
        ▼
Edge Function: ingest-xml        → bandeja temporal Supabase (máximo 7 días)
        │
        │  usuario selecciona comprobantes para seguimiento contable
        ▼
Edge Function: guardar-definitivo → crea contribuyente/facturas solo para seleccionados
        │
        ▼
Worker Python (worker.py)         → ÚNICA fuente de verdad del parseo tributario
        │  XML → JSON dinámico (parser.py, sin XPath fijo)
        ▼
facturas_totales / facturas_detalle / xml_parseado (ANALIZADO)
        │
        ▼
Frontend muestra XML temporales y el análisis guardado
```

Piezas de control de acceso:
- `perfiles.es_superadmin` — define quién puede administrar suscripciones.
- `suscripciones` — define si un usuario puede escribir en `facturas_sri` (RLS).
- `logs_actividad` — auditoría de guardados y de cambios de suscripción.

La identificación del cliente se almacena como `cliente_identificacion`, porque
puede ser una cédula de 10 dígitos o un RUC de 13 dígitos. En facturas se toma
`identificacionComprador`; en retenciones, `identificacionSujetoRetenido`.

El analizador reconoce facturas, notas de crédito y débito, liquidaciones de
compra y comprobantes de retención. Las retenciones del XML se leen desde sus
nodos `<retencion>` y se muestran en el comparativo según el periodo: IVA en
periodos mensuales/semestrales y renta en el anual, sin estimar impuesto a la
renta. Las notas de crédito y débito se presentan como ajustes de IVA en el
comparativo, no en el desglose unificado ni en el detalle consolidado. El
desglose de tarifas conserva las categorías existentes (0%, 5%, 8% y 15%).
El comparativo solo estima IVA a pagar o crédito cuando dispone del desglose
completo del IVA de ventas; la consulta automatizada actual del Facturador solo
lee fechas y totales visibles, no descarga XML ni obtiene ese desglose, por lo
que no presenta un resultado neto incompleto. Las respuestas de autorización
SRI con XML dentro de CDATA se normalizan antes de guardar y analizar el
comprobante.

## Orden de despliegue

### 1. Base de datos

```bash
# Desde el SQL editor de Supabase, o con la CLI:
supabase db push
```

La migración `20261110120000_clientes_tipo_declaracion.sql` agrega el tipo de
declaración mensual, semestral o anual a la gestión de clientes y es necesaria
para guardar clientes desde el formulario actualizado.

La migración `20261110150000_clientes_historial_contable.sql` vincula compras y
consultas del Facturador al cliente, conserva los totales mensuales de ventas y
archiva los clientes sin borrar su historial. Es necesaria para estas funciones
de gestión contable. El Facturador almacena resúmenes por periodo; no guarda
cada factura de venta individual.

La migración `20261110160000_reiniciar_contabilidad_cliente.sql` agrega una
operación autenticada y transaccional para iniciar una contabilidad nueva:
elimina las compras y ventas históricas de ese cliente, sin borrar su ficha ni
sus declaraciones. La migración `20261115140000_resumenes_compras_cliente.sql`
agrega resúmenes mensuales de compras y actualiza esa operación para que también
los elimine al iniciar una contabilidad nueva. Aplícala antes de usar estas
funciones desde el dashboard.

La migración `20260928000000_temporales_sri_siete_dias.sql` configura la
limpieza horaria de comprobantes temporales con más de 7 días. Los comprobantes
seleccionados para seguimiento no se eliminan con esa limpieza.

Después crea tu primer superadmin (reemplaza el UUID por el de tu usuario ya
registrado en Supabase Auth):

```sql
insert into perfiles (id, es_superadmin, nombre_completo)
values ('<uuid-del-usuario>', true, 'Tu nombre')
on conflict (id) do update set es_superadmin = true;
```

Y actívate tú mismo una suscripción de prueba:

```sql
insert into suscripciones (usuario_id, estado, plan, fecha_inicio, fecha_fin)
values ('<uuid-del-usuario>', 'activa', 'prueba', now(), now() + interval '30 days');
```

### 2. Edge Functions

```bash
cd supabase
supabase functions deploy ingest-xml
supabase functions deploy guardar-definitivo
supabase functions deploy actualizar-borrador
supabase functions deploy admin-actualizar-suscripcion
```

No necesitas configurar `SUPABASE_SERVICE_ROLE_KEY` manualmente: Supabase la
inyecta automáticamente como variable de entorno en cada función desplegada.

### 3. Worker de Python

```bash
cd python-worker
python -m venv venv
source venv/bin/activate  # o venv\Scripts\activate en Windows
pip install -r requirements.txt
cp .env.worker.example .env   # plantilla solo para el worker; completa tus credenciales localmente
export $(cat .env | xargs)  # o usa python-dotenv si prefieres
python worker.py
```

Déjalo corriendo (como servicio systemd, contenedor, o proceso en un VPS).
Cada `WORKER_INTERVALO_SEGUNDOS` revisa si hay facturas `PENDIENTE_ANALISIS`
y las procesa.

### 4. Extensión de Chrome

1. Edita `extension/background.js` y reemplaza `TU_ANON_KEY` por tu clave
   anon pública de Supabase (Project Settings → API).
2. Ve a `chrome://extensions`, activa "Modo desarrollador", y "Cargar
   descomprimida" apuntando a la carpeta `extension/`.
3. Abre el popup, inicia sesión con el mismo usuario que activaste en el
   paso 1.
4. Usa **Abrir panel Sysconsa** para abrir el frontend local en
   `http://localhost:3000`. Si la web no tiene una sesión iniciada, ingresa
   allí con tu cuenta; la extensión y la web mantienen sesiones separadas.
5. Ve a `srienlinea.sri.gob.ec`, navega a la tabla de comprobantes, y
   presiona "Extraer comprobantes".

El panel vuelve a consultar los comprobantes de Supabase cada 15 segundos
mientras está visible y al recuperar el foco. Muestra temporalmente todos los
comprobantes extraídos con sus importes del XML. Usa las casillas y **Guardar
selección para seguimiento** para conservar permanentemente solo los documentos
que requieren seguimiento contable. Esos comprobantes crean/actualizan su
contribuyente y pasan al worker Python; los no seleccionados se eliminan
automáticamente después de 7 días.

Al desplegar esta política en un proyecto existente, aplica primero las
migraciones y actualiza las funciones:

```bash
supabase db push
supabase functions deploy ingest-xml
supabase functions deploy guardar-definitivo
```

Si se modifica la función de guardado, despliega su versión actualizada:

```bash
supabase functions deploy guardar-definitivo
```

El análisis requiere que `python-worker/worker.py` esté desplegado y ejecutándose
contra el mismo proyecto Supabase.

Al guardar una ficha de cliente desde el dashboard, los comprobantes recientes
de ese RUC con XML y fecha válidos se agrupan y guardan como resúmenes mensuales
en `resumenes_compras_cliente`. En la misma transacción, esos comprobantes se
retiran del borrador temporal; no se guardan facturas individuales en
`facturas_sri`. Los comprobantes sin XML o fecha válida quedan fuera del resumen.
Para comprobantes nuevos de un cliente existente, selecciónalos y usa
**Guardar resumen**. Este flujo requiere aplicar la migración
`20261115140000_resumenes_compras_cliente.sql` y desplegar el frontend actualizado.
Las facturas individuales que ya estaban archivadas se conservan.

## Prueba de extremo a extremo

1. Extrae unos pocos comprobantes desde el portal del SRI (con la extensión).
2. Verifica en Supabase que `borradores_analisis` tiene una fila por
   `cliente_identificacion`, con varios `items` en `datos`, y que la columna
   coincide con `datos->'items'->0->>'clienteIdentificacion'`.
3. Desde tu frontend (o con `curl`/Postman usando tu JWT), llama a
   `guardar-definitivo` con un `nombre`:
   ```bash
   curl -X POST https://<proyecto>.supabase.co/functions/v1/guardar-definitivo \
     -H "Authorization: Bearer <tu_access_token>" \
     -H "apikey: <tu_anon_key>" \
     -H "Content-Type: application/json" \
     -d '{"nombre": "Enero 2026"}'
   ```
4. Verifica que `facturas_sri` tiene las filas nuevas con
   `estado_analisis = PENDIENTE_ANALISIS` y que `borradores_analisis` quedó
   vacío para ese usuario.
5. Con el worker corriendo, en unos segundos debe cambiar a `ANALIZADO`, y
   `facturas_totales`/`facturas_detalle` deben poblarse.
6. Revisa `logs_actividad`: debe haber entradas `INGESTA_LOTE_TEMPORAL` y
   `GUARDAR_FACTURA`.

## Pendiente (siguiente iteración)

- Frontend que consuma `facturas_sri` + `facturas_totales` + `facturas_detalle`,
  y que llame a `guardar-definitivo` / `actualizar-borrador`.
- Integración de pagos (Stripe u otro) que dispare
  `admin-actualizar-suscripcion` automáticamente vía webhook, en vez de manual.
- Endpoint para que el superadmin liste suscripciones y logs desde un panel.
