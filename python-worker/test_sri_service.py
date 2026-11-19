import logging
import os
import unittest
from datetime import date
from decimal import Decimal
from uuid import UUID
from urllib.parse import parse_qs
from unittest.mock import patch

import httpx
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

import service
import sri_browser
from service import ConsultationRequest, resolve_period
from sri_client import SRIClientError, SRIInvoiceClient
from sri_browser import (
    _aggregate_visible_rows,
    _find_total_column,
    consult_sri_sales_totals_with_browser,
    diagnose_sri_login_with_browser,
)


LOGIN_HTML = """
<html><form id="loginForm">
  <input type="hidden" name="javax.faces.ViewState" value="initial-state">
  <button id="loginForm:j_idt23" name="loginForm:j_idt23">Ingresar</button>
</form></html>
"""
LOGIN_RESPONSE = """
<partial-response>
  <redirect url="/portal-facturadorsri-internet/pages/inicio.html"/>
</partial-response>
"""
CONSULTATION_HTML = """
<html><form><input type="hidden" name="javax.faces.ViewState" value="consultation-state"></form></html>
"""
TABLE_RESPONSE = """
<partial-response><changes>
  <update id="form:tabView:dataTableComprobantes"><![CDATA[
    <table><thead><tr>
      <th>Fecha</th><th>Tipo</th><th>Numero</th><th>Identificacion</th>
      <th>Nombre</th><th>Clave</th><th>Total</th>
    </tr></thead><tbody><tr>
      <td>27/09/2026</td><td>FACTURA</td><td>001-001-000000001</td>
      <td>1790000000001</td><td>Cliente S.A.</td><td>access-key</td><td>12.50</td>
      <td><button name="form:tabView:dataTableComprobantes:0:j_idt64"
        value="form:tabView:dataTableComprobantes:0:j_idt64">XML</button></td>
    </tr></tbody></table>
  ]]></update>
  <update id="javax.faces.ViewState">search-state</update>
</changes></partial-response>
"""
INVOICE_XML = """<?xml version="1.0"?><factura><importeTotal>12.50</importeTotal></factura>"""


class PeriodTests(unittest.TestCase):
    def test_current_month_ends_yesterday_in_ecuador(self):
        request = ConsultationRequest(
            username="user",
            password="secret",
            period="month",
        )
        self.assertEqual(
            resolve_period(request, date(2026, 9, 27)),
            (date(2026, 9, 1), date(2026, 9, 26)),
        )

    def test_previous_month_is_complete(self):
        request = ConsultationRequest(
            username="user",
            password="secret",
            period="month",
            month=8,
            year=2026,
        )
        self.assertEqual(
            resolve_period(request, date(2026, 9, 27)),
            (date(2026, 8, 1), date(2026, 8, 31)),
        )

    def test_current_semester_and_year_to_date_end_yesterday(self):
        semester = ConsultationRequest(username="u", password="p", period="semester")
        year_to_date = ConsultationRequest(username="u", password="p", period="year_to_date")
        today = date(2026, 9, 27)
        self.assertEqual(resolve_period(semester, today), (date(2026, 7, 1), date(2026, 9, 26)))
        self.assertEqual(resolve_period(year_to_date, today), (date(2026, 1, 1), date(2026, 9, 26)))

    def test_custom_range_rejects_today_and_future(self):
        request = ConsultationRequest(
            username="u",
            password="p",
            period="custom",
            start_date=date(2026, 9, 1),
            end_date=date(2026, 9, 27),
        )
        with self.assertRaises(ValueError):
            resolve_period(request, date(2026, 9, 27))

    def test_future_month_is_rejected(self):
        request = ConsultationRequest(
            username="u",
            password="p",
            period="month",
            month=10,
            year=2026,
        )
        with self.assertRaises(ValueError):
            resolve_period(request, date(2026, 9, 27))


class HealthEndpointTests(unittest.IsolatedAsyncioTestCase):
    async def test_health_endpoint_returns_ok(self):
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=service.app),
            base_url="http://test",
        ) as client:
            response = await client.get("/health")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})

    async def test_sri_connectivity_diagnostic_requires_auth_and_returns_probe_metadata(self):
        class MockSRIClient:
            async def __aenter__(self):
                return self

            async def __aexit__(self, *_args):
                pass

            async def probe_login_page(self):
                return {
                    "reachable": True,
                    "status_code": 200,
                    "content_type": "text/html",
                    "viewstate_present": True,
                    "elapsed_ms": 12,
                }

        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=service.app),
            base_url="http://test",
        ) as client:
            unauthorized = await client.post("/api/sri/diagnostics/connectivity")
            self.assertEqual(unauthorized.status_code, 401)

            service.app.dependency_overrides[service.validate_supabase_token] = lambda: {
                "id": "test-user"
            }
            try:
                with patch.object(service, "SRIInvoiceClient", MockSRIClient):
                    response = await client.post("/api/sri/diagnostics/connectivity")
            finally:
                service.app.dependency_overrides.pop(service.validate_supabase_token, None)

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["reachable"])
        self.assertTrue(response.json()["viewstate_present"])

    async def test_sri_login_diagnostic_requires_auth_and_does_not_query_invoices(self):
        calls = []

        class MockSRIClient:
            async def __aenter__(self):
                return self

            async def __aexit__(self, *_args):
                pass

            async def diagnose_login(self, username, password):
                calls.append((username, password))
                return {
                    "home_page_reached": True,
                    "home_page_status": 200,
                    "content_type": "text/html;charset=UTF-8",
                    "final_path": "/portal-facturadorsri-internet/pages/inicio.html",
                    "login_form_present": False,
                }

        payload = {
            "username": "private-sri-user",
            "password": "private-sri-password",
        }
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=service.app),
            base_url="http://test",
        ) as client:
            unauthorized = await client.post("/api/sri/diagnostics/login", json=payload)
            self.assertEqual(unauthorized.status_code, 401)

            service.app.dependency_overrides[service.validate_supabase_token] = lambda: {
                "id": "test-user"
            }
            try:
                with patch.object(service, "SRIInvoiceClient", MockSRIClient):
                    response = await client.post("/api/sri/diagnostics/login", json=payload)
            finally:
                service.app.dependency_overrides.pop(service.validate_supabase_token, None)

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["home_page_reached"])
        self.assertFalse(response.json()["login_form_present"])
        self.assertEqual(calls, [("private-sri-user", "private-sri-password")])
        self.assertNotIn("private-sri-user", response.text)
        self.assertNotIn("private-sri-password", response.text)

    async def test_playwright_login_diagnostic_requires_auth_and_returns_only_safe_result(self):
        calls = []

        async def fake_browser_login(username, password):
            calls.append((username, password))
            return {
                "login_confirmed": True,
                "home_page_status": 200,
                "final_path": "/portal-facturadorsri-internet/pages/inicio.html",
                "login_form_present": False,
            }

        payload = {
            "username": "private-sri-user",
            "password": "private-sri-password",
        }
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=service.app),
            base_url="http://test",
        ) as client:
            unauthorized = await client.post(
                "/api/sri/diagnostics/login/playwright",
                json=payload,
            )
            self.assertEqual(unauthorized.status_code, 401)

            service.app.dependency_overrides[service.validate_supabase_token] = lambda: {
                "id": "test-user"
            }
            try:
                with patch.object(
                    service,
                    "diagnose_sri_login_with_browser",
                    fake_browser_login,
                ):
                    response = await client.post(
                        "/api/sri/diagnostics/login/playwright",
                        json=payload,
                    )
            finally:
                service.app.dependency_overrides.pop(service.validate_supabase_token, None)

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["login_confirmed"])
        self.assertEqual(calls, [("private-sri-user", "private-sri-password")])
        self.assertNotIn("private-sri-user", response.text)
        self.assertNotIn("private-sri-password", response.text)

    async def test_playwright_query_diagnostic_is_authenticated_and_does_not_persist(self):
        calls = []

        async def fake_browser_query(username, password, start_date, end_date):
            calls.append((username, password, start_date, end_date))
            return {
                "login_confirmed": True,
                "query_performed": True,
                "period_start": start_date.isoformat(),
                "period_end": end_date.isoformat(),
                "document_type": "FACTURA",
                "visible_invoice_count": 2,
                "visible_sales_total": "42.50",
                "visible_monthly_totals": {"2026-09": "42.50"},
                "pagination_present": True,
                "more_pages_available": False,
                "pagination_complete": False,
            }

        payload = {
            "username": "private-sri-user",
            "password": "private-sri-password",
            "period": "custom",
            "start_date": "2026-09-01",
            "end_date": "2026-09-26",
        }
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=service.app),
            base_url="http://test",
        ) as client:
            unauthorized = await client.post(
                "/api/sri/diagnostics/query/playwright",
                json=payload,
            )
            self.assertEqual(unauthorized.status_code, 401)

            service.app.dependency_overrides[service.validate_supabase_token] = lambda: {
                "id": "test-user"
            }
            try:
                with patch.object(
                    service,
                    "diagnose_sri_query_with_browser",
                    fake_browser_query,
                ):
                    response = await client.post(
                        "/api/sri/diagnostics/query/playwright",
                        json=payload,
                    )
            finally:
                service.app.dependency_overrides.pop(service.validate_supabase_token, None)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["visible_invoice_count"], 2)
        self.assertEqual(response.json()["visible_sales_total"], "42.50")
        self.assertFalse(response.json()["pagination_complete"])
        self.assertEqual(
            calls,
            [
                (
                    "private-sri-user",
                    "private-sri-password",
                    date(2026, 9, 1),
                    date(2026, 9, 26),
                )
            ],
        )
        self.assertNotIn("private-sri-user", response.text)
        self.assertNotIn("private-sri-password", response.text)
        self.assertNotIn("access_key", response.text)


class SupabaseAuthTests(unittest.IsolatedAsyncioTestCase):
    async def test_access_token_is_validated_with_supabase_user_endpoint(self):
        observed_headers = {}

        class MockAuthClient:
            def __init__(self, **_kwargs):
                pass

            async def __aenter__(self):
                return self

            async def __aexit__(self, *_args):
                pass

            async def get(self, _url, headers):
                observed_headers.update(headers)
                return httpx.Response(200, json={"id": "user-id"})

        credentials = HTTPAuthorizationCredentials(
            scheme="Bearer",
            credentials="supabase-access-token",
        )
        with patch.dict(
            os.environ,
            {"SUPABASE_URL": "https://example.supabase.co", "SUPABASE_ANON_KEY": "public-key"},
        ), patch.object(service.httpx, "AsyncClient", MockAuthClient):
            result = await service.validate_supabase_token(credentials)

        self.assertEqual(result, {"id": "user-id"})
        self.assertEqual(observed_headers["apikey"], "public-key")
        self.assertEqual(observed_headers["Authorization"], "Bearer supabase-access-token")

    async def test_invalid_token_is_rejected_without_echoing_token(self):
        class MockAuthClient:
            def __init__(self, **_kwargs):
                pass

            async def __aenter__(self):
                return self

            async def __aexit__(self, *_args):
                pass

            async def get(self, _url, headers):
                return httpx.Response(401, json={"message": "invalid"})

        secret = "private-supabase-token"
        credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=secret)
        with patch.dict(
            os.environ,
            {"SUPABASE_URL": "https://example.supabase.co", "SUPABASE_ANON_KEY": "public-key"},
        ), patch.object(service.httpx, "AsyncClient", MockAuthClient):
            with self.assertRaises(HTTPException) as error:
                await service.validate_supabase_token(credentials)

        self.assertEqual(error.exception.status_code, 401)
        self.assertNotIn(secret, str(error.exception.detail))


class RequestValidationTests(unittest.IsolatedAsyncioTestCase):
    async def test_invalid_body_does_not_echo_credential_values(self):
        secret = "never-echo-this-password"
        service.app.dependency_overrides[service.validate_supabase_token] = lambda: {"id": "test-user"}
        try:
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=service.app),
                base_url="http://testserver",
            ) as client:
                response = await client.post(
                    "/api/sri/invoices/search",
                    json={
                        "username": "user",
                        "password": [secret],
                        "period": "not-a-period",
                    },
                )
        finally:
            service.app.dependency_overrides.pop(service.validate_supabase_token, None)
        self.assertEqual(response.status_code, 422)
        self.assertNotIn(secret, response.text)


class ConsultationPersistenceTests(unittest.IsolatedAsyncioTestCase):
    async def test_consultation_persists_totals_without_invoice_records_or_sri_secrets(self):
        user_id = "00000000-0000-0000-0000-000000000011"
        consultation_id = "00000000-0000-0000-0000-000000000013"
        contributor_ruc = "1790000000001"
        bodies: list[tuple[str, str, object]] = []
        updates: list[tuple[str, object]] = []

        class MockSupabaseClient:
            def __init__(self, **_kwargs):
                pass

            async def __aenter__(self):
                return self

            async def __aexit__(self, *_args):
                pass

            async def request(self, method, url, *, params, json, headers):
                resource = url.rsplit("/", 1)[-1]
                bodies.append((method, resource, json))
                if method == "POST" and resource == "consultas_facturador":
                    return httpx.Response(201, json=[{"id": consultation_id}])
                if method == "PATCH" and resource == "consultas_facturador":
                    updates.append((resource, json))
                    return httpx.Response(204)
                self.fail(f"Unexpected Supabase call: {method} {resource}")

            def fail(self, message):
                raise AssertionError(message)

        async def fake_browser_consultation(username, password, start, end):
            self.assertEqual(username, contributor_ruc)
            self.assertEqual(password, "temporary-sri-password")
            self.assertEqual((start, end), (date(2026, 9, 1), date(2026, 9, 26)))
            return 1, Decimal("12.50"), {"2026-09": Decimal("12.50")}

        request = ConsultationRequest(
            username=contributor_ruc,
            password="temporary-sri-password",
            period="month",
            year=2026,
            month=9,
        )
        credentials = HTTPAuthorizationCredentials(
            scheme="Bearer",
            credentials="temporary-supabase-token",
        )
        with (
            patch.dict(
                os.environ,
                {
                    "SUPABASE_URL": "https://example.supabase.co",
                    "SUPABASE_ANON_KEY": "public-key",
                },
            ),
            patch.object(service.httpx, "AsyncClient", MockSupabaseClient),
            patch.object(
                service,
                "consult_sri_sales_totals_with_browser",
                fake_browser_consultation,
            ),
            patch.object(service, "ecuador_today", return_value=date(2026, 9, 27)),
        ):
            result = await service.search_invoices(
                request,
                credentials,
                {"id": user_id},
            )

        self.assertEqual(result.consulta_id, UUID(consultation_id))
        self.assertEqual(result.visible_invoice_count, 1)
        self.assertEqual(result.sales_total, Decimal("12.50"))
        self.assertEqual(result.monthly_totals, {"2026-09": Decimal("12.50")})
        self.assertEqual(result.invoices, [])
        self.assertFalse(result.pagination_complete)
        self.assertIsNone(result.persistence_error)
        consultation_insert = next(body for method, resource, body in bodies if method == "POST" and resource == "consultas_facturador")
        self.assertEqual(consultation_insert["estado"], "en_proceso")
        self.assertIsNone(consultation_insert["cliente_id"])
        self.assertIsNone(consultation_insert["contribuyente_id"])
        self.assertEqual(updates[-1][1]["estado"], "parcial")
        self.assertEqual(updates[-1][1]["comprobantes_count"], 1)
        self.assertEqual(updates[-1][1]["total_ventas"], "12.50")
        self.assertEqual(updates[-1][1]["totales_mensuales"], {"2026-09": "12.50"})
        self.assertEqual(
            [resource for method, resource, _body in bodies if method == "POST"],
            ["consultas_facturador"],
        )
        self.assertNotIn("temporary-sri-password", repr(bodies))

    async def test_sri_results_are_returned_when_supabase_persistence_fails(self):
        user_id = "00000000-0000-0000-0000-000000000011"
        request = ConsultationRequest(
            username="1790000000001",
            password="temporary-sri-password",
            period="month",
            year=2026,
            month=9,
        )

        class FailingSupabaseClient:
            def __init__(self, **_kwargs):
                pass

            async def __aenter__(self):
                return self

            async def __aexit__(self, *_args):
                pass

            async def request(self, method, url, **_kwargs):
                if method == "POST" and url.endswith("/consultas_facturador"):
                    return httpx.Response(403, json={"message": "RLS rejected the row"})
                raise AssertionError(f"Unexpected Supabase call: {method} {url}")

        async def fake_browser_consultation(username, password, start, end):
            self.assertEqual(username, "1790000000001")
            self.assertEqual(password, "temporary-sri-password")
            return 1, Decimal("12.50"), {"2026-09": Decimal("12.50")}

        credentials = HTTPAuthorizationCredentials(
            scheme="Bearer",
            credentials="temporary-supabase-token",
        )
        with (
            patch.dict(
                os.environ,
                {
                    "SUPABASE_URL": "https://example.supabase.co",
                    "SUPABASE_ANON_KEY": "public-key",
                },
            ),
            patch.object(service.httpx, "AsyncClient", FailingSupabaseClient),
            patch.object(
                service,
                "consult_sri_sales_totals_with_browser",
                fake_browser_consultation,
            ),
            patch.object(service, "ecuador_today", return_value=date(2026, 9, 27)),
        ):
            result = await service.search_invoices(
                request,
                credentials,
                {"id": user_id},
            )

        self.assertIsNone(result.consulta_id)
        self.assertEqual(result.sales_total, Decimal("12.50"))
        self.assertEqual(result.monthly_totals, {"2026-09": Decimal("12.50")})
        self.assertEqual(
            result.persistence_error,
            "La consulta al SRI se completó, pero no se pudo guardar el historial en Supabase.",
        )

class SRIClientTests(unittest.IsolatedAsyncioTestCase):
    def test_browser_query_aggregation_returns_only_period_totals(self):
        rows = [
            ["01/09/2026", "FACTURA", "private-number", "private-ruc", "Private Name",
             "private-access-key", "$1,234.50"],
            ["26/09/2026", "FACTURA", "another-number", "another-ruc", "Another Name",
             "another-key", "10,25"],
            ["27/09/2026", "FACTURA", "outside-range", "ruc", "Name", "key", "500.00"],
            ["invalid-row"],
        ]

        count, total, monthly = _aggregate_visible_rows(
            rows,
            date(2026, 9, 1),
            date(2026, 9, 26),
        )

        self.assertEqual(count, 2)
        self.assertEqual(total, Decimal("1244.75"))
        self.assertEqual(monthly, {"2026-09": Decimal("1244.75")})
        self.assertNotIn("private-access-key", str((count, total, monthly)))

    def test_month_ranges_split_multi_month_period_into_calendar_months(self):
        self.assertEqual(
            sri_browser._month_ranges(date(2026, 1, 1), date(2026, 3, 15)),
            [
                (date(2026, 1, 1), date(2026, 1, 31)),
                (date(2026, 2, 1), date(2026, 2, 28)),
                (date(2026, 3, 1), date(2026, 3, 15)),
            ],
        )
        self.assertEqual(
            sri_browser._month_ranges(date(2026, 12, 15), date(2027, 1, 10)),
            [
                (date(2026, 12, 15), date(2026, 12, 31)),
                (date(2027, 1, 1), date(2027, 1, 10)),
            ],
        )

    async def test_monthly_sales_queries_aggregate_calendar_months(self):
        calls = []

        class FakePage:
            url = sri_browser.SEARCH_URL

            async def goto(self, *_args, **_kwargs):
                return None

        async def fake_query_period(page, start, end):
            self.assertIsInstance(page, FakePage)
            calls.append((start, end))
            amount = {
                1: Decimal("200.00"),
                2: Decimal("0"),
                3: Decimal("25.50"),
            }[start.month]
            return (
                1 if amount else 0,
                amount,
                {start.strftime("%Y-%m"): amount},
                True,
                False,
            )

        with patch.object(
            sri_browser,
            "_query_visible_sales_period",
            fake_query_period,
        ):
            result = await sri_browser._query_monthly_sales_totals(
                FakePage(),
                date(2026, 1, 1),
                date(2026, 3, 15),
            )

        self.assertEqual(
            calls,
            [
                (date(2026, 1, 1), date(2026, 1, 31)),
                (date(2026, 2, 1), date(2026, 2, 28)),
                (date(2026, 3, 1), date(2026, 3, 15)),
            ],
        )
        self.assertEqual(
            result,
            (
                2,
                Decimal("225.50"),
                {
                    "2026-01": Decimal("200.00"),
                    "2026-02": Decimal("0"),
                    "2026-03": Decimal("25.50"),
                },
                True,
                False,
            ),
        )

    def test_browser_query_aggregation_extracts_date_from_cell_text(self):
        rows = [
            ["Fecha de emisión: 01/09/2026 10:15", "FACTURA", "number", "ruc",
             "Name", "key", "12.50"],
        ]

        count, total, monthly = _aggregate_visible_rows(
            rows,
            date(2026, 9, 1),
            date(2026, 9, 30),
        )

        self.assertEqual(count, 1)
        self.assertEqual(total, Decimal("12.50"))
        self.assertEqual(monthly, {"2026-09": Decimal("12.50")})

    def test_browser_query_aggregation_accepts_currency_and_locale_formats(self):
        rows = [
            ["01/09/2026", "FACTURA", "number-1", "ruc-1", "Name", "key", "USD 1.234,56"],
            ["02/09/2026", "FACTURA", "number-2", "ruc-2", "Name", "key", "1,25 USD"],
        ]

        count, total, monthly = _aggregate_visible_rows(
            rows,
            date(2026, 9, 1),
            date(2026, 9, 30),
        )

        self.assertEqual(count, 2)
        self.assertEqual(total, Decimal("1235.81"))
        self.assertEqual(monthly, {"2026-09": Decimal("1235.81")})

    def test_browser_query_aggregation_ignores_responsive_total_header_text(self):
        rows = [
            ["01/09/2026", "FACTURA", "number", "ruc", "Name", "key",
             "Valor total1063,75", "XML"],
        ]

        count, total, monthly = _aggregate_visible_rows(
            rows,
            date(2026, 9, 1),
            date(2026, 9, 30),
            total_column_index=6,
        )

        self.assertEqual(count, 1)
        self.assertEqual(total, Decimal("1063.75"))
        self.assertEqual(monthly, {"2026-09": Decimal("1063.75")})

    def test_browser_query_invalid_total_reports_only_safe_cell_pattern(self):
        private_value = "USD 2000,00 CLIENTE PRIVADO"
        rows = [
            ["01/09/2026", "FACTURA", "number", "ruc", "Name", "key", private_value],
        ]

        with self.assertRaisesRegex(
            SRIClientError,
            r"row=1, cell=7, cells=7, pattern='AAA ####,## AAAAAAA AAAAAAA'",
        ) as error:
            _aggregate_visible_rows(
                rows,
                date(2026, 9, 1),
                date(2026, 9, 30),
            )

        self.assertNotIn(private_value, str(error.exception))
        self.assertNotIn("CLIENTE", str(error.exception))
        self.assertNotIn("2000", str(error.exception))

    def test_browser_query_finds_total_column_from_headers(self):
        headers = [
            "Fecha",
            "Tipo",
            "Número",
            "Identificación",
            "Nombre",
            "Clave de acceso",
            "Información tributaria",
            "Valor total",
            "Acción",
        ]
        rows = [
            [
                "01/09/2026",
                "FACTURA",
                "number",
                "ruc",
                "Name",
                "key",
                "texto adicional no numérico",
                "2000,00",
                "XML",
            ],
        ]

        total_column_index = _find_total_column(headers)
        count, total, monthly = _aggregate_visible_rows(
            rows,
            date(2026, 9, 1),
            date(2026, 9, 30),
            total_column_index,
        )

        self.assertEqual(total_column_index, 7)
        self.assertEqual(count, 1)
        self.assertEqual(total, Decimal("2000.00"))
        self.assertEqual(monthly, {"2026-09": Decimal("2000.00")})

    def test_browser_query_rejects_unknown_total_header(self):
        with self.assertRaisesRegex(
            SRIClientError,
            "does not expose a recognizable total column",
        ):
            _find_total_column(["Fecha", "Tipo", "Importe exento"])

    async def test_playwright_login_diagnostic_uses_browser_session_and_returns_safe_metadata(self):
        browser_closed = False
        submitted_values = {}
        response_handlers = []
        home_path = "/portal-facturadorsri-internet/pages/inicio.html"

        class FakePage:
            url = "https://facturadorsri.sri.gob.ec/portal-facturadorsri-internet/login.html"

            def on(self, event, callback):
                self.assert_event = event
                response_handlers.append(callback)

            async def goto(self, _url, **_kwargs):
                return None

            def locator(self, selector):
                page = self

                class FakeLocator:
                    @property
                    def first(self):
                        return self

                    async def fill(self, value, **_kwargs):
                        submitted_values[selector] = value

                    async def click(self, **_kwargs):
                        page.url = (
                            "https://facturadorsri.sri.gob.ec" + home_path
                        )
                        response = type(
                            "FakeResponse",
                            (),
                            {
                                "url": page.url,
                                "status": 200,
                                "request": type(
                                    "FakeRequest",
                                    (),
                                    {"resource_type": "document"},
                                )(),
                            },
                        )()
                        for callback in response_handlers:
                            callback(response)

                    async def count(self):
                        return 0

                return FakeLocator()

            async def wait_for_url(self, predicate, **_kwargs):
                if not predicate(self.url):
                    raise AssertionError("Browser did not reach the SRI home page.")

        class FakeBrowser:
            async def new_page(self):
                return FakePage()

            async def close(self):
                nonlocal browser_closed
                browser_closed = True

        class FakeChromium:
            async def launch(self, **kwargs):
                self.launch_options = kwargs
                return FakeBrowser()

        class FakePlaywright:
            chromium = FakeChromium()

            async def stop(self):
                return None

        class FakePlaywrightManager:
            async def start(self):
                return FakePlaywright()

        with patch.object(
            sri_browser,
            "async_playwright",
            return_value=FakePlaywrightManager(),
        ):
            result = await diagnose_sri_login_with_browser(
                "private-sri-user",
                "private-sri-password",
            )

        self.assertTrue(result["login_confirmed"])
        self.assertEqual(result["home_page_status"], 200)
        self.assertEqual(result["final_path"], home_path)
        self.assertFalse(result["login_form_present"])
        self.assertEqual(
            submitted_values,
            {
                sri_browser.USERNAME_SELECTOR: "private-sri-user",
                sri_browser.PASSWORD_SELECTOR: "private-sri-password",
            },
        )
        self.assertTrue(browser_closed)
        self.assertNotIn("private-sri-user", str(result))
        self.assertNotIn("private-sri-password", str(result))

    async def test_playwright_login_failure_returns_safe_status_indicators(self):
        response_handlers = []

        class FakePage:
            url = sri_browser.LOGIN_URL

            def on(self, event, callback):
                if event != "response":
                    raise AssertionError("Unexpected browser event.")
                response_handlers.append(callback)

            async def goto(self, *_args, **_kwargs):
                return None

            def locator(self, selector):
                page = self

                class FakeLocator:
                    @property
                    def first(self):
                        return self

                    async def fill(self, *_args, **_kwargs):
                        return None

                    async def click(self, **_kwargs):
                        response = type(
                            "FakeResponse",
                            (),
                            {
                                "url": sri_browser.LOGIN_URL,
                                "status": 200,
                                "request": type(
                                    "FakeRequest",
                                    (),
                                    {"method": "POST", "resource_type": "xhr"},
                                )(),
                            },
                        )()
                        for callback in response_handlers:
                            callback(response)

                    async def count(self):
                        return {
                            sri_browser.LOGIN_FORM_SELECTOR: 1,
                            f"{sri_browser.LOGIN_ERROR_SELECTOR}:visible": 0,
                            f"{sri_browser.CAPTCHA_SELECTOR}:visible": 0,
                        }.get(selector, 0)

                return FakeLocator()

            async def wait_for_url(self, predicate, **_kwargs):
                if not predicate(self.url):
                    raise sri_browser.PlaywrightTimeoutError("private wait detail")

        class FakeBrowser:
            async def new_page(self):
                return FakePage()

            async def close(self):
                return None

        class FakePlaywright:
            async def stop(self):
                return None

        async def fake_start_browser():
            return FakePlaywright(), FakeBrowser()

        with patch.object(sri_browser, "_start_browser", fake_start_browser):
            result = await sri_browser.diagnose_sri_login_with_browser(
                "private-user",
                "private-password",
            )

        self.assertFalse(result["login_confirmed"])
        self.assertIsNone(result["home_page_status"])
        self.assertEqual(result["final_path"], sri_browser.LOGIN_PATH)
        self.assertTrue(result["login_form_present"])
        self.assertEqual(result["login_submit_status"], 200)
        self.assertFalse(result["login_error_present"])
        self.assertFalse(result["captcha_present"])
        self.assertNotIn("private wait detail", str(result))
        self.assertNotIn("private-user", str(result))
        self.assertNotIn("private-password", str(result))

    async def test_playwright_login_reports_failed_step_without_browser_error_text(self):
        class FakePage:
            def on(self, *_args):
                return None

            async def goto(self, *_args, **_kwargs):
                raise sri_browser.PlaywrightError("private browser detail")

        with self.assertRaisesRegex(
            SRIClientError,
            r"SRI browser login failed during opening SRI login page \(Error\)\.",
        ) as error:
            await sri_browser._sign_in(
                FakePage(),
                "private-user",
                "private-password",
            )

        self.assertNotIn("private browser detail", str(error.exception))
        self.assertNotIn("private-user", str(error.exception))
        self.assertNotIn("private-password", str(error.exception))

    async def test_visible_status_indicators_ignore_hidden_elements(self):
        visible_selectors = {
            f"{sri_browser.LOGIN_ERROR_SELECTOR}:visible",
            f"{sri_browser.CAPTCHA_SELECTOR}:visible",
        }

        class FakeLocator:
            def __init__(self, selector):
                self.selector = selector

            async def count(self):
                return int(self.selector in visible_selectors)

        class FakePage:
            def locator(self, selector):
                return FakeLocator(selector)

        page = FakePage()

        self.assertTrue(
            await sri_browser._has_visible_element(
                page,
                sri_browser.LOGIN_ERROR_SELECTOR,
            )
        )
        self.assertTrue(
            await sri_browser._has_visible_element(page, sri_browser.CAPTCHA_SELECTOR)
        )
        visible_selectors.clear()
        self.assertFalse(
            await sri_browser._has_visible_element(
                page,
                sri_browser.LOGIN_ERROR_SELECTOR,
            )
        )
        self.assertFalse(
            await sri_browser._has_visible_element(page, sri_browser.CAPTCHA_SELECTOR)
        )

    async def test_playwright_query_reports_failed_stage_without_browser_error_text(self):
        class FakePage:
            async def goto(self, *_args, **_kwargs):
                raise sri_browser.PlaywrightError("private browser detail")

        class FakeBrowser:
            async def new_page(self):
                return FakePage()

            async def close(self):
                raise sri_browser.PlaywrightError("private cleanup detail")

        class FakePlaywright:
            async def stop(self):
                return None

        class FakePlaywrightManager:
            async def start(self):
                return FakePlaywright()

        async def fake_start_browser():
            return FakePlaywright(), FakeBrowser()

        async def fake_sign_in(*_args):
            return {
                "login_confirmed": True,
                "home_page_status": 200,
                "final_path": sri_browser.HOME_PATH,
                "login_form_present": False,
                "login_submit_status": 200,
                "login_error_present": False,
                "captcha_present": False,
            }

        with (
            patch.object(sri_browser, "async_playwright", return_value=FakePlaywrightManager()),
            patch.object(sri_browser, "_start_browser", fake_start_browser),
            patch.object(sri_browser, "_sign_in", fake_sign_in),
        ):
            with self.assertRaisesRegex(
                SRIClientError,
                r"SRI browser query failed during opening invoice query page "
                r"\(Error\)\. Cleanup also failed \(.+\)\.",
            ) as error:
                await sri_browser.diagnose_sri_query_with_browser(
                    "private-user",
                    "private-password",
                    date(2026, 9, 1),
                    date(2026, 9, 26),
                )

        self.assertNotIn("private browser detail", str(error.exception))
        self.assertNotIn("private cleanup detail", str(error.exception))
        self.assertNotIn("private-user", str(error.exception))
        self.assertNotIn("private-password", str(error.exception))

    async def test_playwright_query_identifies_each_filter_that_times_out(self):
        filter_cases = (
            (
                '[name="form:tabView:clnFechaInicio_input"]',
                "filling 2026-09 invoice start date",
                "fill",
            ),
            (
                '[name="form:tabView:j_idt32_input"]',
                "filling 2026-09 invoice end date",
                "fill",
            ),
            (
                '[name="form:tabView:j_idt34_input"]',
                "selecting 2026-09 invoice document type",
                "select_option",
            ),
        )

        for failing_selector, expected_stage, failing_action in filter_cases:
            with self.subTest(stage=expected_stage):
                selected_options = []

                class FakeLocator:
                    def __init__(self, selector):
                        self.selector = selector

                    async def fill(self, *_args, **_kwargs):
                        if (
                            self.selector == failing_selector
                            and failing_action == "fill"
                        ):
                            raise sri_browser.PlaywrightTimeoutError(
                                "private filter detail"
                            )

                    async def select_option(self, **kwargs):
                        selected_options.append(kwargs)
                        if (
                            self.selector == failing_selector
                            and failing_action == "select_option"
                        ):
                            raise sri_browser.PlaywrightTimeoutError(
                                "private filter detail"
                            )

                class FakePage:
                    url = sri_browser.SEARCH_URL

                    async def goto(self, *_args, **_kwargs):
                        return None

                    def locator(self, selector):
                        self.last_selector = selector
                        return FakeLocator(selector)

                class FakeBrowser:
                    async def new_page(self):
                        self.page = FakePage()
                        return self.page

                    async def close(self):
                        return None

                class FakePlaywright:
                    async def stop(self):
                        return None

                class FakePlaywrightManager:
                    async def start(self):
                        return FakePlaywright()

                async def fake_start_browser():
                    return FakePlaywright(), FakeBrowser()

                async def fake_sign_in(*_args):
                    return {
                        "login_confirmed": True,
                        "home_page_status": 200,
                        "final_path": sri_browser.HOME_PATH,
                        "login_form_present": False,
                        "login_submit_status": 200,
                        "login_error_present": False,
                        "captcha_present": False,
                    }

                with (
                    patch.object(
                        sri_browser,
                        "async_playwright",
                        return_value=FakePlaywrightManager(),
                    ),
                    patch.object(sri_browser, "_start_browser", fake_start_browser),
                    patch.object(sri_browser, "_sign_in", fake_sign_in),
                ):
                    with self.assertRaises(SRIClientError) as error:
                        await sri_browser.diagnose_sri_query_with_browser(
                            "private-user",
                            "private-password",
                            date(2026, 9, 1),
                            date(2026, 9, 26),
                        )

                self.assertIn(f"during {expected_stage}", str(error.exception))
                self.assertNotIn("private filter detail", str(error.exception))
                self.assertNotIn("private-user", str(error.exception))
                self.assertNotIn("private-password", str(error.exception))
                if expected_stage == "selecting 2026-09 invoice document type":
                    self.assertEqual(
                        selected_options,
                        [{"value": "FACTURA", "timeout": 10000}],
                    )

    async def test_browser_consultation_reads_totals_without_requesting_xml(self):
        headers = [
            "Fecha de emisión",
            "Tipo de comprobante",
            "Número de comprobante",
            "Identificación",
            "Razón social",
            "Clave de acceso/ Nro. Autorización",
            "Valor total",
            "",
        ]
        cells = [
            "20/09/2026",
            "FACTURA",
            "001-001-000000001",
            "1790000000001",
            "Cliente",
            "sample-access-key",
            "2000,00",
            "XML",
        ]
        class FakeResponse:
            ok = True
            status = 200
            headers = {"content-type": "text/html"}

            async def finished(self):
                return None

        class FakeResponseContext:
            def __init__(self, response):
                self.response = response

            async def __aenter__(self):
                return self

            async def __aexit__(self, *_args):
                return None

            @property
            def value(self):
                async def get_value():
                    return self.response

                return get_value()

        class FakeLocator:
            def __init__(self, page, selector):
                self.page = page
                self.selector = selector

            @property
            def first(self):
                return self

            async def fill(self, *_args, **_kwargs):
                return None

            async def select_option(self, **_kwargs):
                return None

            async def click(self, **_kwargs):
                return None

            async def wait_for(self, **_kwargs):
                return None

            async def all_text_contents(self):
                if self.selector == "thead th":
                    return headers
                return []

            async def all(self):
                if self.selector == "tbody tr":
                    return [FakeRow()]
                return []

            async def evaluate_all(self, _script, indexes=None):
                if self.selector == "td":
                    if indexes is not None:
                        return [
                            cell if index in indexes else ""
                            for index, cell in enumerate(cells)
                        ]
                    return cells
                return []

            async def get_attribute(self, name):
                return None

            async def count(self):
                return 0

        class FakeRow:
            def locator(self, selector):
                return FakeLocator(None, selector)

        class FakeTable(FakeLocator):
            def locator(self, selector):
                return FakeLocator(self.page, selector)

        class FakePage:
            url = sri_browser.SEARCH_URL

            def __init__(self):
                self.response_count = 0

            async def goto(self, *_args, **_kwargs):
                return None

            def locator(self, selector):
                if selector == sri_browser.TABLE_SELECTOR:
                    return FakeTable(self, selector)
                return FakeLocator(self, selector)

            async def wait_for_function(self, *_args, **_kwargs):
                return None

            def expect_response(self, *_args, **_kwargs):
                self.response_count += 1
                return FakeResponseContext(FakeResponse())

        class FakeBrowser:
            async def new_page(self):
                return FakePage()

            async def close(self):
                return None

        class FakePlaywright:
            async def stop(self):
                return None

        async def fake_start_browser():
            return FakePlaywright(), FakeBrowser()

        async def fake_sign_in(*_args):
            return {"login_confirmed": True}

        page = None

        async def fake_start_browser_with_page():
            nonlocal page
            page = FakePage()
            return FakePlaywright(), FakeBrowserWithPage(page)

        class FakeBrowserWithPage(FakeBrowser):
            def __init__(self, browser_page):
                self.browser_page = browser_page

            async def new_page(self):
                return self.browser_page

        with (
            patch.object(sri_browser, "_start_browser", fake_start_browser_with_page),
            patch.object(sri_browser, "_sign_in", fake_sign_in),
        ):
            count, total, monthly = (
                await consult_sri_sales_totals_with_browser(
                    "private-user",
                    "private-password",
                    date(2026, 9, 1),
                    date(2026, 9, 30),
                )
            )

        self.assertEqual(count, 1)
        self.assertEqual(total, Decimal("2000.00"))
        self.assertEqual(monthly, {"2026-09": Decimal("2000.00")})
        self.assertIsNotNone(page)
        self.assertEqual(page.response_count, 1)

    async def test_login_page_connectivity_probe_reports_only_safe_metadata(self):
        async def handler(_request: httpx.Request) -> httpx.Response:
            return httpx.Response(200, text=LOGIN_HTML, headers={"Content-Type": "text/html"})

        async with SRIInvoiceClient(transport=httpx.MockTransport(handler)) as client:
            result = await client.probe_login_page()

        self.assertTrue(result["reachable"])
        self.assertEqual(result["status_code"], 200)
        self.assertEqual(result["content_type"], "text/html")
        self.assertTrue(result["viewstate_present"])
        self.assertGreaterEqual(result["elapsed_ms"], 0)
        self.assertNotIn("body", result)

    async def test_login_page_connectivity_probe_returns_network_error_type_only(self):
        async def handler(_request: httpx.Request) -> httpx.Response:
            raise httpx.ConnectTimeout("private network diagnostic")

        async with SRIInvoiceClient(transport=httpx.MockTransport(handler)) as client:
            result = await client.probe_login_page()

        self.assertFalse(result["reachable"])
        self.assertEqual(result["error"], "ConnectTimeout")
        self.assertNotIn("private network diagnostic", str(result))

    async def test_login_reports_safe_response_shape_when_sri_returns_no_redirect(self):
        response_body = (
            '<partial-response><changes><update id="loginForm:login">'
            "<![CDATA[<div>Login rejected for private-user: private-password</div>]]></update>"
            '<update id="javax.faces.ViewState">next-state</update>'
            "</changes></partial-response>"
        )

        async def handler(request: httpx.Request) -> httpx.Response:
            if request.method == "GET":
                return httpx.Response(200, text=LOGIN_HTML)
            return httpx.Response(200, text=response_body)

        async with SRIInvoiceClient(transport=httpx.MockTransport(handler)) as client:
            with self.assertRaisesRegex(
                SRIClientError,
                r"HTTP 200; root=partial-response, update_ids=javax\.faces\.ViewState,loginForm:login",
            ) as error:
                await client.login("private-user", "private-password")

        self.assertIn("Login rejected for [redacted]: [redacted]", str(error.exception))
        self.assertNotIn("private-user", str(error.exception))
        self.assertNotIn("private-password", str(error.exception))

    async def test_login_reports_http_status_without_upstream_response_body(self):
        async def handler(request: httpx.Request) -> httpx.Response:
            if request.method == "GET":
                return httpx.Response(200, text=LOGIN_HTML)
            return httpx.Response(403, text="private upstream response")

        async with SRIInvoiceClient(transport=httpx.MockTransport(handler)) as client:
            with self.assertRaisesRegex(
                SRIClientError,
                r"SRI login form submission failed \(HTTP 403\)\.",
            ) as error:
                await client.login("private-user", "private-password")

        self.assertNotIn("private upstream response", str(error.exception))
        self.assertNotIn("private-user", str(error.exception))
        self.assertNotIn("private-password", str(error.exception))

    async def test_login_reports_timeout_without_network_details(self):
        async def handler(request: httpx.Request) -> httpx.Response:
            if request.method == "GET":
                return httpx.Response(200, text=LOGIN_HTML)
            raise httpx.ReadTimeout("private timeout detail")

        async with SRIInvoiceClient(transport=httpx.MockTransport(handler)) as client:
            with self.assertRaisesRegex(
                SRIClientError,
                r"SRI login form submission timed out\.",
            ) as error:
                await client.login("private-user", "private-password")

        self.assertNotIn("private timeout detail", str(error.exception))
        self.assertNotIn("private-user", str(error.exception))
        self.assertNotIn("private-password", str(error.exception))

    async def test_login_reports_home_page_http_status_without_response_body(self):
        async def handler(request: httpx.Request) -> httpx.Response:
            if request.method == "GET" and request.url.path.endswith("login.html"):
                return httpx.Response(200, text=LOGIN_HTML)
            if request.method == "POST":
                return httpx.Response(200, text=LOGIN_RESPONSE)
            return httpx.Response(403, text="private upstream response")

        async with SRIInvoiceClient(transport=httpx.MockTransport(handler)) as client:
            with self.assertRaisesRegex(
                SRIClientError,
                r"SRI home page request failed \(HTTP 403\)\.",
            ) as error:
                await client.login("private-user", "private-password")

        self.assertNotIn("private upstream response", str(error.exception))

    async def test_login_reports_home_page_timeout_type_without_private_details(self):
        async def handler(request: httpx.Request) -> httpx.Response:
            if request.method == "GET" and request.url.path.endswith("login.html"):
                return httpx.Response(200, text=LOGIN_HTML)
            if request.method == "POST":
                return httpx.Response(200, text=LOGIN_RESPONSE)
            raise httpx.ReadTimeout("private timeout detail")

        async with SRIInvoiceClient(transport=httpx.MockTransport(handler)) as client:
            with self.assertRaisesRegex(
                SRIClientError,
                r"SRI home page request timed out \(ReadTimeout\)\.",
            ) as error:
                await client.login("private-user", "private-password")

        self.assertNotIn("private timeout detail", str(error.exception))
        self.assertNotIn("private-user", str(error.exception))
        self.assertNotIn("private-password", str(error.exception))

    async def test_login_reports_safe_network_cause_without_exception_message(self):
        async def handler(request: httpx.Request) -> httpx.Response:
            if request.method == "GET" and request.url.path.endswith("login.html"):
                return httpx.Response(200, text=LOGIN_HTML)
            if request.method == "POST":
                return httpx.Response(200, text=LOGIN_RESPONSE)
            raise httpx.ConnectError(
                "private host and connection details",
                request=request,
            ) from OSError(111, "private socket details")

        async with SRIInvoiceClient(transport=httpx.MockTransport(handler)) as client:
            with self.assertRaisesRegex(
                SRIClientError,
                r"SRI home page request failed due to a network error "
                r"\(ConnectError -> OSError; errno=111\)\.",
            ) as error:
                await client.diagnose_login("private-user", "private-password")

        self.assertNotIn("private host", str(error.exception))
        self.assertNotIn("private socket details", str(error.exception))
        self.assertNotIn("private-user", str(error.exception))
        self.assertNotIn("private-password", str(error.exception))

    async def test_login_diagnostic_stops_at_home_page_and_returns_safe_metadata(self):
        requests: list[httpx.Request] = []

        async def handler(request: httpx.Request) -> httpx.Response:
            requests.append(request)
            if request.method == "GET" and request.url.path.endswith("login.html"):
                return httpx.Response(200, text=LOGIN_HTML)
            if request.method == "POST":
                return httpx.Response(200, text=LOGIN_RESPONSE)
            return httpx.Response(
                200,
                text="<html><body>Private account home</body></html>",
                headers={"Content-Type": "text/html;charset=UTF-8"},
            )

        async with SRIInvoiceClient(transport=httpx.MockTransport(handler)) as client:
            result = await client.diagnose_login("private-user", "private-password")

        self.assertTrue(result["home_page_reached"])
        self.assertEqual(result["home_page_status"], 200)
        self.assertEqual(
            result["final_path"],
            "/portal-facturadorsri-internet/pages/inicio.html",
        )
        self.assertFalse(result["login_form_present"])
        self.assertEqual(len(requests), 3)
        self.assertTrue(requests[0].url.path.endswith("login.html"))
        self.assertEqual(requests[1].method, "POST")
        self.assertTrue(requests[2].url.path.endswith("inicio.html"))
        self.assertNotIn("Private account home", str(result))
        self.assertNotIn("private-user", str(result))
        self.assertNotIn("private-password", str(result))

    async def test_login_search_and_sequential_xml_download_protocol(self):
        requests: list[httpx.Request] = []

        async def handler(request: httpx.Request) -> httpx.Response:
            requests.append(request)
            if request.method == "GET":
                if request.url.path.endswith("login.html"):
                    return httpx.Response(200, text=LOGIN_HTML)
                if request.url.path.endswith("inicio.html"):
                    return httpx.Response(200, text="<html>Inicio</html>")
                return httpx.Response(200, text=CONSULTATION_HTML)
            body = parse_qs(request.content.decode())
            if "loginForm:j_idt23" in body:
                self.assertEqual(body["loginForm:nombreusuario"], ["private-user"])
                self.assertEqual(body["loginForm:passwordInput"], ["private-password"])
                self.assertEqual(body["javax.faces.source"], ["loginForm:j_idt23"])
                self.assertEqual(body["javax.faces.partial.execute"], ["@all"])
                self.assertNotIn("javax.faces.partial.render", body)
                self.assertEqual(body["javax.faces.ViewState"], ["initial-state"])
                return httpx.Response(200, text=LOGIN_RESPONSE)
            if "form:tabView:dataTableComprobantes:0:j_idt64" in body:
                self.assertEqual(body["javax.faces.ViewState"], ["search-state"])
                return httpx.Response(
                    200,
                    content=INVOICE_XML.encode(),
                    headers={
                        "Content-Type": "application/xml; charset=utf-8",
                        "Content-Disposition": 'attachment; filename="invoice.xml"',
                    },
                )
            self.assertEqual(body["form:tabView:j_idt34_input"], ["FACTURA"])
            self.assertEqual(body["javax.faces.ViewState"], ["consultation-state"])
            return httpx.Response(200, text=TABLE_RESPONSE)

        secret_output = []
        handler_logger = logging.getLogger("sri_client")
        capture = logging.StreamHandler()
        capture.setStream(_ListStream(secret_output))
        handler_logger.addHandler(capture)
        try:
            async with SRIInvoiceClient(transport=httpx.MockTransport(handler)) as client:
                await client.login("private-user", "private-password")
                records = await client.search(date(2026, 9, 1), date(2026, 9, 26))
                xml_text = await client.download_xml(
                    records[0],
                    date(2026, 9, 1),
                    date(2026, 9, 26),
                )
            self.assertEqual(len(records), 1)
            self.assertEqual(records[0].number, "001-001-000000001")
            self.assertIn("<factura>", xml_text)
            self.assertEqual(len(requests), 6)
            self.assertEqual(secret_output, [])
        finally:
            handler_logger.removeHandler(capture)


class _ListStream:
    def __init__(self, target: list[str]) -> None:
        self.target = target

    def write(self, value: str) -> None:
        self.target.append(value)

    def flush(self) -> None:
        pass


if __name__ == "__main__":
    unittest.main()
