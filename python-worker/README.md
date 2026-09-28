# SRI consultation API

This isolated FastAPI service validates the caller's Supabase access token against `/auth/v1/user`, checks ownership of the selected contributor/client, then logs in to SRI. It downloads visible XML files sequentially, analyzes them with `parser.py`, and persists the consultation, invoice fields, parsed analysis, and original XML through Supabase PostgREST using the caller's token and RLS. SRI username/password, cookies, and JSF ViewState remain only in memory for the request and are never persisted or logged.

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
  "contribuyente_id": "UUID of the caller-owned contributor in Supabase",
  "cliente_id": "optional UUID of a caller-owned client linked to that contributor",
  "period": "month",
  "year": 2026,
  "month": 9
}
```

Supported periods are `month`, `semester`, `year_to_date`, and `custom` (`start_date`/`end_date` use ISO `YYYY-MM-DD`). Current/in-progress Ecuador calendar periods end yesterday; completed past periods use their full calendar boundaries. `year_to_date` is limited to the current Ecuador calendar year. The SRI query currently filters `FACTURA` only and the response always sets `pagination_complete` to `false`: only the visible first page is supported, and other document types and SRI pagination have not been established. Each visible invoice is downloaded sequentially using its observed row action and parsed by `parser.py`.

Successful requests persist the original XML and parsed information, associate saved invoices with the consultation, and return `consulta_id`, visible-page `sales_total`, `monthly_totals`, invoice rows, `pagination_complete`, and `pagination_note`. Consultations are marked `parcial` until page traversal is implemented. Failed SRI logins are recorded as failed consultations without saving credentials. A visible-page total is not a complete tax report and must not be treated as a final tax calculation.

Run the isolated protocol/date tests with:

```powershell
python -m unittest discover -s python-worker -p "test_*.py"
```
