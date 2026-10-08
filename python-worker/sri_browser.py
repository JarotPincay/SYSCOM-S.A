"""One-shot browser diagnostic for the authenticated SRI login flow."""

from __future__ import annotations

from typing import Any
from urllib.parse import urlparse

from playwright.async_api import Error as PlaywrightError
from playwright.async_api import TimeoutError as PlaywrightTimeoutError
from playwright.async_api import async_playwright

try:
    from sri_client import LOGIN_URL, SRIClientError, _safe_network_error_summary
except ImportError:
    from .sri_client import LOGIN_URL, SRIClientError, _safe_network_error_summary

BASE_PATH = "/portal-facturadorsri-internet"
HOME_PATH = f"{BASE_PATH}/pages/inicio.html"
LOGIN_FORM_SELECTOR = "form#loginForm"
USERNAME_SELECTOR = f'{LOGIN_FORM_SELECTOR} input[name="loginForm:nombreusuario"]'
PASSWORD_SELECTOR = f'{LOGIN_FORM_SELECTOR} input[name="loginForm:passwordInput"]'
SUBMIT_SELECTOR = (
    f"{LOGIN_FORM_SELECTOR} button[type='submit'], "
    f"{LOGIN_FORM_SELECTOR} input[type='submit']"
)


async def diagnose_sri_login_with_browser(username: str, password: str) -> dict[str, Any]:
    browser = None
    try:
        async with async_playwright() as playwright:
            browser = await playwright.chromium.launch(
                headless=True,
                args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
            )
            page = await browser.new_page()
            home_statuses: list[int] = []

            def capture_home_status(response: Any) -> None:
                parsed = urlparse(response.url)
                if (
                    parsed.hostname == "facturadorsri.sri.gob.ec"
                    and parsed.path == HOME_PATH
                    and response.request.resource_type == "document"
                ):
                    home_statuses.append(response.status)

            page.on("response", capture_home_status)
            await page.goto(LOGIN_URL, wait_until="domcontentloaded", timeout=30000)
            await page.locator(USERNAME_SELECTOR).fill(username, timeout=10000)
            await page.locator(PASSWORD_SELECTOR).fill(password, timeout=10000)
            await page.locator(SUBMIT_SELECTOR).first.click(timeout=15000)

            try:
                await page.wait_for_url(
                    lambda current_url: (
                        urlparse(str(current_url)).hostname == "facturadorsri.sri.gob.ec"
                        and urlparse(str(current_url)).path == HOME_PATH
                    ),
                    timeout=20000,
                )
            except PlaywrightTimeoutError:
                pass

            final_url = urlparse(page.url)
            login_form_present = await page.locator(LOGIN_FORM_SELECTOR).count() > 0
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
            }
    except PlaywrightError as error:
        raise SRIClientError(
            f"SRI browser diagnostic failed ({_safe_network_error_summary(error)})."
        ) from None
    finally:
        if browser is not None:
            try:
                await browser.close()
            except PlaywrightError as error:
                raise SRIClientError(
                    f"SRI browser diagnostic cleanup failed "
                    f"({_safe_network_error_summary(error)})."
                ) from None
