import { expect, it } from "vitest";
import { forecast } from "@/features/challenges/economics";
const a = {
  points: 1000,
  face: 500,
  cost: 400,
  redemption: 80,
  riders: 1000,
  completion: 40,
  bonus: 50,
  outstanding: 25000,
  funding: 10000,
};
it("separates nominal value, expected cost and fully funded exposure", () => {
  const f = forecast(a);
  expect(f).toMatchObject({
    issued: 20000,
    maximum: 50000,
    expected: 6400,
    worst: 20000,
    margin: 3600,
    exposure: 8000,
  });
  expect(f.toCents(1000)).toBe(500);
  expect(f.toPoints(500)).toBe(1000);
  expect(forecast({ ...a, points: 3, face: 2 }).toPoints(1)).toBe(2);
});
it("rejects unsafe calculations", () => {
  for (const bad of [
    { points: 0 },
    { completion: 101 },
    { cost: -1 },
    { riders: 1e8, bonus: 1e8 },
    { riders: 99999999, bonus: 99999999, completion: 0, cost: 0 },
  ])
    expect(() => forecast({ ...a, ...bad })).toThrow();
});
