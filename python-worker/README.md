# SRI consultation API

This isolated FastAPI service validates the caller's Supabase access token against `/auth/v1/user`, checks ownership of the selected contributor/client, then logs in to SRI. It reads the visible invoice dates and totals, calculates the requested-period summaries, and persists only the consultation totals through Supabase PostgREST using the caller's token and RLS. It does not download or store XML or invoice-level details. SRI username/password, cookies, and JSF ViewState remain only in memory for the request and are never persisted or logged.

There are two separate environment templates in this folder:

- `.env.example` is for the consultation API described here. Copy it to `.env` and fill in the API settings. It does not need a service-role key.
- `.env.worker.example` is only for the separate background worker in `worker.py`. It requires a service-role key; never use that key for the API or add it to Railway's API variables.

Git ignores local `.env` files. Keep real credentials in `.env` locally or in Railway's Variables; do not commit them.

Apply the `supabase/migrations/20260927170000_clientes_y_consultas_facturador.sql` migration before enabling this endpoint. Install the Python worker requirements and configure `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `CORS_ALLOWED_ORIGINS` (comma-separated exact origins). The consultation API does not use a Supabase service-role key. Set `NEXT_PUBLIC_FACTURADOR_API_URL` in the frontend environment to the deployed HTTPS service URL. Start it locally from the repository root:

```powershell
python -m pip install -r python-worker\requirements.txt
python -m uvicorn service:app --app-dir python-worker --host 127.0.0.1 --port 8000
```

Call `POST /api/sri/invoices/search` with `Authorization: Bearer <Supabase access token>` and JSON such as:

```json
{
  "username": "SRI username",
  "password": "SRI password",
  "contribuyente_id": "optional UUID of the caller-owned contributor in Supabase",
  "cliente_id": "optional UUID of a caller-owned client record",
  "period": "month",
  "year": 2026,
  "month": 9
}
```

`contribuyente_id` and `cliente_id` may both be omitted when the selected RUC
belongs to a draft owned by the caller. The API verifies that draft using the
caller's Supabase token before consulting the SRI. When a client or contributor
ID is provided, the API also verifies ownership and that its stored RUC matches
`username`.

To test Railway's outbound connection to the public SRI login page without
submitting credentials or creating a consultation, call
`POST /api/sri/diagnostics/connectivity` with the same valid Supabase bearer
token and no request body. The response contains only reachability, HTTP status,
content type, whether a JSF ViewState was found, elapsed time, or the network
exception type; it never returns the SRI page content.

To test a real SRI login without searching for or persisting invoices, call
`POST /api/sri/diagnostics/login` with the same valid Supabase bearer token and
a JSON body containing `username` and `password`. It requests the login page,
submits the JSF login form, and requests the SRI home page; the response only
contains the home-page status, content type, final path, and whether a login
form was returned. SRI credentials, cookies, and page content are not returned
or persisted by this diagnostic route.

To run the same login-only check using headless Chromium instead of HTTPX, call
`POST /api/sri/diagnostics/login/playwright` with the same bearer token and JSON
body. This experimental diagnostic launches Chromium, fills and submits the SRI
login form, and waits for the authenticated home page. It still exits through
the Railway service's network; using a browser does not change its public IP or
network route. It does not search for invoices or persist SRI credentials,
cookies, or page content. Chromium increases the service image and memory use.

To test invoice retrieval with that browser session without persisting any
results, call `POST /api/sri/diagnostics/query/playwright` with the same bearer
token, SRI credentials, and period fields used by the consultation request.
It returns only the visible-page invoice count, visible sales totals, and
whether more pages appear to be available. It does not return invoice or
customer details, download XML, or save a consultation. `pagination_complete`
is always `false`; the totals are diagnostic and may cover only the currently
visible page. For example, the current year to date can be requested with:

```json
{
  "username": "SRI username",
  "password": "SRI password",
  "period": "year_to_date",
  "year": 2026
}
```

Supported periods are `month`, `semester`, `year_to_date`, and `custom` (`start_date`/`end_date` use ISO `YYYY-MM-DD`). Current/in-progress Ecuador calendar periods end yesterday; completed past periods use their full calendar boundaries. `year_to_date` is limited to the current Ecuador calendar year. The API splits each requested range into calendar months and queries each month in the same authenticated SRI browser session. It currently filters `FACTURA` only and the response always sets `pagination_complete` to `false`: only the visible first page of each month is supported, and other document types and SRI pagination have not been established. The API reads only the visible dates and totals; it does not request XML files or persist invoice-level records.

Successful requests persist the consultation, visible invoice count, and visible-page total, and return `consulta_id`, `visible_invoice_count`, `sales_total`, `monthly_totals`, an empty `invoices` list, `pagination_complete`, and `pagination_note`. Consultations are marked `parcial` until page traversal is implemented. Failed SRI logins are recorded as failed consultations without saving credentials. A visible-page total is not a complete tax report and must not be treated as a final tax calculation.

The production `POST /api/sri/invoices/search` consultation uses one authenticated Playwright browser session, then queries the requested period month by month and returns the per-month totals for the frontend's monthly, semester, and annual summaries. It persists only the consultation totals and does not download XML. Each month remains limited to its visible first page; browser automation does not make SRI pagination complete.

Run the isolated protocol/date tests with:

```powershell
python -m unittest discover -s python-worker -p "test_*.py"
```

## Deploy with Railway

Create a Railway service from this repository and set its **Root Directory** to `python-worker`. Railway detects the Dockerfile and `railway.toml` there; the configuration probes `/health`, and Railway provides the `PORT` variable automatically. Add these service variables in Railway:

- `SUPABASE_URL`: Supabase project URL.
- `SUPABASE_ANON_KEY`: Supabase publishable/anon key (not the service-role key).
- `CORS_ALLOWED_ORIGINS`: exact frontend origins, comma-separated, for example `http://localhost:3000,https://your-frontend.example`.

After Railway deploys, use its public HTTPS domain in the frontend environment as `NEXT_PUBLIC_FACTURADOR_API_URL`, with no `/api/...` suffix. Restart/redeploy the frontend after changing that variable. The service health-check endpoint is `/health`.

## Build and run with Docker

Run these commands from the repository root. Supply API environment variables through your deployment platform or a local, uncommitted env file; do not bake secrets into the image.

```powershell
Copy-Item python-worker\.env.example python-worker\.env
# Edit python-worker\.env and fill in your API settings.
docker build -t sysconsa-facturador-api -f python-worker\Dockerfile python-worker
docker run --rm -p 8000:8000 --env-file python-worker\.env sysconsa-facturador-api
```

For a VPS, use the same image and Dockerfile. Configure the three API environment variables, publish the service behind HTTPS, and set `CORS_ALLOWED_ORIGINS` to the actual frontend origin.

## Run locally without Docker

Set `NEXT_PUBLIC_FACTURADOR_API_URL=http://127.0.0.1:8000` in the frontend `.env.local`, then restart the Next.js dev server. Configure the API's three variables above and start it from the repository root:

```powershell
python -m pip install -r python-worker\requirements.txt
python -m uvicorn service:app --app-dir python-worker --host 127.0.0.1 --port 8000
```
