import { z } from "zod";
const amount = z.number().int().min(0).max(100000000);
export const assumptions = z.strictObject({
  points: amount.min(1),
  face: amount.min(1),
  cost: amount,
  redemption: z.number().int().min(0).max(100),
  riders: amount.min(1),
  completion: z.number().int().min(0).max(100),
  bonus: amount,
  outstanding: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  funding: amount,
});
export type Assumptions = z.infer<typeof assumptions>;
export function forecast(input: Assumptions) {
  const a = assumptions.parse(input);
  // Cents throughout. Round exposure up and never round the required points down.
  const maximum = a.riders * a.bonus;
  if (!Number.isSafeInteger(maximum)) throw Error("Reduce the forecast size");
  const ceiling = (n: number, d: number) => {
    if (!Number.isSafeInteger(n)) throw Error("Reduce the forecast size");
    return Math.ceil(n / d);
  };
  const issued = ceiling(maximum * a.completion, 100);
  const cost = (n: number, percent: number) =>
    ceiling(n * a.cost * percent, 100 * a.points);
  return {
    issued,
    maximum,
    expected: cost(issued, a.redemption),
    exposure: cost(a.outstanding, a.redemption),
    worst: cost(maximum, 100),
    margin: a.funding - cost(issued, a.redemption),
    toCents: (points: number) =>
      Math.round(ceiling(amount.parse(points) * a.face, 1) / a.points),
    toPoints: (cents: number) =>
      ceiling(amount.parse(cents) * a.points, a.face),
  };
}
