"""Browser smoke test of the full customer -> staff -> admin flow.

Prereqs: API on :8000 with fresh seed data, Vite dev server on :5173,
`pip install playwright && playwright install chromium`.
Run from the repo root: python scripts/smoke_test.py
"""
import sys
from playwright.sync_api import sync_playwright
import os
OUT = os.path.join(os.path.dirname(__file__), "..", "docs", "screenshots")
BASE = "http://localhost:5173"
errors = []
def login(page, email):
    page.goto(f"{BASE}/login")
    page.fill("input[type=email]", email)
    page.fill("input[type=password]", "Password123!")
    page.click("button.btn.primary")
    page.wait_for_load_state("networkidle")

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 1360, "height": 860})
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.goto(f"{BASE}/login"); page.wait_for_load_state("networkidle")
    page.screenshot(path=f"{OUT}/01-login.png")

    # customer flow
    login(page, "buyer@cedarcafe.test")
    page.screenshot(path=f"{OUT}/02-catalog.png")
    cards = page.locator(".card.product")
    print("catalog cards:", cards.count())
    cards.nth(0).locator("input.qty").fill("4"); cards.nth(0).locator("button.primary").click()
    page.wait_for_selector(".alert.success"); print("flash:", page.inner_text(".alert"))
    cards.nth(2).locator("button.primary").click(); page.wait_for_timeout(400)
    page.goto(f"{BASE}/cart"); page.wait_for_load_state("networkidle")
    page.fill("textarea", "PO-7781 — deliver to back entrance")
    page.screenshot(path=f"{OUT}/03-cart.png")
    page.click("text=Place order"); page.wait_for_selector("h1:has-text(\"ORD-\")")
    print("order page:", page.inner_text("h1"))
    page.screenshot(path=f"{OUT}/04-order-customer.png")
    order_url = page.url
    page.click("text=Sign out")

    # staff approves + ships
    login(page, "staff@arrowdistrib.test")
    page.screenshot(path=f"{OUT}/05-dashboard.png")
    page.goto(order_url); page.wait_for_load_state("networkidle")
    page.click("text=Approve & invoice"); page.wait_for_selector("text=Mark shipped")
    page.click("text=Mark shipped"); page.wait_for_selector("text=Mark delivered")
    page.screenshot(path=f"{OUT}/06-order-staff.png")
    page.goto(f"{BASE}/admin/products"); page.wait_for_load_state("networkidle")
    page.screenshot(path=f"{OUT}/07-products-stock.png")
    page.click("text=Sign out")

    # admin pays invoice, views audit
    login(page, "admin@arrowdistrib.test")
    page.goto(f"{BASE}/invoices"); page.wait_for_load_state("networkidle")
    page.on("dialog", lambda d: d.accept())
    page.click("text=Mark paid"); page.wait_for_timeout(600)
    page.screenshot(path=f"{OUT}/08-invoices.png")
    page.goto(f"{BASE}/admin/audit"); page.wait_for_load_state("networkidle")
    page.screenshot(path=f"{OUT}/09-audit-log.png")
    page.goto(f"{BASE}/admin/accounts"); page.wait_for_load_state("networkidle")
    page.screenshot(path=f"{OUT}/10-users-companies.png")

    # role guard: customer hitting admin URL is redirected
    page.click("text=Sign out"); login(page, "buyer@northwind.test")
    page.goto(f"{BASE}/admin/audit"); page.wait_for_load_state("networkidle")
    print("customer at /admin/audit ->", page.url)
    page.goto(order_url); page.wait_for_load_state("networkidle")
    print("other company order ->", page.inner_text(".alert.error"))
    b.close()
print("console errors:", [e for e in errors if "401" not in e and "404" not in e])
