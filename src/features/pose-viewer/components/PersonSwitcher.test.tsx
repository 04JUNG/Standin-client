import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { PersonResult } from "../api/pose.contract";
import { PersonSwitcher } from "./PersonSwitcher";

const people = [0, 1, 2, 3].map((index) => ({ index, candidates: [{}] })) as PersonResult[];
function Picker({ disabled = false }: { disabled?: boolean }) {
  const [active, set] = useState(0);
  return (
    <PersonSwitcher
      people={people}
      active={active}
      excluded={{ 2: null }}
      selected={{ 0: "one" }}
      onPick={set}
      disabled={disabled}
    />
  );
}
const row = () => screen.getByRole("group", { name: "인물 전환" });
const picked = (id: number) =>
  expect(screen.getByRole("button", { name: new RegExp("인물 " + id + " 보기") })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
afterEach(() => {
  vi.restoreAllMocks();
});

it("ignores trackpad jitter and momentum until a fresh gesture, including a large final pulse", () => {
  let now = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  render(<Picker />);
  const scroll = (deltaY: number) => {
    now += 25;
    fireEvent.wheel(row(), { deltaY });
  };
  [3, 8, 10].forEach(scroll);
  picked(1);
  [24, 88, 100, 81, 33, 28, 10, 9, 5].forEach(scroll);
  picked(2);
  now += 200;
  scroll(50);
  picked(3);
  scroll(-50);
  picked(2);
});

it("keeps ordinary wheel notches and reverse direction responsive and releases the page at the ends", () => {
  render(<Picker />);
  expect(fireEvent.wheel(row(), { deltaY: -100 })).toBe(true);
  for (const opts of [{ ctrlKey: true }, { shiftKey: true }, { deltaX: 156 }, { metaKey: true }])
    expect(fireEvent.wheel(row(), { deltaY: 100, ...opts })).toBe(true);
  picked(1);
  for (const deltaY of [120, 120, 2])
    fireEvent.wheel(row(), { deltaY, deltaMode: deltaY === 2 ? 1 : 0 });
  picked(4);
  expect(fireEvent.wheel(row(), { deltaY: 120 })).toBe(true);
  fireEvent.wheel(row(), { deltaY: -120 });
  picked(3);
});

function pointer(type: string, x: number, y: number, pointerType = "pen") {
  fireEvent(
    row(),
    Object.assign(
      new MouseEvent("pointer" + type, { bubbles: true, button: 0, clientX: x, clientY: y }),
      { pointerId: 1, pointerType, isPrimary: true },
    ),
  );
}
it.each(["pen", "touch"])("a %s swipe moves one person and consumes only the extra tap", (type) => {
  render(<Picker />);
  pointer("down", 180, 60, type);
  pointer("up", 35, 65, type);
  fireEvent.click(screen.getByRole("button", { name: /인물 4 보기/ }), { detail: 1 });
  picked(2);
  pointer("down", 90, 20, type);
  pointer("up", 130, 100, type);
  picked(2);
  pointer("down", 20, 10, type);
  pointer("cancel", 100, 10, type);
  pointer("up", 100, 10, type);
  picked(2);
  pointer("down", 25, 10, type);
  pointer("up", 100, 10, type);
  picked(1);
  pointer("down", 55, 20, type);
  pointer("up", 56, 22, type);
  fireEvent.click(screen.getByRole("button", { name: /인물 4 보기/ }), { detail: 1 });
  picked(4);
});

it("does not switch during body edits", () => {
  render(<Picker disabled />);
  fireEvent.wheel(row(), { deltaY: 120 });
  pointer("down", 150, 70);
  pointer("up", 30, 70);
  picked(1);
});
