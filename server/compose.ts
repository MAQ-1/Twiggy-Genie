import "server-only";
import type { Shown } from "./memory";
import { inTime, within, type effective } from "./policy";
import { singular } from "./catalogue";

// Sentences about dishes, built only from live catalogue values. A model never writes these.

type Policy = ReturnType<typeof effective>;
export type Aspect = "price" | "time" | "spice" | "rating";
const aspects: Record<Aspect, { of: (d: Shown) => number; best: 1 | -1; en: (d: Shown) => string; en2: string; hi: string }> = {
  price: { of: (d) => d.price, best: 1, en: (d) => "₹" + d.price, en2: "cheaper", hi: "sasta" },
  time: { of: (d) => d.minutes, best: 1, en: (d) => d.minutes + " min", en2: "faster", hi: "jaldi aane wala" },
  spice: { of: (d) => d.spice, best: -1, en: (d) => "spice " + d.spice + "/5", en2: "spicier", hi: "zyada teekha" },
  rating: { of: (d) => d.rating, best: -1, en: (d) => "rated " + d.rating, en2: "better rated", hi: "zyada rating wala" },
};
const superlative: Record<string, string> = {
  cheaper: "cheapest", faster: "fastest", spicier: "spiciest", "better rated": "best rated",
};

const label = (d: Shown, all: Shown[]) =>
  all.some((x) => x !== d && x.name === d.name) ? d.name + " from " + d.venue : d.name;

// Answers the aspect the user asked about, or every aspect where the dishes differ.
export function comparison(dishes: Shown[], aspect: Aspect | undefined, hindi: boolean) {
  const lines = (aspect ? [aspect] : (Object.keys(aspects) as Aspect[])).flatMap((key) => {
    const { of, best, en, en2, hi } = aspects[key];
    const sorted = [...dishes].sort((a, b) => best * (of(a) - of(b)));
    const [top, next] = sorted;
    if (of(top) === of(next)) {
      const tied = sorted.filter((d) => of(d) === of(top));
      if (!aspect) return [];
      const names = tied.map((d) => label(d, dishes)).join(hindi ? " aur " : " and ");
      return [hindi ? names + " barabar hain, " + en(top) + "." : names + " are level at " + en(top) + "."];
    }
    const name = label(top, dishes);
    if (dishes.length > 2)
      return [hindi ? name + " sabse " + hi.replace("zyada ", "") + " hai, " + en(top) + "." : name + " is the " + superlative[en2] + " at " + en(top) + "."];
    return [
      hindi
        ? name + " " + hi + " hai, " + en(top) + ". " + label(next, dishes) + " " + en(next) + " hai."
        : name + " is " + en2 + " at " + en(top) + ", against " + en(next) + " for " + label(next, dishes) + ".",
    ];
  });
  if (!lines.length) return hindi ? "Dono lagbhag ek jaise hain." : "They match on price, time, spice and rating.";
  return lines.join(" ");
}

export function explanation(d: Shown, policy: Policy, hindi: boolean) {
  const facts = hindi
    ? d.name + " " + d.venue + " se ₹" + d.price + " ka hai, spice " + d.spice + "/5, rating " + d.rating + ", lagbhag " + d.minutes + " min."
    : d.name + " from " + d.venue + " costs ₹" + d.price + ", spice " + d.spice + "/5, rated " + d.rating + ", about " + d.minutes + " min away.";
  const reasons = {
    venue: ["it comes from the restaurant already in your cart", "yeh usi restaurant se hai jo aapke cart mein hai"],
    cheapest: ["it was the cheapest match", "yeh sabse sasta match tha"],
    fastest: ["it was the quickest match", "yeh sabse jaldi aane wala match tha"],
    rated: ["it was the best rated match", "iski rating sabse achhi thi"],
    closest: ["your first choice wasn’t available and this was the closest", "aapki pehli pasand available nahi thi aur yeh sabse kareeb tha"],
    asked: ["you asked about it", "aapne iske baare mein poocha tha"],
  } as const;
  const why = d.why ? (hindi ? " Maine yeh isliye chuna kyunki " + reasons[d.why][1] + "." : " I picked it because " + reasons[d.why][0] + ".") : "";
  const caps = [
    policy.limits.price && within(d.price, policy.limits.price) && "₹" + policy.limits.price.value,
    policy.limits.minutes && inTime(d.minutes, policy.limits.minutes) && policy.limits.minutes.value + " min",
  ].filter(Boolean);
  const limits = caps.length
    ? hindi
      ? " Yeh aapki " + caps.join(" aur ") + " limit mein hai."
      : " It’s within your " + caps.join(" and ") + " limit."
    : "";
  return facts + why + limits;
}

export type Plan = { restaurantId: string; venue: string; items: { dish: Shown; quantity: number }[]; total: number };
// One main per person from a single restaurant, because a cart can't mix restaurants.
// `venues` must already hold only dishes the account may order.
// `needs` are people who can only eat some of them. `every` is the full menu, for when the dish asked for doesn't suit them.
export function groupPlan(
  venues: { dishes: Shown[]; every?: Shown[] }[],
  people: number,
  affordable: (total: number) => boolean,
  needs: { count: number; suits: (d: Shown) => boolean }[] = [],
): { plan?: Plan; cheapest?: number } {
  const plans: (Plan & { rating: number })[] = [];
  let cheapest: number | undefined;
  const base = (d: Shown) => singular(d.name).replace(/ \([^)]*\)$/, "");
  const distinct = (dishes: Shown[]) => {
    const best = [...dishes].sort((a, b) => b.rating - a.rating || a.price - b.price);
    return best.filter((d, i) => best.findIndex((x) => base(x) === base(d)) === i);
  };
  const rest = people - needs.reduce((sum, need) => sum + need.count, 0);
  for (const { dishes, every = dishes } of venues) {
    const parts = needs.map(({ count, suits }) => {
      const wanted = dishes.filter(suits);
      return { count, pool: distinct(wanted.length ? wanted : every.filter(suits)) };
    });
    if (rest > 0) parts.push({ count: rest, pool: distinct(dishes) });
    if (parts.some(({ pool }) => !pool.length)) continue;
    // The favourites first, then cheaper mixes until one fits.
    for (const mix of ["best", "cheap", "cheapest"]) {
      const items: Plan["items"] = [];
      for (const { count, pool } of parts) {
        const ranked = mix === "best" ? pool : [...pool].sort((a, b) => a.price - b.price);
        const choice = ranked.slice(0, mix === "cheapest" ? 1 : count < 4 ? 2 : 3);
        choice.forEach((dish, i) => {
          const quantity = Math.floor(count / choice.length) + Number(i < count % choice.length);
          const same = items.find((item) => item.dish.id === dish.id);
          if (same) same.quantity += quantity;
          else if (quantity) items.push({ dish, quantity });
        });
      }
      const total = items.reduce((sum, { dish, quantity }) => sum + dish.price * quantity, 0);
      cheapest = Math.min(cheapest ?? total, total);
      if (!affordable(total)) continue;
      const rating = items.reduce((sum, { dish, quantity }) => sum + dish.rating * quantity, 0) / people;
      plans.push({ restaurantId: items[0].dish.restaurantId, venue: items[0].dish.venue, items, total, rating });
      break;
    }
  }
  const plan = plans.sort((a, b) => b.items.length - a.items.length || b.rating - a.rating || a.total - b.total)[0];
  return { plan, cheapest };
}
