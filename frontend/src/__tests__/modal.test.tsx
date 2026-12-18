import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, expect, it } from "vitest";
import { Modal } from "../components/ui";

function Page() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Adjust</button>
      {open && (
        <Modal title="Adjust stock" submitLabel="Save" onClose={() => setOpen(false)} onSubmit={() => {}}>
          <label>Reason<input data-autofocus /></label>
        </Modal>
      )}
    </>
  );
}

beforeEach(async () => {
  render(<Page />);
  await userEvent.click(screen.getByText("Adjust"));
});

it("is named by its title, focuses the first field, and returns focus when closed", async () => {
  expect(screen.getByRole("dialog", { name: "Adjust stock" })).toBeInTheDocument();
  expect(screen.getByLabelText("Reason")).toHaveFocus();
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByText("Adjust")).toHaveFocus();
});

it("stays open when a press that began inside ends on the backdrop", () => {
  const dialog = screen.getByRole("dialog");
  fireEvent.mouseDown(screen.getByLabelText("Reason"));
  fireEvent.click(dialog);
  expect(dialog).toBeInTheDocument();
  fireEvent.mouseDown(dialog);
  fireEvent.click(dialog);
  expect(dialog).not.toBeInTheDocument();
});
