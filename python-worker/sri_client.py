"""Short-lived asynchronous client for the SRI Facturador JSF interface."""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass
from datetime import date
from html.parser import HTMLParser
from time import monotonic
from typing import Any
from urllib.parse import urljoin, urlparse
import xml.etree.ElementTree as ElementTree

import httpx

BASE_URL = "https://facturadorsri.sri.gob.ec/portal-facturadorsri-internet"
LOGIN_URL = f"{BASE_URL}/login.html"
SEARCH_URL = f"{BASE_URL}/pages/consultas/consultaComprobantesElectronicos.html"
TIMEOUT = httpx.Timeout(30.0, connect=10.0)
logger = logging.getLogger(__name__)


class SRIClientError(Exception):
    """Safe-to-return error; never includes server responses or credentials."""


@dataclass(frozen=True)
class InvoiceRecord:
    date: str
    document_type: str
    number: str
    identification: str
    name: str
    access_key: str
    total: str
    action_field: str


class _ViewStateParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.value: str | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attributes = dict(attrs)
        if (
            tag.lower() == "input"
            and attributes.get("name") == "javax.faces.ViewState"
            and attributes.get("value") is not None
        ):
            self.value = attributes["value"]


class _LoginFormParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.view_state: str | None = None
        self.submit_id: str | None = None
        self._in_login_form = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attributes = dict(attrs)
        if tag.lower() == "form":
            self._in_login_form = attributes.get("id") == "loginForm"
        if not self._in_login_form:
            return

        if (
            tag.lower() == "input"
            and attributes.get("name") == "javax.faces.ViewState"
            and attributes.get("value") is not None
        ):
            self.view_state = attributes["value"]

        is_submit = tag.lower() == "button" or (
            tag.lower() == "input"
            and (attributes.get("type") or "").lower() in {"submit", "image"}
        )
        element_id = attributes.get("id")
        if is_submit and element_id and attributes.get("name") == element_id:
            self.submit_id = element_id

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "form":
            self._in_login_form = False


class _VisibleTextParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self._hidden_depth = 0

    def handle_starttag(self, tag: str, _attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() in {"script", "style"}:
            self._hidden_depth += 1

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() in {"script", "style"} and self._hidden_depth:
            self._hidden_depth -= 1

    def handle_data(self, data: str) -> None:
        if not self._hidden_depth:
            text = " ".join(data.split())
            if text:
                self.parts.append(text)


class _InvoiceTableParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.records: list[InvoiceRecord] = []
        self._row: dict[str, Any] | None = None
        self._cell: list[str] | None = None
        self._action_fields: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attributes = dict(attrs)
        if tag.lower() == "tr":
            self._row = {"cells": [], "has_data_cells": False}
            self._action_fields = []
        if self._row is None:
            return
        if tag.lower() in {"td", "th"}:
            self._cell = []
            if tag.lower() == "td":
                self._row["has_data_cells"] = True
        field = attributes.get("name") or attributes.get("id")
        if field and re.match(r"form:tabView:dataTableComprobantes:\d+:", field):
            self._action_fields.append(field)

    def handle_endtag(self, tag: str) -> None:
        normalized_tag = tag.lower()
        if self._row is None:
            return
        if normalized_tag in {"td", "th"} and self._cell is not None:
            self._row["cells"].append(" ".join("".join(self._cell).split()))
            self._cell = None
        if normalized_tag == "tr":
            self._finish_row()
            self._row = None
            self._cell = None
            self._action_fields = []

    def handle_data(self, data: str) -> None:
        if self._row is None:
            return
        if self._cell is not None:
            self._cell.append(data)

    def _finish_row(self) -> None:
        cells = self._row["cells"]
        if not self._row["has_data_cells"] or len(cells) < 7 or not any(cells):
            return
        index = len(self.records)
        action_prefix = f"form:tabView:dataTableComprobantes:{index}:"
        action = next(
            (field for field in self._action_fields if field.startswith(action_prefix)),
            None,
        )
        if action is None:
            raise SRIClientError("SRI invoice row does not expose its XML action.")
        self.records.append(
            InvoiceRecord(
                date=cells[0],
                document_type=cells[1],
                number=cells[2],
                identification=cells[3],
                name=cells[4],
                access_key=cells[5],
                total=cells[6],
                action_field=action,
            )
        )


def _xml_root(content: str | bytes) -> ElementTree.Element:
    try:
        return ElementTree.fromstring(content)
    except (ElementTree.ParseError, TypeError):
        raise SRIClientError("SRI returned an invalid JSF XML response.") from None


def _find_update(root: ElementTree.Element, update_id: str) -> str | None:
    for node in root.iter():
        if node.tag.rsplit("}", 1)[-1] == "update" and node.attrib.get("id") == update_id:
            return node.text
    return None


def _safe_network_error_summary(error: BaseException) -> str:
    error_types: list[str] = []
    error_numbers: list[int] = []
    current: BaseException | None = error
    seen: set[int] = set()

    while current is not None and id(current) not in seen and len(error_types) < 4:
        seen.add(id(current))
        error_types.append(type(current).__name__)
        error_number = getattr(current, "errno", None)
        if isinstance(error_number, int) and not isinstance(error_number, bool):
            error_numbers.append(error_number)
        current = current.__cause__ or current.__context__

    summary = " -> ".join(error_types)
    if error_numbers:
        summary += f"; errno={error_numbers[-1]}"
    return summary


class SRIInvoiceClient:
    """A one-operation SRI session. Cookies and ViewState live only in memory."""

    def __init__(
        self,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._http = httpx.AsyncClient(
            timeout=TIMEOUT,
            follow_redirects=True,
            transport=transport,
            headers={"User-Agent": "SYSCOMSA invoice consultation service"},
        )
        self._view_state: str | None = None

    async def __aenter__(self) -> "SRIInvoiceClient":
        return self

    async def __aexit__(self, *_: object) -> None:
        await self._http.aclose()

    async def probe_login_page(self) -> dict[str, Any]:
        started_at = monotonic()
        try:
            response = await self._http.get(LOGIN_URL)
        except httpx.HTTPError as error:
            return {
                "reachable": False,
                "error": type(error).__name__,
                "elapsed_ms": round((monotonic() - started_at) * 1000),
            }

        parser = _ViewStateParser()
        if response.is_success and "html" in response.headers.get("content-type", "").lower():
            parser.feed(response.text)
        return {
            "reachable": response.is_success,
            "status_code": response.status_code,
            "content_type": response.headers.get("content-type", ""),
            "viewstate_present": parser.value is not None,
            "elapsed_ms": round((monotonic() - started_at) * 1000),
        }

    async def _login_and_get_home(
        self,
        username: str,
        password: str,
    ) -> httpx.Response:
        request_stage = "login page request"
        try:
            page = await self._http.get(LOGIN_URL)
            page.raise_for_status()
            parser = _LoginFormParser()
            parser.feed(page.text)
            if not parser.view_state:
                raise SRIClientError("SRI login page did not provide JSF ViewState.")
            if not parser.submit_id:
                raise SRIClientError("SRI login page did not provide its submit control.")

            request_stage = "login form submission"
            response = await self._http.post(
                LOGIN_URL,
                data={
                    "javax.faces.partial.ajax": "true",
                    "javax.faces.source": parser.submit_id,
                    "javax.faces.partial.execute": "@all",
                    parser.submit_id: parser.submit_id,
                    "loginForm": "loginForm",
                    "loginForm:nombreusuario": username,
                    "loginForm:passwordInput": password,
                    "javax.faces.ViewState": parser.view_state,
                },
                headers={"Faces-Request": "partial/ajax"},
            )
            response.raise_for_status()
        except httpx.HTTPStatusError as error:
            status_code = error.response.status_code
            logger.warning(
                "SRI %s returned HTTP %s.",
                request_stage,
                status_code,
            )
            raise SRIClientError(
                f"SRI {request_stage} failed (HTTP {status_code})."
            ) from None
        except httpx.TimeoutException as error:
            logger.warning(
                "SRI %s timed out (%s).",
                request_stage,
                type(error).__name__,
            )
            raise SRIClientError(f"SRI {request_stage} timed out.") from None
        except httpx.RequestError as error:
            logger.warning(
                "SRI %s failed due to a network error (%s).",
                request_stage,
                type(error).__name__,
            )
            raise SRIClientError(
                f"SRI {request_stage} failed due to a network error."
            ) from None
        except httpx.HTTPError:
            logger.warning(
                "SRI %s failed due to an HTTP client error.",
                request_stage,
            )
            raise SRIClientError(
                f"SRI {request_stage} failed."
            ) from None

        root = _xml_root(response.content)
        redirect = next(
            (node.attrib.get("url") for node in root.iter()
             if node.tag.rsplit("}", 1)[-1] == "redirect"),
            None,
        )
        if not redirect:
            update_ids = sorted({
                node.attrib["id"]
                for node in root.iter()
                if node.tag.rsplit("}", 1)[-1] == "update" and "id" in node.attrib
            })
            root_tag = root.tag.rsplit("}", 1)[-1]
            login_update = next(
                (
                    node.text or ""
                    for node in root.iter()
                    if node.tag.rsplit("}", 1)[-1] == "update"
                    and node.attrib.get("id") == "loginForm:login"
                ),
                "",
            )
            message_parser = _VisibleTextParser()
            message_parser.feed(login_update)
            login_message = " ".join(message_parser.parts)
            for secret in (username, password):
                if secret:
                    login_message = login_message.replace(secret, "[redacted]")
            login_message = login_message[:240]
            logger.warning(
                "SRI login returned HTTP %s without redirect; response root=%s, update_ids=%s.",
                response.status_code,
                root_tag,
                update_ids,
            )
            response_summary = f"root={root_tag}, update_ids={','.join(update_ids) or 'none'}"
            message_summary = f" SRI message: {login_message}" if login_message else ""
            raise SRIClientError(
                "SRI did not confirm the automated login "
                f"(HTTP {response.status_code}; {response_summary}). "
                f"{message_summary or 'The credentials may still work in a browser; inspect the SRI login response.'}"
            )
        redirect_url = urljoin(f"{BASE_URL}/", redirect)
        parsed_redirect = urlparse(redirect_url)
        if parsed_redirect.netloc != urlparse(BASE_URL).netloc or not parsed_redirect.path.endswith(
            "/pages/inicio.html"
        ):
            raise SRIClientError("SRI rejected the login or returned an unexpected response.")

        return await self._get_page(redirect_url, "home page")

    async def diagnose_login(self, username: str, password: str) -> dict[str, Any]:
        home_page = await self._login_and_get_home(username, password)
        final_path = urlparse(str(home_page.url)).path
        login_parser = _LoginFormParser()
        if "html" in home_page.headers.get("content-type", "").lower():
            login_parser.feed(home_page.text)
        login_form_present = login_parser.submit_id is not None
        return {
            "home_page_reached": home_page.is_success,
            "home_page_status": home_page.status_code,
            "content_type": home_page.headers.get("content-type", ""),
            "final_path": final_path,
            "login_form_present": login_form_present,
        }

    async def login(self, username: str, password: str) -> None:
        await self._login_and_get_home(username, password)
        consultation_page = await self._get_page(SEARCH_URL, "consultation page")
        parser = _ViewStateParser()
        parser.feed(consultation_page.text)
        self._view_state = parser.value
        if not self._view_state:
            raise SRIClientError("SRI consultation page did not provide JSF ViewState.")

    async def _get_page(self, url: str, page_name: str) -> httpx.Response:
        try:
            response = await self._http.get(url)
            response.raise_for_status()
            return response
        except httpx.HTTPStatusError as error:
            status_code = error.response.status_code
            logger.warning("SRI %s request returned HTTP %s.", page_name, status_code)
            raise SRIClientError(
                f"SRI {page_name} request failed (HTTP {status_code})."
            ) from None
        except httpx.TimeoutException as error:
            error_type = type(error).__name__
            logger.warning("SRI %s request timed out (%s).", page_name, error_type)
            raise SRIClientError(
                f"SRI {page_name} request timed out ({error_type})."
            ) from None
        except httpx.RequestError as error:
            error_summary = _safe_network_error_summary(error)
            logger.warning(
                "SRI %s request failed due to a network error (%s).",
                page_name,
                error_summary,
            )
            raise SRIClientError(
                f"SRI {page_name} request failed due to a network error ({error_summary})."
            ) from None
        except httpx.HTTPError:
            logger.warning("SRI %s request failed due to an HTTP client error.", page_name)
            raise SRIClientError(
                f"SRI {page_name} request failed due to an HTTP client error."
            ) from None

    async def search(self, start_date: date, end_date: date) -> list[InvoiceRecord]:
        if not self._view_state:
            raise SRIClientError("SRI session is not authenticated.")
        fields = self._search_fields(start_date, end_date)
        try:
            response = await self._http.post(
                SEARCH_URL,
                data=fields,
                headers={"Faces-Request": "partial/ajax"},
            )
            response.raise_for_status()
        except httpx.HTTPError:
            raise SRIClientError("SRI invoice search request failed.") from None

        root = _xml_root(response.content)
        update = _find_update(root, "form:tabView:dataTableComprobantes")
        state = _find_update(root, "javax.faces.ViewState")
        if state:
            self._view_state = state
        if update is None:
            raise SRIClientError("SRI response did not include the invoice table.")
        parser = _InvoiceTableParser()
        parser.feed(update)
        return parser.records

    async def download_xml(
        self,
        record: InvoiceRecord,
        start_date: date,
        end_date: date,
    ) -> str:
        if not self._view_state:
            raise SRIClientError("SRI session is not authenticated.")
        fields = self._search_fields(start_date, end_date)
        fields[record.action_field] = record.action_field
        try:
            response = await self._http.post(
                SEARCH_URL,
                data=fields,
                headers={"Faces-Request": "partial/ajax"},
            )
            response.raise_for_status()
        except httpx.HTTPError:
            raise SRIClientError("SRI XML download request failed.") from None

        content_type = response.headers.get("content-type", "").split(";", 1)[0].strip().lower()
        disposition = response.headers.get("content-disposition", "").lower()
        if content_type not in {"application/xml", "text/xml"} or "attachment" not in disposition:
            raise SRIClientError("SRI did not return an XML attachment for this invoice.")
        try:
            xml_text = response.content.decode(response.encoding or "utf-8-sig")
            ElementTree.fromstring(xml_text)
        except (UnicodeError, ElementTree.ParseError):
            raise SRIClientError("SRI returned an invalid invoice XML attachment.") from None
        return xml_text

    def _search_fields(self, start_date: date, end_date: date) -> dict[str, str]:
        return {
            "javax.faces.partial.ajax": "true",
            "javax.faces.source": "form:tabView:j_idt37",
            "javax.faces.partial.execute": "@all",
            "javax.faces.partial.render": "form:tabView:dataTableComprobantes",
            "form:tabView:j_idt37": "form:tabView:j_idt37",
            "form": "form",
            "form:tabView:clnFechaInicio_input": start_date.strftime("%d/%m/%Y"),
            "form:tabView:j_idt30": "",
            "form:tabView:j_idt32_input": end_date.strftime("%d/%m/%Y"),
            "form:tabView:j_idt34_focus": "",
            "form:tabView:j_idt34_input": "FACTURA",
            "form:tabView_activeIndex": "0",
            "form:tags": "",
            "form:correosAnulacion": "",
            "javax.faces.ViewState": self._view_state or "",
        }
