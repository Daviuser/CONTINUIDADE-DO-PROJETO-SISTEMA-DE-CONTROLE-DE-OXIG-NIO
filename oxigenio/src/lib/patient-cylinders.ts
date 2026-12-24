import { z } from "zod";

import { SIZES as sizes } from "./labels";
export { sizes };
export type Size = typeof sizes[number];
export const field = (size: Size) => (`cylinder${size}` as const);
export type Counts = Record<ReturnType<typeof field>, number>;
const quantity = z.string().regex(/^\d+$/, "Informe uma quantidade inteira não negativa.")
  .transform(Number).pipe(z.number().int().max(2147483647));
export const countsSchema = z.object({ cylinderP: quantity, cylinderM: quantity, cylinderG: quantity });

export const equipmentSchema = countsSchema.extend({ beds: quantity });

export function changes(before: Counts, after: Counts) {
  return sizes.map(size => ({ size, delta: after[field(size)] - before[field(size)] }))
    .filter(change => change.delta !== 0);
}
export function describeCounts(p: Counts) {
  return sizes.map(size => size + ": " + p[field(size)]).join(" · ");
}
