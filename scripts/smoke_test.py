"""Browser smoke test: signup + approval, then the full customer -> staff -> admin order flow.

Prereqs: API on :8000 with fresh seed data, Vite dev server on :5173,
`pip install playwright && playwright install chromium`.
Run from the repo root: python scripts/smoke_test.py
Screenshots are written to docs/screenshots/.
"""
import os
import re
import sys
import tempfile

from playwright.sync_api import expect, sync_playwright

OUT = os.path.join(os.path.dirname(__file__), "..", "docs", "screenshots")
BASE = os.environ.get("BASE_URL", "http://localhost:5173")
# With EMAIL_BACKEND=console the API writes emails to its log; we read the verification link from there.
API_LOG = os.environ.get("API_LOG", "/tmp/api.log")
os.makedirs(OUT, exist_ok=True)
errors: list[str] = []


def shot(page, name):
    page.wait_for_timeout(300)
    page.screenshot(path=os.path.join(OUT, f"{name}.png"))


def sign_in_as(page, demo_name):
    page.goto(f"{BASE}/login")
    page.locator("button.demo", has_text=demo_name).click()
    page.wait_for_selector(".topbar")
    page.wait_for_load_state("networkidle")


def sign_out(page):
    page.locator(".user-btn").click()
    page.locator(".user-menu").get_by_role("button", name="Sign out").click()
    page.wait_for_url("**/login")


def modal_confirm(page, name):
    page.locator("dialog[open]").get_by_role("button", name=name, exact=True).click()
    page.wait_for_selector("dialog[open]", state="detached")


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_context(viewport={"width": 1440, "height": 900}).new_page()
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

    page.goto(f"{BASE}/login")
    page.wait_for_load_state("networkidle")
    shot(page, "01-login")

    # --- Signup: apply, get blocked while pending ---
    page.get_by_role("link", name="Apply for a trade account").click()
    page.get_by_label("Business name").fill("Riverside Bistro")
    page.get_by_label("VAT number").fill("FR44455566677")
    page.get_by_label("Delivery address").fill("3 Rue de la Rive, Lyon")
    page.get_by_label("Full name").fill("Rita Chef")
    page.get_by_label("Work email").fill("rita@riversidebistro.com")
    page.locator("input[autocomplete=new-password]").first.fill("Bistro2026")
    page.get_by_label("Confirm password").fill("Bistro2026")
    page.get_by_role("checkbox").check()
    shot(page, "12-signup")
    page.get_by_role("button", name="Submit application").click()
    page.wait_for_selector("h2:has-text('Check your inbox')")
    shot(page, "13-signup-done")
    page.get_by_role("button", name="Go to sign in").click()
    page.get_by_label("Password").fill("Bistro2026")
    page.get_by_role("button", name="Sign in", exact=True).click()
    expect(page.locator(".alert.info")).to_contain_text("Confirm your email first")
    print("unverified login ->", page.inner_text(".alert.info")[:40])

    page.wait_for_timeout(500)
    links = re.findall(r"https?://\S+/verify-email\?token=[\w.\-]+", open(API_LOG).read())
    assert links, "verification email not found in API log"
    token = links[-1].split("token=")[1]
    page.goto(f"{BASE}/verify-email?token={token}")
    page.wait_for_selector("h2:has-text('Email confirmed')")
    page.goto(f"{BASE}/login")
    page.get_by_label("Work email").fill("rita@riversidebistro.com")
    page.get_by_label("Password").fill("Bistro2026")
    page.get_by_role("button", name="Sign in", exact=True).click()
    expect(page.locator(".alert.info")).to_contain_text("Application under review")
    print("pending login ->", page.inner_text(".alert.info")[:40])

    # --- Admin approves Riverside, rejects the seeded Harbour Bakery ---
    sign_in_as(page, "Alice")
    expect(page.locator(".alert.warn")).to_contain_text("2 trade account applications")
    shot(page, "05-dashboard-admin")
    page.get_by_role("link", name="Review", exact=True).click()
    page.wait_for_selector("text=Riverside Bistro")
    shot(page, "14-applications")
    row = page.locator("tr", has_text="Riverside Bistro")
    row.get_by_role("button", name="Approve").click()
    modal_confirm(page, "Approve account")
    row = page.locator("tr", has_text="Harbour Bakery")
    row.get_by_role("button", name="Reject").click()
    page.locator("dialog[open] textarea").fill("Outside our delivery area")
    modal_confirm(page, "Reject application")
    expect(page.locator(".empty-title")).to_contain_text("No pending applications")
    sign_out(page)

    # --- Newly approved buyer can sign in ---
    page.get_by_label("Work email").fill("rita@riversidebistro.com")
    page.get_by_label("Password").fill("Bistro2026")
    page.get_by_role("button", name="Sign in", exact=True).click()
    page.wait_for_url("**/catalog")
    print("approved buyer lands on:", page.url)
    sign_out(page)

    # --- Customer order ---
    sign_in_as(page, "Carla")
    shot(page, "02-catalog")
    row = page.locator("tbody tr", has_text="Arabica Coffee Beans")
    row.locator("input.qty").fill("4")
    row.get_by_role("button", name="Add").click()
    expect(page.locator(".toast").first).to_contain_text("Added 4")
    page.locator("tbody tr", has_text="Green Tea").get_by_role("button", name="Add").click()
    page.wait_for_timeout(400)
    print("sidebar cart count:", page.locator(".nav-count").inner_text())
    page.locator(".sidebar").get_by_role("link", name="Cart").click()
    page.wait_for_selector("textarea")
    page.fill("textarea", "PO-7781, deliver to back entrance before 8am")
    expect(page.locator(".credit-box")).to_contain_text("Available")
    shot(page, "03-cart")
    page.get_by_role("button", name="Place order").click()
    page.wait_for_selector("h1:has-text('ORD-')")
    order_url = page.url
    shot(page, "04-order-customer")
    sign_out(page)

    # --- Staff approves and ships, adjusts stock ---
    sign_in_as(page, "Sam")
    shot(page, "05-dashboard")
    page.goto(order_url)
    page.wait_for_selector("h1:has-text('ORD-')")
    page.get_by_role("button", name="Approve").click()
    modal_confirm(page, "Approve")
    page.get_by_role("button", name="Mark as shipped").click()
    modal_confirm(page, "Mark as shipped")
    page.wait_for_selector("button:has-text('Mark as delivered')")
    shot(page, "06-order-staff")
    page.goto(f"{BASE}/admin/products")
    page.locator("tbody tr", has_text="Cup Lids").get_by_role("button", name="Adjust stock").click()
    dlg = page.locator("dialog[open]")
    dlg.get_by_label("Quantity").fill("20")
    dlg.get_by_label("Reason").fill("Supplier delivery")
    shot(page, "07a-stock-modal")
    modal_confirm(page, "Save adjustment")
    shot(page, "07-products-stock")

    # CSV import: a bad file is rejected with a row report, a good one imports
    csv_dir = tempfile.mkdtemp()
    bad, good = os.path.join(csv_dir, "bad.csv"), os.path.join(csv_dir, "good.csv")
    header = "sku,name,category,unit_price,vat_rate,stock_qty,low_stock_threshold\n"
    open(bad, "w").write(header + "BAD SKU,Broken,Pantry,-1,0.2,1,1\n")
    open(good, "w").write(header + "COF-DEC-1KG,Decaf Coffee Beans 1kg,Beverages,19.90,0.055,50,10\n")
    page.get_by_role("button", name="Import CSV").click()
    dlg = page.locator("dialog[open]")
    dlg.locator("input[type=file]").set_input_files(bad)
    dlg.get_by_role("button", name="Check file").click()
    expect(dlg.locator(".alert.error")).to_contain_text("Nothing has been imported")
    shot(page, "15-import-errors")
    dlg.locator("input[type=file]").set_input_files(good)
    dlg.get_by_role("button", name="Check file").click()
    expect(dlg.locator(".alert.ok")).to_contain_text("1 new")
    dlg.get_by_role("button", name="Import 1 product").click()
    page.wait_for_selector("dialog[open]", state="detached")
    expect(page.locator("tbody")).to_contain_text("Decaf Coffee Beans 1kg")
    print("csv import -> Decaf created")
    sign_out(page)

    # --- Admin records payment, checks audit log ---
    sign_in_as(page, "Alice")
    page.goto(f"{BASE}/invoices")
    page.get_by_role("button", name="Record payment").click()
    modal_confirm(page, "Record payment")
    shot(page, "08-invoices")
    with page.expect_download() as dl:
        page.get_by_role("button", name=re.compile("Download INV-")).first.click()
    pdf_path = dl.value.path()
    assert open(pdf_path, "rb").read(4) == b"%PDF", "invoice download is not a PDF"
    print("invoice pdf ->", dl.value.suggested_filename)
    page.goto(f"{BASE}/admin/audit")
    page.wait_for_selector("table")
    shot(page, "09-audit-log")
    page.goto(f"{BASE}/admin/accounts")
    page.wait_for_selector("table")
    shot(page, "10-users-companies")
    sign_out(page)

    # --- Rejected applicant sees the reason ---
    page.get_by_label("Work email").fill("owner@harbourbakery.test")
    page.get_by_label("Password").fill("Password123!")
    page.get_by_role("button", name="Sign in", exact=True).click()
    print("rejected login ->", page.inner_text(".alert.error"))

    # --- Tenant isolation ---
    sign_in_as(page, "Noah")
    page.goto(f"{BASE}/admin/audit")
    page.wait_for_load_state("networkidle")
    print("customer at /admin/audit ->", page.url)
    page.goto(order_url)
    page.wait_for_selector(".alert.error")
    print("other company's order ->", page.inner_text(".alert.error"))

    # --- Mobile ---
    mobile = browser.new_context(viewport={"width": 390, "height": 844}).new_page()
    mobile.goto(f"{BASE}/login")
    mobile.locator("button.demo", has_text="Sam").click()
    mobile.wait_for_selector(".stats")
    mobile.wait_for_load_state("networkidle")
    shot(mobile, "11-mobile-dashboard")
    browser.close()

real = [e for e in errors if "401" not in e and "403" not in e and "404" not in e]
print("console errors:", real)
if real:
    sys.exit("Smoke test failed: browser console errors")
print("SMOKE TEST PASSED")
