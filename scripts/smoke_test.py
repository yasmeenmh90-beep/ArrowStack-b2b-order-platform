"""Browser smoke test of the full customer -> staff -> admin flow.

Prereqs: API on :8000 with fresh seed data, Vite dev server on :5173,
`pip install playwright && playwright install chromium`.
Run from the repo root: python scripts/smoke_test.py
Screenshots are written to docs/screenshots/.
"""
import os

from playwright.sync_api import expect, sync_playwright

OUT = os.path.join(os.path.dirname(__file__), "..", "docs", "screenshots")
BASE = os.environ.get("BASE_URL", "http://localhost:5173")
os.makedirs(OUT, exist_ok=True)
errors: list[str] = []


def shot(page, name):
    page.wait_for_timeout(250)
    page.screenshot(path=os.path.join(OUT, f"{name}.png"))


def sign_in_as(page, demo_name):
    page.goto(f"{BASE}/login")
    page.locator("button.demo", has_text=demo_name).click()
    page.wait_for_selector(".sidebar")
    page.wait_for_load_state("networkidle")


def sign_out(page):
    page.get_by_role("button", name="Sign out").click()
    page.wait_for_url("**/login")


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_context(viewport={"width": 1440, "height": 900}).new_page()
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

    page.goto(f"{BASE}/login")
    page.wait_for_load_state("networkidle")
    shot(page, "01-login")

    # Customer: add to cart with the stepper, place order
    sign_in_as(page, "Carla")
    shot(page, "02-catalog")
    cards = page.locator("article.product")
    print("catalog cards:", cards.count())
    first = cards.nth(0)
    for _ in range(3):
        first.get_by_role("button", name="Increase").click()
    first.get_by_role("button", name="Add to cart").click()
    expect(page.locator(".toast").first).to_contain_text("Added 4")
    cards.nth(3).get_by_role("button", name="Add to cart").click()
    page.wait_for_timeout(400)
    print("sidebar cart count:", page.locator(".nav-count").inner_text())
    page.get_by_role("link", name="Cart").first.click()
    page.wait_for_selector(".cart-line")
    page.fill("textarea", "PO-7781, deliver to back entrance before 8am")
    shot(page, "03-cart")
    page.get_by_role("button", name="Place order").click()
    page.wait_for_selector("h1:has-text('ORD-')")
    order_url = page.url
    print("placed:", page.inner_text("h1"))
    shot(page, "04-order-customer")
    sign_out(page)

    # Staff: dashboard, approve (modal), ship
    sign_in_as(page, "Sam")
    shot(page, "05-dashboard")
    page.goto(order_url)
    page.wait_for_selector("h1:has-text('ORD-')")
    page.get_by_role("button", name="Approve order").click()
    page.locator("dialog[open]").get_by_role("button", name="Approve order").click()
    page.wait_for_selector("button:has-text('Mark as shipped')")
    page.get_by_role("button", name="Mark as shipped").click()
    page.locator("dialog[open]").get_by_role("button", name="Mark as shipped").click()
    page.wait_for_selector("button:has-text('Mark as delivered')")
    shot(page, "06-order-staff")

    # Staff: stock adjustment via modal
    page.goto(f"{BASE}/admin/products")
    page.wait_for_selector("table")
    page.get_by_role("button", name="Adjust stock").nth(1).click()
    dlg = page.locator("dialog[open]")
    dlg.get_by_label("Quantity").fill("20")
    dlg.get_by_label("Reason").fill("Supplier delivery")
    shot(page, "07a-stock-modal")
    dlg.get_by_role("button", name="Save adjustment").click()
    expect(page.locator(".toast").last).to_contain_text("increased by 20")
    shot(page, "07-products-stock")
    sign_out(page)

    # Admin: record payment, audit log, accounts
    sign_in_as(page, "Alice")
    page.goto(f"{BASE}/invoices")
    page.get_by_role("button", name="Record payment").click()
    page.locator("dialog[open]").get_by_role("button", name="Record payment").click()
    expect(page.locator(".toast").last).to_contain_text("Payment recorded")
    shot(page, "08-invoices")
    page.goto(f"{BASE}/admin/audit")
    page.wait_for_selector("table")
    shot(page, "09-audit-log")
    page.goto(f"{BASE}/admin/accounts")
    page.wait_for_selector("table")
    shot(page, "10-users-companies")
    sign_out(page)

    # Tenant isolation as seen in the UI
    sign_in_as(page, "Noah")
    page.goto(f"{BASE}/admin/audit")
    page.wait_for_load_state("networkidle")
    print("customer at /admin/audit ->", page.url)
    page.goto(order_url)
    page.wait_for_selector(".alert.error")
    print("other company's order ->", page.inner_text(".alert.error"))

    # Mobile layout
    mobile = browser.new_context(viewport={"width": 390, "height": 844}).new_page()
    mobile.goto(f"{BASE}/login")
    mobile.locator("button.demo", has_text="Sam").click()
    mobile.wait_for_selector(".pipeline")
    mobile.wait_for_load_state("networkidle")
    shot(mobile, "11-mobile-dashboard")
    browser.close()

real = [e for e in errors if "401" not in e and "404" not in e]
print("console errors:", real)
