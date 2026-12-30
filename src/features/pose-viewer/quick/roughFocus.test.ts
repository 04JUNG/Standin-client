import { it, expect } from "vitest";
import { focusAlpha, focusScene, focusSize, pickTarget } from "./roughFocus";

const size = { width: 120, height: 80 };
const people = [0, 40, 80].map((x, i) => ({
  index: [7, 0, 3][i],
  box: [x + 1, 2, x + 39, 78] as const,
  facePoints: [
    [x + 15, 15],
    [x + 25, 15],
  ] as const,
}));

function drawing(joined = false) {
  const data = new Uint8ClampedArray(size.width * size.height * 4).fill(255);
  function ink(x: number, y: number) {
    const start = (y * size.width + x) * 4;
    data.fill(0, start, start + 3);
  }
  for (const x of [20, 60, 100]) {
    for (let y = 8; y < 73; y++) ink(x, y);
    for (let i = -12; i <= 12; i++) ink(x + i, 32);
  }
  if (joined) for (let x = 20; x < 60; x++) ink(x, 32);
  return data;
}

it("keeps only separated ink, with a feathered surround and no change to the input", () => {
  const pixels = drawing();
  const scene = focusScene(people, size, pixels);
  expect(scene.targets.every((t) => t.mask)).toBe(true);
  const active = scene.targets[0];
  const before = active.mask?.slice();
  const alpha = focusAlpha(scene, active);
  expect(alpha[32 * size.width + 20]).toBe(0);
  expect(alpha[32 * size.width + 60]).toBe(255);
  expect(alpha.some((n) => n > 0 && n < 255)).toBe(true);
  expect(active.mask).toEqual(before);
  expect(pixels).toEqual(drawing());
});

it("separates figures touching a common horizontal panel border", () => {
  const pixels = drawing();
  for (let i = 120 * 72; i < 120 * 73; i++) pixels.fill(0, i * 4, i * 4 + 3);
  const scene = focusScene(people, size, pixels);
  expect(scene.targets.every((t) => t.mask)).toBe(true);
  expect(scene.targets[0].mask?.[120 * 72 + 20]).toBe(0);
});

it("falls back per person when lines join two faces, keeping the third mask", () => {
  const scene = focusScene(people, size, drawing(true));
  expect(scene.targets.map((t) => !!t.mask)).toEqual([false, false, true]);
  const alpha = focusAlpha(scene, scene.targets[0]);
  expect(alpha[15 * 120 + 20]).toBe(0);
  expect(alpha[15 * 120 + 60]).toBe(255);
  expect(alpha[60 * 120 + 20]).toBe(255);
  expect(pickTarget(scene, 60, 15, 7)).toBe(0);
  expect(pickTarget(scene, 100, 60, 0)).toBe(3);
});

it("prioritizes actual face points over overlapping boxes and cycles in the shared area", () => {
  const scene = focusScene(
    people.slice(0, 2).map((p) => ({ ...p, box: [0, 0, 80, 80] })),
    size,
  );
  expect(pickTarget(scene, 20, 15, 7)).toBe(7);
  expect(pickTarget(scene, 60, 15, 7)).toBe(0);
  expect(pickTarget(scene, 40, 56, 7)).toBe(0);
  expect(pickTarget(scene, 40, 56, 0)).toBe(7);
  expect(pickTarget(scene, 110, 72, 7)).toBeUndefined();
  expect(pickTarget(scene, -1, 15, 0)).toBeUndefined();
});

it("ignores partial fragments and transparent paper, supports a face without a body box", () => {
  const pixels = drawing();
  pixels.fill(0, 120 * 4 * 23);
  const scene = focusScene([{ ...people[0], box: null }, people[1], { index: 2 }], size, pixels);
  expect(scene.targets.every((t) => !t.mask)).toBe(true);
  expect(pickTarget(scene, 20, 15, 0)).toBe(7);
  expect(scene.targets[2].face).toBeNull();
  expect(scene.targets[2].box).toBeNull();
});

it("rejects unaligned face points and limits pixel work for large originals", () => {
  const scene = focusScene([{ ...people[0], facePoints: people[2].facePoints }], size);
  expect(scene.targets[0].face).toBeNull();
  expect(scene.targets[0].box).not.toBeNull();
  expect(focusSize({ width: 6000, height: 4000 })).toMatchObject({ width: 288, height: 192 });
});
