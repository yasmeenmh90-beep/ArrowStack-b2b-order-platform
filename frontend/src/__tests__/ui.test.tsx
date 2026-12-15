import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Badge, Pager, Segmented } from "../components/ui";

describe("Badge", () => {
  it("shows a readable label for known statuses", () => {
    render(<><Badge value="OUT_OF_STOCK" /><Badge value="PENDING" /><Badge value="CUSTOMER" /></>);
    expect(screen.getByText("Out of stock")).toHaveClass("badge", "red");
    expect(screen.getByText("Pending")).toHaveClass("amber");
    expect(screen.getByText("Buyer")).toBeInTheDocument();
  });
});

describe("Pager", () => {
  it("shows the visible range and disables Previous on the first page", async () => {
    const onPage = vi.fn();
    render(<Pager page={1} total={54} pageSize={20} onPage={onPage} noun="orders" />);
    expect(screen.getByText("Showing 1–20 of 54 orders")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onPage).toHaveBeenCalledWith(2);
  });

  it("handles the last partial page and hides buttons for a single page", () => {
    const { rerender } = render(<Pager page={3} total={54} pageSize={20} onPage={() => {}} />);
    expect(screen.getByText("Showing 41–54 of 54 results")).toBeInTheDocument();
    rerender(<Pager page={1} total={5} pageSize={20} onPage={() => {}} />);
    expect(screen.queryByRole("button", { name: "Next" })).not.toBeInTheDocument();
  });
});

describe("Segmented", () => {
  it("marks the selected option and reports changes", async () => {
    const onChange = vi.fn();
    render(<Segmented label="Status" value="PAID" onChange={onChange} options={[["", "All", 3], ["PAID", "Paid", 1]]} />);
    expect(screen.getByRole("button", { name: /^Paid/ })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: /^All/ }));
    expect(onChange).toHaveBeenCalledWith("");
  });
});
