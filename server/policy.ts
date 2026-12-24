import "server-only";
import { z } from "zod";
import { city, coordinates, dish, type Dish } from "./catalogue";

export const diet = z.enum(["veg", "jain", "eggetarian", "nonveg"]);
type Diet = z.infer<typeof diet>;
type Allergen = Dish["allergens"][number];
const allergens = z.array(z.string().trim().min(1).max(60)).max(32);
export const evalProfile = z.strictObject({
  diet, allergens, city, budget: z.int().nonnegative(),
});
export const profile = evalProfile.extend({
  addressLine: z.string().trim().min(1).max(300),
  address: coordinates.strict().optional(),
});
export type Profile = z.infer<typeof evalProfile> & Partial<z.infer<typeof profile>>;

const aliases = new Map<string, Allergen[]>([
  ["nuts", ["peanut", "tree_nut"]], ["nut", ["peanut", "tree_nut"]],
  ["peanuts", ["peanut"]], ["tree_nuts", ["tree_nut"]],
  ["milk", ["dairy"]], ["eggs", ["egg"]], ["soya", ["soy"]],
  ["prawn", ["shellfish"]], ["prawns", ["shellfish"]], ["shrimp", ["shellfish"]],
]);

export function normalize(names: string[]) {
  const excluded = new Set<Allergen>();
  const unsupported = new Set<string>();
  for (const name of names) {
    const key = name.trim().toLowerCase().replace(/[\s-]+/g, "_");
    const match = dish.shape.allergens.element.safeParse(key);
    const values = match.success ? [match.data] : aliases.get(key);
    if (!values) unsupported.add(name);
    else values.forEach(value => excluded.add(value));
  }
  return { excluded: [...excluded], unsupported: [...unsupported] };
}

const bound = z.strictObject({ value: z.number().nonnegative(), inclusive: z.boolean() });
export const limits = z.strictObject({ price: bound.optional(), minutes: bound.optional() });
export const restriction = limits.extend({ diet: diet.optional(), allergens: allergens.optional() });
type Bound = z.infer<typeof bound>;
export type Rules = {
  diets: Diet[];
  allergens: string[];
  limits: z.infer<typeof limits>;
};

export function within(value: number, limit?: Bound) {
  return !limit || value < limit.value || (limit.inclusive && value === limit.value);
}

export function tighten(current: Rules, input: z.infer<typeof restriction>): Rules {
  const change = restriction.parse(input);
  const next = structuredClone(current);
  if (change.diet && !next.diets.includes(change.diet)) next.diets.push(change.diet);
  next.allergens = allergens.parse([...new Set([...next.allergens, ...(change.allergens ?? [])])]);
  for (const key of ["price", "minutes"] as const) {
    const candidate = change[key];
    const previous = current.limits[key];
    if (candidate && (!previous || candidate.value < previous.value ||
        (candidate.value === previous.value && !candidate.inclusive))) next.limits[key] = candidate;
  }
  return next;
}

export function effective(profile: Profile, rules: Rules) {
  return {
    diets: [...new Set([profile.diet, ...rules.diets])],
    ...normalize([...profile.allergens, ...rules.allergens]),
    limits: rules.limits,
  };
}

export function refusal(policy: ReturnType<typeof effective>,
  item: Pick<Dish, "veg_type" | "jain_friendly" | "allergens">) {
  if (policy.unsupported.length) return "unsupported_allergen";
  if (item.allergens.some(a => policy.excluded.includes(a))) return "allergen";
  for (const d of policy.diets) {
    if ((d === "veg" && item.veg_type !== "veg") ||
        (d === "jain" && !item.jain_friendly) ||
        (d === "eggetarian" && item.veg_type === "nonveg")) return "diet";
  }
  return null;
}
