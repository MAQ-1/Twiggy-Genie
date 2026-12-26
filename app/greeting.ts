import type { effective } from "../server/policy";

export type Policy = ReturnType<typeof effective>;
const diets = { veg: "vegetarian", jain: "Jain", eggetarian: "eggetarian", nonveg: "" };
/** The rules already in force, so nobody is surprised by what Genie leaves out. */
export function keeping({ diets: active, excluded, limits }: Policy) {
  const cap = (limit: { value: number; inclusive: boolean }, unit: (n: number) => string) =>
    (limit.inclusive ? "up to " : "under ") + unit(limit.value);
  return [
    active.map((d) => diets[d]).filter(Boolean).join(" and "),
    excluded.length && "no " + excluded.join(", ").replaceAll("_", " "),
    limits.price && cap(limits.price, (n) => "₹" + n),
    limits.minutes && cap(limits.minutes, (n) => n + " min"),
  ].filter(Boolean).join(" • ");
}
export function greeting(hour: number, city: string) {
  const part = hour >= 5 && hour < 12 ? "morning" : hour >= 12 && hour < 17 ? "afternoon" : "evening";
  const meal = hour >= 5 && hour < 11 ? "breakfast" : hour >= 11 && hour < 16 ? "lunch" : hour >= 16 && hour < 19 ? "a snack" : "dinner";
  return "Good " + part + "! What would you like for " + meal + " in " + city + "?";
}
