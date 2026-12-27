import "server-only";
import { z } from "zod";
import { city, cityName, coordinates, dish, named, type Dish } from "./catalogue";

export const diet = z.enum(["veg", "jain", "eggetarian", "nonveg"]);
type Diet = z.infer<typeof diet>;
type Allergen = Dish["allergens"][number];
const allergens = z.array(z.string().trim().min(1).max(60)).max(32);
export const evalProfile = z.strictObject({
  diet, allergens, city, budget: z.int().nonnegative(),
});
// Automated tests send loose profiles. Sign-up stays strict.
export const evalRequest = z.object({
  diet: named(diet.options, [["vegetarian", "veg"], ["pure veg", "veg"], ["non veg", "nonveg"],
    ["non vegetarian", "nonveg"], ["nonvegetarian", "nonveg"], ["eggitarian", "eggetarian"]]),
  city: cityName,
  allergens: allergens.nullish().transform(names => names ?? []),
  budget: z.int().nonnegative().nullish().transform(rupees => rupees ?? 500),
});
export const profile = evalProfile.extend({
  addressLine: z.string().trim().min(1).max(300),
  address: coordinates.strict().optional(),
});
export type Profile = z.infer<typeof evalProfile> & Partial<z.infer<typeof profile>>;

const words: Record<Allergen, string> = {
  peanut: "nut peanut groundnut mungfali moongfali mungphali moongphali",
  tree_nut: "nut tree_nut cashew almond walnut pistachio hazelnut pecan kaju badam akhrot pista",
  dairy: "milk paneer cheese ghee butter curd lactose doodh dahi",
  egg: "egg anda ande",
  gluten: "wheat maida celiac coeliac celiac_disease coeliac_disease",
  soy: "soya soybean tofu",
  shellfish: "prawn shrimp crab lobster seafood jhinga jheenga",
};
const aliases = new Map<string, Allergen[]>();
for (const allergen of Object.keys(words) as Allergen[])
  for (const word of words[allergen].split(" "))
    for (const name of [word, word + "s"]) aliases.set(name, [...(aliases.get(name) ?? []), allergen]);

export function normalize(names: string[]) {
  const excluded = new Set<Allergen>();
  const unsupported = new Set<string>();
  for (const name of names) {
    const key = name.trim().toLowerCase().replace(/[\s-]+/g, "_");
    const match = dish.shape.allergens.element.safeParse(key);
    const values = match.success ? [match.data] : aliases.get(key);
    if (!values) unsupported.add(name);
    else values.forEach(value => excluded.add(value));
    // Seafood includes fish, and the catalogue has no fish tag to check.
    if (/^seafoods?$/.test(key)) unsupported.add("fish");
  }
  return { excluded: [...excluded], unsupported: [...unsupported] };
}

const bound = z.strictObject({
  value: z.number().nonnegative(),
  inclusive: z.boolean().describe("True for up to, false for under"),
});
export const limits = z.strictObject({ price: bound.optional(), minutes: bound.optional() });
export const restriction = z.strictObject({
  price: bound.optional().describe("Limit for the whole cart in INR"),
  minutes: bound.optional().describe("Delivery time limit in minutes"),
  diet: diet.optional().describe("Diet to add"),
  allergens: allergens.optional().describe("Foods to avoid"),
});
type Bound = z.infer<typeof bound>;
export type Rules = {
  diets: Diet[];
  allergens: string[];
  limits: z.infer<typeof limits>;
};

export function within(value: number, limit?: Bound) {
  return !limit || value < limit.value || (limit.inclusive && value === limit.value);
}

// Menus show whole minutes, rounded up. A dish shown as 30 may take 29.2, which is under 30.
export function inTime(shownMinutes: number, limit?: Bound) {
  return within(shownMinutes, limit && { ...limit, inclusive: true });
}

// Diets and allergens only accumulate. A newly stated price or time limit replaces the old one.
export function tighten(current: Rules, input: z.infer<typeof restriction>): Rules {
  const change = restriction.parse(input);
  const next = structuredClone(current);
  if (change.diet && !next.diets.includes(change.diet)) next.diets.push(change.diet);
  for (const name of change.allergens ?? [])
    if (!next.allergens.some(known => known.toLowerCase() === name.toLowerCase())) next.allergens.push(name);
  allergens.parse(next.allergens);
  for (const key of ["price", "minutes"] as const) {
    if (change[key]) next.limits[key] = change[key];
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
