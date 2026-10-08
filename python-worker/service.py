"""FastAPI facade for on-demand SRI invoice consultations."""

from __future__ import annotations

from calendar import monthrange
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
import logging
import os
from typing import Literal
import unicodedata
from uuid import UUID
from xml.parsers.expat import ExpatError
from zoneinfo import ZoneInfo

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, ConfigDict, Field, model_validator
from starlette.responses import JSONResponse

try:
    from parser import analizar_xml
except ImportError:  # Allows importing as python_worker.service in test harnesses.
    from .parser import analizar_xml

try:
    from sri_client import InvoiceRecord, SRIClientError, SRIInvoiceClient
except ImportError:
    from .sri_client import InvoiceRecord, SRIClientError, SRIInvoiceClient

try:
    from sri_browser import (
        diagnose_sri_login_with_browser,
        diagnose_sri_query_with_browser,
    )
except ImportError:
    from .sri_browser import (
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


def _parse_money(value: str) -> Decimal:
    normalized = value.strip().replace(" ", "").replace("$", "")
    if "," in normalized and "." in normalized:
        decimal_separator = "," if normalized.rfind(",") > normalized.rfind(".") else "."
        thousands_separator = "." if decimal_separator == "," else ","
        normalized = normalized.replace(thousands_separator, "")
        if decimal_separator == ",":
            normalized = normalized.replace(",", ".")
    elif "," in normalized:
        normalized = normalized.replace(",", ".")
    try:
        amount = Decimal(normalized)
    except InvalidOperation:
        raise ValueError("SRI returned an invalid invoice total.") from None
    if not amount.is_finite():
        raise ValueError("SRI returned an invalid invoice total.")
    return amount


def _invoice_date(value: str) -> date:
    for date_format in ("%d/%m/%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(value, date_format).date()
        except ValueError:
            continue
    raise ValueError("SRI returned an invalid invoice date.")


def _signed_sales_total(record: InvoiceRecord, total: Decimal) -> Decimal:
    normalized_type = "".join(
        char
        for char in unicodedata.normalize("NFKD", record.document_type.casefold())
        if not unicodedata.combining(char)
    )
    if "retencion" in normalized_type:
        return Decimal("0")
    if "nota" in normalized_type and "credito" in normalized_type:
        return -total
    return total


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
    request: ConsultationRequest,
    access_token: str,
    user_id: str,
    consultation_id: UUID,
    invoices: list[InvoiceResult],
    xml_by_access_key: dict[str, tuple[str, dict]],
    sales_total: Decimal,
    pagination_complete: bool,
) -> None:
    associations: list[dict[str, str]] = []
    saved_count = 0
    for invoice in invoices:
        stored = xml_by_access_key.get(invoice.access_key)
        if not stored:
            continue
        xml_text, analysis = stored
        record_total = _parse_money(invoice.total)
        comprobante_response = await _supabase_call(
            client,
            "POST",
            "comprobantes_facturador",
            access_token,
            params={"on_conflict": "usuario_id,clave_autorizacion"},
            body={
                "usuario_id": user_id,
                "contribuyente_id": str(request.contribuyente_id),
                "clave_autorizacion": invoice.access_key,
                "fecha_emision": _invoice_date(invoice.date).isoformat(),
                "tipo_comprobante": invoice.document_type,
                "numero_comprobante": invoice.number,
                "identificacion_receptor": invoice.identification,
                "razon_social_receptor": invoice.name,
                "valor_total": str(record_total),
                "subtotal_0": analysis.get("subtotal_0"),
                "subtotal_iva": analysis.get("subtotal_iva"),
                "valor_iva": analysis.get("valor_iva"),
                "retencion_renta": analysis.get("retencion_renta"),
                "retencion_iva": analysis.get("retencion_iva"),
                "importe_total": analysis.get("importe_total"),
                "impuestos": analysis.get("impuestos", []),
                "productos": analysis.get("productos", []),
                "analisis": {"tipo": analysis.get("tipo"), "errores": analysis.get("errores", [])},
                "xml_original": xml_text,
                "xml_parseado": analysis.get("xml_parseado"),
            },
            prefer="resolution=merge-duplicates,return=representation",
        )
        comprobante_rows = _response_rows(comprobante_response)
        if not comprobante_rows or not comprobante_rows[0].get("id"):
            logger.error("Supabase did not return the upserted SRI invoice id.")
            raise HTTPException(status_code=502, detail="Supabase did not confirm a saved SRI invoice.")
        try:
            comprobante_id = str(UUID(comprobante_rows[0]["id"]))
        except (AttributeError, TypeError, ValueError):
            logger.error("Supabase returned an invalid SRI invoice id.")
            raise HTTPException(status_code=502, detail="Supabase returned an invalid SRI invoice id.") from None
        associations.append(
            {"consulta_id": str(consultation_id), "comprobante_id": comprobante_id}
        )
        saved_count += 1
    if associations:
        await _supabase_call(
            client,
            "POST",
            "consultas_facturador_comprobantes",
            access_token,
            params={"on_conflict": "consulta_id,comprobante_id"},
            body=associations,
            prefer="resolution=ignore-duplicates,return=minimal",
        )
    await _supabase_call(
        client,
        "PATCH",
        "consultas_facturador",
        access_token,
        params={"id": f"eq.{consultation_id}"},
        body={
            "estado": "completada" if pagination_complete else "parcial",
            "comprobantes_count": saved_count,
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

    invoices: list[InvoiceResult] = []
    xml_by_access_key: dict[str, tuple[str, dict]] = {}
    sales_total = Decimal("0")
    monthly_totals = _empty_months(start, end)
    pagination_complete = False
    async with httpx.AsyncClient(timeout=httpx.Timeout(30.0, connect=10.0)) as supabase:
        await _require_owned_records(supabase, request, credentials.credentials)
        consultation_id = await _create_consultation(
            supabase, request, credentials.credentials, user_id, start, end
        )
        try:
            async with SRIInvoiceClient() as sri:
                await sri.login(request.username, request.password)
                records = await sri.search(start, end)
                for record in records:
                    try:
                        invoice_date = _invoice_date(record.date)
                        if not start <= invoice_date <= end:
                            raise ValueError("SRI returned an invoice outside the requested period.")
                        amount = _signed_sales_total(record, _parse_money(record.total))
                    except (InvalidOperation, ValueError):
                        invoices.append(
                            _invoice_result(record, {}, "Invoice amount or date could not be parsed.")
                        )
                        continue
                    monthly_totals[invoice_date.strftime("%Y-%m")] += amount
                    sales_total += amount
                    try:
                        xml_text = await sri.download_xml(record, start, end)
                        analysis = analizar_xml(xml_text)
                    except SRIClientError:
                        invoices.append(_invoice_result(record, {}, "XML download failed."))
                        continue
                    except (ExpatError, TypeError, ValueError):
                        invoices.append(
                            _invoice_result(record, {}, "Invoice XML could not be parsed.")
                        )
                        continue
                    xml_by_access_key[record.access_key] = (xml_text, analysis)
                    invoices.append(_invoice_result(record, analysis))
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
                request,
                credentials.credentials,
                user_id,
                consultation_id,
                invoices,
                xml_by_access_key,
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

    if len(xml_by_access_key) != len(invoices):
        pagination_note = (
            "The SRI query currently filters FACTURA only and reads only its visible first page. "
            "Some listed XML could not be downloaded or parsed, so totals may be incomplete."
        )
    else:
        pagination_note = (
            "The SRI query currently filters FACTURA only and reads only its visible first page. "
            "Other document types and later pages are not included."
        )
    return ConsultationResponse(
        consulta_id=consultation_id,
        period_start=start,
        period_end=end,
        invoices=invoices,
        sales_total=sales_total,
        monthly_totals=monthly_totals,
        pagination_complete=False,
        pagination_note=pagination_note,
    )


def _invoice_result(
    record: InvoiceRecord,
    analysis: dict,
    download_error: str | None = None,
) -> InvoiceResult:
    return InvoiceResult(
        date=record.date,
        document_type=record.document_type,
        number=record.number,
        identification=record.identification,
        name=record.name,
        access_key=record.access_key,
        total=record.total,
        analysis=analysis,
        download_error=download_error,
    )
