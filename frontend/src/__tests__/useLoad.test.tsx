import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it } from "vitest";
import { useLoad } from "../components/ui";

type Pending = { resolve: (v: string) => void; reject: (e: unknown) => void };

function setup() {
  const requests: Record<string, Pending> = {};
  function Search() {
    const [q, setQ] = useState("a");
    const { data, error, loading } = useLoad(
      () => new Promise<string>((resolve, reject) => { requests[q] = { resolve, reject }; }), [q],
    );
    return <><button onClick={() => setQ("ab")}>type</button><p>{`${data}|${error}|${loading}`}</p></>;
  }
  render(<Search />);
  return requests;
}

it("ignores a slow reply to an earlier search", async () => {
  const requests = setup();
  await userEvent.click(screen.getByText("type"));
  await act(async () => requests.ab.resolve("new"));
  await act(async () => requests.a.resolve("old"));
  expect(screen.getByText("new|null|false")).toBeInTheDocument();
});

it("ignores a late error from an earlier search and stays loading until the current one ends", async () => {
  const requests = setup();
  await userEvent.click(screen.getByText("type"));
  await act(async () => requests.a.reject("old failure"));
  expect(screen.getByText("null|null|true")).toBeInTheDocument();
  await act(async () => requests.ab.resolve("new"));
  expect(screen.getByText("new|null|false")).toBeInTheDocument();
});
