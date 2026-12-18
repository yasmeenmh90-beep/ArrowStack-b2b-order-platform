import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Cart from "../pages/Cart";

const cartWith = (quantity: number) => ({
  items: [{
    id: 7, product_id: 1, quantity, list_price: "10.00", discount_percent: "0", unit_price: "10.00", vat_rate: "0.2000",
    line_total: "10.00", tax_amount: "2.00",
    product: { id: 1, sku: "COF-1", name: "Coffee", category: "Beverages", stock_qty: 100, stock_status: "IN_STOCK" },
  }],
  subtotal: "10.00", tax_amount: "2.00", total: "12.00", discount_percent: "0", credit: null, warnings: [],
});
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("Cart quantity", () => {
  let quantity: number;
  let patches: number[];
  let releasePatch: () => void;

  beforeEach(() => {
    quantity = 4;
    patches = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      if (init.method === "PATCH") {
        const next = JSON.parse(init.body as string).quantity as number;
        patches.push(next);
        await new Promise<void>((r) => { releasePatch = r; });
        quantity = next;
      }
      return json(cartWith(quantity));
    }));
    render(<MemoryRouter><Cart /></MemoryRouter>);
  });

  it("saves a multi-digit quantity once and blocks checkout until it is saved", async () => {
    const box = await screen.findByRole("spinbutton");
    await userEvent.clear(box);
    await userEvent.type(box, "25");
    expect(box).toHaveValue(25);
    expect(patches).toEqual([]);
    expect(screen.getByRole("button", { name: "Updating cart…" })).toBeDisabled(); // draft not saved yet

    await userEvent.tab();
    await waitFor(() => expect(patches).toEqual([25]));
    expect(box).toHaveValue(25);
    expect(screen.getByRole("button", { name: "Updating cart…" })).toBeDisabled(); // save in flight

    releasePatch();
    await waitFor(() => expect(screen.getByRole("button", { name: "Place order" })).toBeEnabled());
    expect(box).toHaveValue(25);
  });

  it("restores the saved quantity when the box is left empty", async () => {
    const box = await screen.findByRole("spinbutton");
    await userEvent.clear(box);
    await userEvent.tab();
    expect(box).toHaveValue(4);
    expect(patches).toEqual([]);
    expect(screen.getByRole("button", { name: "Place order" })).toBeEnabled();
  });

  it("caps the quantity at the available stock", async () => {
    const box = await screen.findByRole("spinbutton");
    await userEvent.clear(box);
    await userEvent.type(box, "999{Enter}");
    await waitFor(() => expect(patches).toEqual([100]));
  });
});
