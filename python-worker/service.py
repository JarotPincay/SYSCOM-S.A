"""FastAPI facade for on-demand SRI invoice consultations."""

from __future__ import annotations

from calendar import monthrange
from datetime import date, datetime, timedelta
from decimal import Decimal
import logging
import os
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, ConfigDict, Field, model_validator
from starlette.responses import JSONResponse

try:
    from sri_client import SRIClientError, SRIInvoiceClient
except ImportError:
    from .sri_client import SRIClientError, SRIInvoiceClient

try:
    from sri_browser import (
        consult_sri_sales_totals_with_browser,
        diagnose_sri_login_with_browser,
        diagnose_sri_query_with_browser,
    )
except ImportError:
    from .sri_browser import (
        consult_sri_sales_totals_with_browser,
        diagnose_sri_login_with_browser,
        diagnose_sri_query_with_browser,
    )

logger = logging.getLogger("sri_service")
ECUADOR_TZ = ZoneInfo("America/Guayaquil")
security = HTTPBearer(auto_error=False)
app = FastAPI(title="SYSCOMSA SRI invoice consultation", version="1.0.0")

allowed_origins = [
    origin.strip()
    for origin in os.environ.get("CORS_ALLOWED_ORIGINS", "").split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.exception_handler(RequestValidationError)
async def validation_error_without_request_values(
    _request: Request,
    error: RequestValidationError,
) -> JSONResponse:
    safe_errors = [
        {
            "loc": item.get("loc", ()),
            "msg": item.get("msg", "Invalid value"),
            "type": item.get("type", "value_error"),
        }
        for item in error.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": safe_errors})


class ConsultationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str = Field(min_length=1, max_length=200, repr=False)
    password: str = Field(min_length=1, max_length=500, repr=False)
    contribuyente_id: UUID | None = None
    cliente_id: UUID | None = None
    period: Literal["month", "semester", "year_to_date", "custom"]
    year: int | None = Field(default=None, ge=2000, le=2100)
    month: int | None = Field(default=None, ge=1, le=12)
    semester: int | None = Field(default=None, ge=1, le=2)
    start_date: date | None = None
    end_date: date | None = None

    @model_validator(mode="after")
    def validate_period_arguments(self) -> "ConsultationRequest":
        if self.period == "custom":
            if self.start_date is None or self.end_date is None:
                raise ValueError("custom period requires start_date and end_date")
            if any(value is not None for value in (self.month, self.semester)):
                raise ValueError("custom period does not accept month or semester")
        else:
            if self.start_date is not None or self.end_date is not None:
                raise ValueError("start_date/end_date are only valid for custom period")
            if self.period == "month" and self.semester is not None:
                raise ValueError("month period does not accept semester")
            if self.period == "semester" and self.month is not None:
                raise ValueError("semester period does not accept month")
            if self.period == "year_to_date" and any(
                value is not None for value in (self.month, self.semester)
            ):
                raise ValueError("year_to_date does not accept month or semester")
        return self


class SRILoginDiagnosticRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str = Field(min_length=1, max_length=200, repr=False)
    password: str = Field(min_length=1, max_length=500, repr=False)


class SRIPlaywrightQueryRequest(SRILoginDiagnosticRequest):
    period: Literal["month", "semester", "year_to_date", "custom"]
    year: int | None = Field(default=None, ge=2000, le=2100)
    month: int | None = Field(default=None, ge=1, le=12)
    semester: int | None = Field(default=None, ge=1, le=2)
    start_date: date | None = None
    end_date: date | None = None

    @model_validator(mode="after")
    def validate_period_arguments(self) -> "SRIPlaywrightQueryRequest":
        if self.period == "custom":
            if self.start_date is None or self.end_date is None:
                raise ValueError("custom period requires start_date and end_date")
            if any(value is not None for value in (self.month, self.semester)):
                raise ValueError("custom period does not accept month or semester")
        else:
            if self.start_date is not None or self.end_date is not None:
                raise ValueError("start_date/end_date are only valid for custom period")
            if self.period == "month" and self.semester is not None:
                raise ValueError("month period does not accept semester")
            if self.period == "semester" and self.month is not None:
                raise ValueError("semester period does not accept month")
            if self.period == "year_to_date" and any(
                value is not None for value in (self.month, self.semester)
            ):
                raise ValueError("year_to_date does not accept month or semester")
        return self


class InvoiceResult(BaseModel):
    date: str
    document_type: str
    number: str
    identification: str
    name: str
    access_key: str
    total: str
    analysis: dict
    download_error: str | None = None


class ConsultationResponse(BaseModel):
    consulta_id: UUID
    period_start: date
    period_end: date
    visible_invoice_count: int
    invoices: list[InvoiceResult]
    sales_total: Decimal
    monthly_totals: dict[str, Decimal]
    pagination_complete: bool
    pagination_note: str


def ecuador_today() -> date:
    return datetime.now(ECUADOR_TZ).date()


def resolve_period(
    request: ConsultationRequest,
    today: date | None = None,
) -> tuple[date, date]:
    """Resolve calendar periods in Ecuador; open/current periods stop yesterday."""
    today = today or ecuador_today()
    yesterday = today - timedelta(days=1)
    year = request.year if request.year is not None else today.year

    if request.period == "custom":
        start, end = request.start_date, request.end_date
        if start is None or end is None or end < start:
            raise ValueError("custom date range must have end_date on or after start_date")
        if end > yesterday:
            raise ValueError("date range cannot include today or a future date")
        return start, end

    if request.period == "month":
        month = request.month if request.month is not None else today.month
        start = date(year, month, 1)
        month_end = date(year, month, monthrange(year, month)[1])
        end = (
            min(month_end, yesterday)
            if (year, month) == (today.year, today.month)
            else month_end
        )
        return _validate_resolved_range(start, end, yesterday)

    if request.period == "semester":
        semester = request.semester if request.semester is not None else (1 if today.month <= 6 else 2)
        start_month = 1 if semester == 1 else 7
        start = date(year, start_month, 1)
        end_month = start_month + 5
        semester_end = date(year, end_month, monthrange(year, end_month)[1])
        current_semester = 1 if today.month <= 6 else 2
        end = (
            min(semester_end, yesterday)
            if year == today.year and semester == current_semester
            else semester_end
        )
        return _validate_resolved_range(start, end, yesterday)

    if year != today.year:
        raise ValueError("year_to_date is limited to the current Ecuador calendar year")
    start = date(year, 1, 1)
    end = min(date(year, 12, 31), yesterday)
    return _validate_resolved_range(start, end, yesterday)


def _validate_resolved_range(start: date, end: date, yesterday: date) -> tuple[date, date]:
    if end < start:
        raise ValueError("requested period does not contain any completed dates")
    if end > yesterday:
        raise ValueError("date range cannot include today or a future date")
    return start, end


async def validate_supabase_token(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
) -> dict:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Valid Supabase bearer token required.")
    supabase_url = os.environ.get("SUPABASE_URL", "").rstrip("/")
    anon_key = os.environ.get("SUPABASE_ANON_KEY", "")
    if not supabase_url or not anon_key:
        raise HTTPException(status_code=503, detail="Supabase authentication is not configured.")
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(10.0, connect=5.0)) as client:
            response = await client.get(
                f"{supabase_url}/auth/v1/user",
                headers={"apikey": anon_key, "Authorization": f"Bearer {credentials.credentials}"},
            )
    except httpx.HTTPError:
        raise HTTPException(
            status_code=503,
            detail="Supabase authentication is unavailable.",
        ) from None
    if response.status_code != 200:
        raise HTTPException(status_code=401, detail="Supabase access token is invalid or expired.")
    try:
        user = response.json()
    except ValueError:
        raise HTTPException(
            status_code=503,
            detail="Supabase authentication returned an invalid response.",
        ) from None
    if not isinstance(user, dict):
        raise HTTPException(
            status_code=503,
            detail="Supabase authentication returned an invalid response.",
        )
    return user


@app.post("/api/sri/diagnostics/connectivity")
async def diagnose_sri_connectivity(
    _user: dict = Depends(validate_supabase_token),
) -> dict:
    async with SRIInvoiceClient() as sri:
        return await sri.probe_login_page()


@app.post("/api/sri/diagnostics/login")
async def diagnose_sri_login(
    request: SRILoginDiagnosticRequest,
    _user: dict = Depends(validate_supabase_token),
) -> dict:
    async with SRIInvoiceClient() as sri:
        try:
            return await sri.diagnose_login(request.username, request.password)
        except SRIClientError as error:
            raise HTTPException(status_code=502, detail=str(error)) from None


@app.post("/api/sri/diagnostics/login/playwright")
async def diagnose_sri_login_with_playwright(
    request: SRILoginDiagnosticRequest,
    _user: dict = Depends(validate_supabase_token),
) -> dict:
    try:
        return await diagnose_sri_login_with_browser(request.username, request.password)
    except SRIClientError as error:
        raise HTTPException(status_code=502, detail=str(error)) from None


@app.post("/api/sri/diagnostics/query/playwright")
async def diagnose_sri_query_with_playwright(
    request: SRIPlaywrightQueryRequest,
    _user: dict = Depends(validate_supabase_token),
) -> dict:
    consultation_request = ConsultationRequest(
        username=request.username,
        password=request.password,
        period=request.period,
        year=request.year,
        month=request.month,
        semester=request.semester,
        start_date=request.start_date,
        end_date=request.end_date,
    )
    try:
        start, end = resolve_period(consultation_request)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from None
    try:
        return await diagnose_sri_query_with_browser(
            request.username,
            request.password,
            start,
            end,
        )
    except SRIClientError as error:
        raise HTTPException(status_code=502, detail=str(error)) from None


def _supabase_headers(access_token: str, prefer: str | None = None) -> dict[str, str]:
    headers = {
        "apikey": os.environ["SUPABASE_ANON_KEY"],
        "Authorization": " ".join(("Bearer", access_token)),
        "Content-Type": "application/json",
    }
    if prefer:
        headers["Prefer"] = prefer
    return headers


async def _supabase_call(
    client: httpx.AsyncClient,
    method: str,
    resource: str,
    access_token: str,
    *,
    params: dict[str, str] | None = None,
    body: dict | list | None = None,
    prefer: str | None = None,
) -> httpx.Response:
    supabase_url = os.environ.get("SUPABASE_URL", "").rstrip("/")
    anon_key = os.environ.get("SUPABASE_ANON_KEY", "")
    if not supabase_url or not anon_key:
        raise HTTPException(status_code=503, detail="Supabase persistence is not configured.")
    try:
        response = await client.request(
            method,
            f"{supabase_url}/rest/v1/{resource}",
            params=params,
            json=body,
            headers=_supabase_headers(access_token, prefer),
        )
    except httpx.HTTPError:
        logger.error("Supabase persistence request failed.")
        raise HTTPException(status_code=503, detail="Supabase is unavailable.") from None
    if response.is_error:
        logger.error("Supabase rejected an SRI consultation persistence operation.")
        raise HTTPException(
            status_code=502,
            detail="Supabase could not save the SRI consultation.",
        )
    return response


def _response_rows(response: httpx.Response) -> list[dict]:
    try:
        rows = response.json()
    except ValueError:
        logger.error("Supabase returned an invalid JSON response.")
        raise HTTPException(
            status_code=502,
            detail="Supabase returned an invalid response while saving the consultation.",
        ) from None
    if not isinstance(rows, list) or any(not isinstance(row, dict) for row in rows):
        logger.error("Supabase returned an unexpected row response.")
        raise HTTPException(
            status_code=502,
            detail="Supabase returned an unexpected response while saving the consultation.",
        )
    return rows


async def _require_owned_records(
    client: httpx.AsyncClient,
    request: ConsultationRequest,
    access_token: str,
) -> None:
    if request.contribuyente_id is None:
        raise HTTPException(status_code=422, detail="A contributor must be selected.")
    contributor_response = await _supabase_call(
        client,
        "GET",
        "contribuyentes",
        access_token,
        params={"id": f"eq.{request.contribuyente_id}", "select": "id"},
    )
    if not _response_rows(contributor_response):
        raise HTTPException(status_code=403, detail="Selected contributor is not available.")
    if request.cliente_id is None:
        return
    client_response = await _supabase_call(
        client,
        "GET",
        "clientes",
        access_token,
        params={
            "id": f"eq.{request.cliente_id}",
            "contribuyente_id": f"eq.{request.contribuyente_id}",
            "select": "id",
        },
    )
    if not _response_rows(client_response):
        raise HTTPException(
            status_code=403,
            detail="Selected client does not belong to the selected contributor.",
        )


def _consultation_modality(period: str) -> str:
    return {
        "month": "MENSUAL",
        "semester": "SEMESTRAL",
        "year_to_date": "ANUAL",
        "custom": "RANGO",
    }[period]


def _empty_months(start: date, end: date) -> dict[str, Decimal]:
    months: dict[str, Decimal] = {}
    current = date(start.year, start.month, 1)
    while current <= end:
        months[current.strftime("%Y-%m")] = Decimal("0")
        current = (
            date(current.year + 1, 1, 1)
            if current.month == 12
            else date(current.year, current.month + 1, 1)
        )
    return months


async def _create_consultation(
    client: httpx.AsyncClient,
    request: ConsultationRequest,
    access_token: str,
    user_id: str,
    start: date,
    end: date,
) -> UUID:
    if request.contribuyente_id is None:
        raise HTTPException(status_code=422, detail="A contributor must be selected.")
    consultation_response = await _supabase_call(
        client,
        "POST",
        "consultas_facturador",
        access_token,
        body={
            "usuario_id": user_id,
            "cliente_id": str(request.cliente_id) if request.cliente_id else None,
            "contribuyente_id": str(request.contribuyente_id),
            "periodo_inicio": start.isoformat(),
            "periodo_fin": end.isoformat(),
            "modalidad": _consultation_modality(request.period),
            "estado": "en_proceso",
        },
        prefer="return=representation",
    )
    consultation_rows = _response_rows(consultation_response)
    if not consultation_rows or not consultation_rows[0].get("id"):
        logger.error("Supabase did not return the created SRI consultation id.")
        raise HTTPException(status_code=502, detail="Supabase did not confirm the saved consultation.")
    try:
        return UUID(consultation_rows[0]["id"])
    except (AttributeError, TypeError, ValueError):
        logger.error("Supabase returned an invalid SRI consultation id.")
        raise HTTPException(status_code=502, detail="Supabase returned an invalid consultation id.") from None


async def _save_consultation(
    client: httpx.AsyncClient,
    access_token: str,
    consultation_id: UUID,
    visible_invoice_count: int,
    sales_total: Decimal,
    pagination_complete: bool,
) -> None:
    await _supabase_call(
        client,
        "PATCH",
        "consultas_facturador",
        access_token,
        params={"id": f"eq.{consultation_id}"},
        body={
            "estado": "completada" if pagination_complete else "parcial",
            "comprobantes_count": visible_invoice_count,
            "total_ventas": str(sales_total),
        },
        prefer="return=minimal",
    )


async def _mark_consultation_error(
    client: httpx.AsyncClient,
    consultation_id: UUID,
    access_token: str,
    message: str,
) -> None:
    await _supabase_call(
        client,
        "PATCH",
        "consultas_facturador",
        access_token,
        params={"id": f"eq.{consultation_id}"},
        body={"estado": "error", "mensaje_error": message[:300]},
        prefer="return=minimal",
    )


@app.post("/api/sri/invoices/search", response_model=ConsultationResponse)
async def search_invoices(
    request: ConsultationRequest,
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
    user: dict = Depends(validate_supabase_token),
) -> ConsultationResponse:
    try:
        start, end = resolve_period(request)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from None

    if credentials is None:
        raise HTTPException(status_code=401, detail="Valid Supabase bearer token required.")
    user_id = user.get("id")
    if not isinstance(user_id, str):
        raise HTTPException(status_code=401, detail="Supabase user identity is invalid.")

    sales_total = Decimal("0")
    visible_invoice_count = 0
    monthly_totals = _empty_months(start, end)
    pagination_complete = False
    async with httpx.AsyncClient(timeout=httpx.Timeout(30.0, connect=10.0)) as supabase:
        await _require_owned_records(supabase, request, credentials.credentials)
        consultation_id = await _create_consultation(
            supabase, request, credentials.credentials, user_id, start, end
        )
        try:
            visible_invoice_count, sales_total, browser_monthly_totals = (
                await consult_sri_sales_totals_with_browser(
                    request.username,
                    request.password,
                    start,
                    end,
                )
            )
            for month, amount in browser_monthly_totals.items():
                if month in monthly_totals:
                    monthly_totals[month] = amount
        except SRIClientError as error:
            await _mark_consultation_error(
                supabase, consultation_id, credentials.credentials, str(error)
            )
            raise HTTPException(status_code=502, detail=str(error)) from None
        except httpx.HTTPError:
            await _mark_consultation_error(
                supabase, consultation_id, credentials.credentials, "SRI consultation failed."
            )
            logger.error("SRI consultation transport failed.")
            raise HTTPException(status_code=502, detail="SRI consultation failed.") from None

        try:
            await _save_consultation(
                supabase,
                credentials.credentials,
                consultation_id,
                visible_invoice_count,
                sales_total,
                pagination_complete,
            )
        except HTTPException:
            try:
                await _mark_consultation_error(
                    supabase,
                    consultation_id,
                    credentials.credentials,
                    "Supabase could not finish persisting this consultation.",
                )
            except HTTPException:
                logger.error("Supabase could not update the failed consultation status.")
            raise

    pagination_note = (
        "Only visible FACTURA totals are included. SRI pagination is not complete, "
        "and XML files are neither downloaded nor stored."
    )
    return ConsultationResponse(
        consulta_id=consultation_id,
        period_start=start,
        period_end=end,
        visible_invoice_count=visible_invoice_count,
        invoices=[],
        sales_total=sales_total,
        monthly_totals=monthly_totals,
        pagination_complete=False,
        pagination_note=pagination_note,
    )
