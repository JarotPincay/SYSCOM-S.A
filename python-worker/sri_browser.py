"""One-shot browser diagnostic for the authenticated SRI login flow."""

from __future__ import annotations

import re
import sys
from calendar import monthrange
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
import unicodedata
from typing import Any
from urllib.parse import urlparse

from playwright.async_api import Error as PlaywrightError
from playwright.async_api import TimeoutError as PlaywrightTimeoutError
from playwright.async_api import async_playwright

try:
    from sri_client import (
        LOGIN_URL,
        SEARCH_URL,
        SRIClientError,
        _safe_network_error_summary,
    )
except ImportError:
    from .sri_client import (
        LOGIN_URL,
        SEARCH_URL,
        SRIClientError,
        _safe_network_error_summary,
    )

BASE_PATH = "/portal-facturadorsri-internet"
LOGIN_PATH = f"{BASE_PATH}/login.html"
HOME_PATH = f"{BASE_PATH}/pages/inicio.html"
SEARCH_PATH = f"{BASE_PATH}/pages/consultas/consultaComprobantesElectronicos.html"
LOGIN_FORM_SELECTOR = "form#loginForm"
LOGIN_ERROR_SELECTOR = ".ui-messages-error, .ui-message-error, [role='alert']"
CAPTCHA_SELECTOR = (
    'iframe[src*="recaptcha"], iframe[src*="hcaptcha"], '
    '[id*="captcha"], [class*="captcha"]'
)
USERNAME_SELECTOR = f'{LOGIN_FORM_SELECTOR} input[name="loginForm:nombreusuario"]'
PASSWORD_SELECTOR = f'{LOGIN_FORM_SELECTOR} input[name="loginForm:passwordInput"]'
SUBMIT_SELECTOR = (
    f"{LOGIN_FORM_SELECTOR} button[type='submit'], "
    f"{LOGIN_FORM_SELECTOR} input[type='submit']"
)
TABLE_SELECTOR = '[id="form:tabView:dataTableComprobantes"]'
SEARCH_SUBMIT_SELECTOR = '[name="form:tabView:j_idt37"]'


def _parse_total(value: str) -> Decimal:
    normalized = re.sub(
        r"^\s*valor\s+total\s*:?\s*",
        "",
        value,
        flags=re.IGNORECASE,
    )
    normalized = re.sub(r"\bUSD\b", "", normalized, flags=re.IGNORECASE)
    normalized = normalized.replace("US$", "").replace("$", "")
    normalized = "".join(normalized.split())
    if re.fullmatch(r"[+-]?\d[\d.,]*", normalized) is None:
        raise SRIClientError("SRI browser query returned an invalid visible total.")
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
        raise SRIClientError("SRI browser query returned an invalid visible total.") from None
    if not amount.is_finite():
        raise SRIClientError("SRI browser query returned an invalid visible total.")
    return amount


def _safe_value_pattern(value: str) -> str:
    pattern = []
    for character in value[:40]:
        if character.isdigit():
            pattern.append("#")
        elif character.isalpha():
            pattern.append("A")
        elif character.isspace():
            pattern.append(" ")
        elif character in ".,$+-()":
            pattern.append(character)
        else:
            pattern.append("?")
    if len(value) > 40:
        pattern.append("...")
    return "".join(pattern)


def _parse_invoice_date(value: str) -> date:
    match = re.search(r"(?<!\d)(?:\d{2}/\d{2}/\d{4}|\d{4}-\d{2}-\d{2})(?!\d)", value)
    if match is None:
        raise SRIClientError("SRI browser query returned an invalid visible date.")
    for date_format in ("%d/%m/%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(match.group(), date_format).date()
        except ValueError:
            continue
    raise SRIClientError("SRI browser query returned an invalid visible date.")


def _find_total_column(headers: list[str]) -> int:
    return _find_header_column(
        headers,
        {"total", "valor total", "importe total", "total factura"},
        "total",
    )


def _normalize_header(value: str) -> str:
    normalized = "".join(
        character
        for character in unicodedata.normalize("NFKD", value.casefold())
        if not unicodedata.combining(character)
    )
    return " ".join(re.findall(r"[a-z0-9]+", normalized))


def _find_header_column(
    headers: list[str],
    accepted_headers: set[str],
    description: str,
) -> int:
    for index, header in enumerate(headers):
        if _normalize_header(header) in accepted_headers:
            return index
    raise SRIClientError(
        f"SRI invoice table does not expose a recognizable {description} column."
    )


async def _read_sales_cells(
    row: Any,
    date_column_index: int,
    total_column_index: int,
) -> list[str]:
    return await row.locator("td").evaluate_all(
        "(cells, indexes) => cells.map((cell, index) => {"
        "if (!indexes.includes(index)) return '';"
        "const clone = cell.cloneNode(true);"
        "clone.querySelectorAll('.ui-column-title').forEach((label) => label.remove());"
        "return (clone.textContent || '').trim();"
        "})",
        [date_column_index, total_column_index],
    )


async def _read_visible_sales_summary(
    table: Any,
    start_date: date,
    end_date: date,
) -> tuple[int, Decimal, dict[str, Decimal]]:
    headers = await table.locator("thead th").all_text_contents()
    date_column_index = _find_header_column(
        headers,
        {"fecha de emision", "fecha emision"},
        "invoice date",
    )
    total_column_index = _find_total_column(headers)
    rows = await table.locator("tbody tr").all()
    row_values = [
        await _read_sales_cells(row, date_column_index, total_column_index)
        for row in rows
    ]
    return _aggregate_visible_rows(
        row_values,
        start_date,
        end_date,
        total_column_index=total_column_index,
        date_column_index=date_column_index,
    )


def _month_ranges(start_date: date, end_date: date) -> list[tuple[date, date]]:
    ranges = []
    current = date(start_date.year, start_date.month, 1)
    while current <= end_date:
        month_end = date(current.year, current.month, monthrange(current.year, current.month)[1])
        ranges.append((max(start_date, current), min(end_date, month_end)))
        current = (
            date(current.year + 1, 1, 1)
            if current.month == 12
            else date(current.year, current.month + 1, 1)
        )
    return ranges


async def _query_visible_sales_period(
    page: Any,
    start_date: date,
    end_date: date,
) -> tuple[int, Decimal, dict[str, Decimal], bool, bool]:
    month_label = start_date.strftime("%Y-%m")
    stage = f"filling {month_label} invoice start date"
    try:
        await page.locator('[name="form:tabView:clnFechaInicio_input"]').fill(
            start_date.strftime("%d/%m/%Y"),
            timeout=10000,
        )
        stage = f"filling {month_label} invoice end date"
        await page.locator('[name="form:tabView:j_idt32_input"]').fill(
            end_date.strftime("%d/%m/%Y"),
            timeout=10000,
        )
        stage = f"selecting {month_label} invoice document type"
        await page.locator('[name="form:tabView:j_idt34_input"]').select_option(
            value="FACTURA",
            timeout=10000,
        )

        stage = f"submitting {month_label} invoice query"
        try:
            async with page.expect_response(
                lambda response: (
                    urlparse(response.url).hostname == "facturadorsri.sri.gob.ec"
                    and urlparse(response.url).path == SEARCH_PATH
                    and response.request.method == "POST"
                ),
                timeout=30000,
            ) as response_info:
                await page.locator(SEARCH_SUBMIT_SELECTOR).click(timeout=10000)
            search_response = await response_info.value
        except PlaywrightTimeoutError:
            raise SRIClientError("SRI browser query did not receive a response.") from None

        if not search_response.ok:
            raise SRIClientError(
                f"SRI browser query failed (HTTP {search_response.status})."
            )
        stage = f"waiting for {month_label} invoice results"
        await search_response.finished()
        await page.wait_for_function(
            "() => !window.PrimeFaces?.ajax?.Queue "
            "|| typeof window.PrimeFaces.ajax.Queue.isEmpty !== 'function' "
            "|| window.PrimeFaces.ajax.Queue.isEmpty()",
            timeout=15000,
        )
        stage = f"reading {month_label} invoice table"
        table = page.locator(TABLE_SELECTOR)
        await table.wait_for(state="attached", timeout=15000)
        visible_count, visible_total, monthly_totals = await _read_visible_sales_summary(
            table,
            start_date,
            end_date,
        )

        paginator = page.locator(
            '[id^="form:tabView:dataTableComprobantes_paginator"]'
        ).first
        pagination_present = await paginator.count() > 0
        next_page = paginator.locator(".ui-paginator-next") if pagination_present else None
        more_pages_available = False
        if next_page is not None and await next_page.count() > 0:
            next_classes = (await next_page.get_attribute("class")) or ""
            aria_disabled = await next_page.get_attribute("aria-disabled")
            more_pages_available = (
                "ui-state-disabled" not in next_classes
                and aria_disabled != "true"
            )
        month_key = start_date.strftime("%Y-%m")
        monthly_totals.setdefault(month_key, Decimal("0"))
        return (
            visible_count,
            visible_total,
            monthly_totals,
            pagination_present,
            more_pages_available,
        )
    except SRIClientError:
        raise
    except PlaywrightError as error:
        raise SRIClientError(
            f"SRI browser query failed during {stage} "
            f"({_safe_network_error_summary(error)})."
        ) from None


async def _query_monthly_sales_totals(
    page: Any,
    start_date: date,
    end_date: date,
) -> tuple[int, Decimal, dict[str, Decimal], bool, bool]:
    stage = "opening invoice query page"
    try:
        await page.goto(SEARCH_URL, wait_until="domcontentloaded", timeout=30000)
        current_url = urlparse(page.url)
        if (
            current_url.hostname != "facturadorsri.sri.gob.ec"
            or current_url.path != SEARCH_PATH
        ):
            raise SRIClientError("SRI browser did not open the invoice query page.")

        visible_count = 0
        visible_total = Decimal("0")
        monthly_totals: dict[str, Decimal] = {}
        pagination_present = False
        more_pages_available = False
        for month_start, month_end in _month_ranges(start_date, end_date):
            (
                month_count,
                month_total,
                month_totals,
                month_pagination_present,
                month_more_pages_available,
            ) = await _query_visible_sales_period(page, month_start, month_end)
            visible_count += month_count
            visible_total += month_total
            monthly_totals.update(month_totals)
            pagination_present = pagination_present or month_pagination_present
            more_pages_available = more_pages_available or month_more_pages_available
        return (
            visible_count,
            visible_total,
            monthly_totals,
            pagination_present,
            more_pages_available,
        )
    except SRIClientError:
        raise
    except PlaywrightError as error:
        raise SRIClientError(
            f"SRI browser query failed during {stage} "
            f"({_safe_network_error_summary(error)})."
        ) from None


async def _has_visible_element(page: Any, selector: str) -> bool:
    return await page.locator(f"{selector}:visible").count() > 0


def _aggregate_visible_rows(
    rows: list[list[str]],
    start_date: date,
    end_date: date,
    total_column_index: int = 6,
    date_column_index: int = 0,
) -> tuple[int, Decimal, dict[str, Decimal]]:
    visible_count = 0
    visible_total = Decimal("0")
    monthly_totals: dict[str, Decimal] = {}
    for row_number, cells in enumerate(rows, start=1):
        if len(cells) <= max(total_column_index, date_column_index):
            continue
        invoice_date = _parse_invoice_date(cells[date_column_index])
        if not start_date <= invoice_date <= end_date:
            continue
        try:
            amount = _parse_total(cells[total_column_index])
        except SRIClientError:
            raise SRIClientError(
                "SRI browser query returned an invalid visible total "
                f"(row={row_number}, cell={total_column_index + 1}, "
                f"cells={len(cells)}, "
                f"pattern={_safe_value_pattern(cells[total_column_index])!r})."
            ) from None
        visible_count += 1
        visible_total += amount
        month_key = invoice_date.strftime("%Y-%m")
        monthly_totals[month_key] = monthly_totals.get(month_key, Decimal("0")) + amount
    return visible_count, visible_total, monthly_totals


async def _start_browser():
    playwright = await async_playwright().start()
    try:
        browser = await playwright.chromium.launch(
            headless=True,
            args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
        )
    except PlaywrightError:
        await playwright.stop()
        raise
    return playwright, browser


async def _sign_in(page: Any, username: str, password: str) -> dict[str, Any]:
    home_statuses: list[int] = []
    login_submit_statuses: list[int] = []
    stage = "registering SRI response diagnostics"

    def capture_home_status(response: Any) -> None:
        parsed = urlparse(response.url)
        request = response.request
        if (
            parsed.hostname == "facturadorsri.sri.gob.ec"
            and parsed.path == LOGIN_PATH
            and getattr(request, "method", "") == "POST"
        ):
            login_submit_statuses.append(response.status)
        if (
            parsed.hostname == "facturadorsri.sri.gob.ec"
            and parsed.path == HOME_PATH
            and getattr(request, "resource_type", "") == "document"
        ):
            home_statuses.append(response.status)

    try:
        page.on("response", capture_home_status)
        stage = "opening SRI login page"
        await page.goto(LOGIN_URL, wait_until="domcontentloaded", timeout=30000)
        stage = "filling SRI username"
        await page.locator(USERNAME_SELECTOR).fill(username, timeout=10000)
        stage = "filling SRI password"
        await page.locator(PASSWORD_SELECTOR).fill(password, timeout=10000)
        stage = "submitting SRI login"
        await page.locator(SUBMIT_SELECTOR).first.click(timeout=15000)

        stage = "waiting for authenticated SRI home page"
        try:
            await page.wait_for_url(
                lambda current_url: (
                    urlparse(str(current_url)).hostname == "facturadorsri.sri.gob.ec"
                    and urlparse(str(current_url)).path == HOME_PATH
                ),
                timeout=20000,
            ),
        except PlaywrightTimeoutError:
            pass

        stage = "checking SRI login result"
        final_url = urlparse(page.url)
        login_form_present = await page.locator(LOGIN_FORM_SELECTOR).count() > 0
        login_error_present = await _has_visible_element(page, LOGIN_ERROR_SELECTOR)
        captcha_present = await _has_visible_element(page, CAPTCHA_SELECTOR)
        home_page_reached = (
            final_url.hostname == "facturadorsri.sri.gob.ec"
            and final_url.path == HOME_PATH
            and bool(home_statuses)
            and 200 <= home_statuses[-1] < 300
            and not login_form_present
        )
        return {
            "login_confirmed": home_page_reached,
            "home_page_status": home_statuses[-1] if home_statuses else None,
            "final_path": final_url.path,
            "login_form_present": login_form_present,
            "login_submit_status": (
                login_submit_statuses[-1] if login_submit_statuses else None
            ),
            "login_error_present": login_error_present,
            "captcha_present": captcha_present,
        }
    except PlaywrightError as error:
        raise SRIClientError(
            f"SRI browser login failed during {stage} "
            f"({_safe_network_error_summary(error)})."
        ) from None


async def diagnose_sri_login_with_browser(username: str, password: str) -> dict[str, Any]:
    browser = None
    playwright = None
    try:
        playwright, browser = await _start_browser()
        page = await browser.new_page()
        return await _sign_in(page, username, password)
    except PlaywrightError as error:
        raise SRIClientError(
            f"SRI browser diagnostic failed ({_safe_network_error_summary(error)})."
        ) from None
    finally:
        cleanup_error = None
        if browser is not None:
            try:
                await browser.close()
            except PlaywrightError as error:
                cleanup_error = error
        if playwright is not None:
            await playwright.stop()
        if cleanup_error is not None:
            raise SRIClientError(
                f"SRI browser diagnostic cleanup failed "
                f"({_safe_network_error_summary(cleanup_error)})."
            ) from None


async def diagnose_sri_query_with_browser(
    username: str,
    password: str,
    start_date: date,
    end_date: date,
) -> dict[str, Any]:
    browser = None
    playwright = None
    stage = "browser startup"
    try:
        playwright, browser = await _start_browser()
        page = await browser.new_page()
        stage = "SRI login"
        login_result = await _sign_in(page, username, password)
        if not login_result["login_confirmed"]:
            return {
                "login_confirmed": False,
                "home_page_status": login_result["home_page_status"],
                "final_path": login_result["final_path"],
                "login_form_present": login_result["login_form_present"],
                "login_submit_status": login_result["login_submit_status"],
                "login_error_present": login_result["login_error_present"],
                "captcha_present": login_result["captcha_present"],
                "query_performed": False,
            }

        (
            visible_count,
            visible_total,
            monthly_totals,
            pagination_present,
            more_pages_available,
        ) = await _query_monthly_sales_totals(
            page,
            start_date,
            end_date,
        )

        return {
            "login_confirmed": True,
            "query_performed": True,
            "period_start": start_date.isoformat(),
            "period_end": end_date.isoformat(),
            "document_type": "FACTURA",
            "visible_invoice_count": visible_count,
            "visible_sales_total": str(visible_total.quantize(Decimal("0.01"))),
            "visible_monthly_totals": {
                month: str(total.quantize(Decimal("0.01")))
                for month, total in sorted(monthly_totals.items())
            },
            "pagination_present": pagination_present,
            "more_pages_available": more_pages_available,
            "pagination_complete": False,
        }
    except SRIClientError:
        raise
    except PlaywrightError as error:
        raise SRIClientError(
            f"SRI browser query failed during {stage} "
            f"({_safe_network_error_summary(error)})."
        ) from None
    finally:
        active_error = sys.exc_info()[1]
        cleanup_errors: list[PlaywrightError] = []
        if browser is not None:
            try:
                await browser.close()
            except PlaywrightError as error:
                cleanup_errors.append(error)
        if playwright is not None:
            try:
                await playwright.stop()
            except PlaywrightError as error:
                cleanup_errors.append(error)
        if cleanup_errors:
            cleanup_summary = " -> ".join(
                _safe_network_error_summary(error) for error in cleanup_errors
            )
            if active_error is not None:
                raise SRIClientError(
                    f"{active_error} Cleanup also failed ({cleanup_summary})."
                ) from None
            raise SRIClientError(
                f"SRI browser diagnostic cleanup failed ({cleanup_summary})."
            ) from None


async def consult_sri_sales_totals_with_browser(
    username: str,
    password: str,
    start_date: date,
    end_date: date,
) -> tuple[int, Decimal, dict[str, Decimal]]:
    browser = None
    playwright = None
    stage = "browser startup"
    try:
        playwright, browser = await _start_browser()
        page = await browser.new_page()
        stage = "SRI login"
        login_result = await _sign_in(page, username, password)
        if not login_result["login_confirmed"]:
            raise SRIClientError("SRI browser login was not confirmed.")

        visible_count, visible_total, monthly_totals, _, _ = (
            await _query_monthly_sales_totals(
                page,
                start_date,
                end_date,
            )
        )
        return (
            visible_count,
            visible_total,
            monthly_totals,
        )
    except SRIClientError:
        raise
    except PlaywrightError as error:
        raise SRIClientError(
            f"SRI browser consultation failed during {stage} "
            f"({_safe_network_error_summary(error)})."
        ) from None
    finally:
        active_error = sys.exc_info()[1]
        cleanup_errors: list[PlaywrightError] = []
        if browser is not None:
            try:
                await browser.close()
            except PlaywrightError as error:
                cleanup_errors.append(error)
        if playwright is not None:
            try:
                await playwright.stop()
            except PlaywrightError as error:
                cleanup_errors.append(error)
        if cleanup_errors:
            cleanup_summary = " -> ".join(
                _safe_network_error_summary(error) for error in cleanup_errors
            )
            if active_error is not None:
                raise SRIClientError(
                    f"{active_error} Cleanup also failed ({cleanup_summary})."
                ) from None
            raise SRIClientError(
                f"SRI browser consultation cleanup failed ({cleanup_summary})."
            ) from None
