import type { Dish, Venue, Venues } from "./discovery";
import { anything, fits, type Choices } from "./filters";
import { moods } from "./moods";

// What the restaurant list is narrowed to. The header search and the Explore page share one of these.
export type Search = Choices & { cuisine: string; mood: string; rating: string; openNow: boolean };
export const everything: Search = { ...anything, cuisine: "", mood: "", rating: "", openNow: true };

// "Masala Dosa (Large)" belongs under Masala Dosa. The catalogue has no other menu sections.
export const section = (d: Pick<Dish, "name">) => d.name.replace(/ \((?:Large|Combo|Regular|Special)\)$/, "");

const matcher = (q: string) => {
  const text = q.toLowerCase().trim();
  return (s: string) => s.toLowerCase().includes(text);
};

/** The kitchens to list, each with only its matching dishes, and how many more are closed. */
export function find(menus: Venues, search: Search) {
  const match = matcher(search.q);
  const feeling = moods.find((m) => m.id === search.mood);
  const found = menus
    .filter((r) => (!search.cuisine || r.cuisine === search.cuisine) && r.rating >= Number(search.rating || 0))
    .map((r) => {
      const kitchen = match(r.name + " " + r.cuisine);
      return {
        r,
        dishes: r.dishes.filter(
          (d) => (kitchen || match(d.name)) && fits(d, search) && (!feeling || feeling.match(d)),
        ),
      };
    })
    .filter(({ dishes }) => dishes.length);
  const results = found.filter(({ r }) => !search.openNow || r.is_open);
  return { results, closed: found.length - results.length };
}

export type Suggestions = {
  dishes: { name: string; kitchens: number; from: number }[];
  kitchens: { r: Venue; dishes: Dish[] }[];
  cuisines: { name: string; kitchens: number }[];
  /** Kitchens on the Explore page for the same search. */
  total: number;
  closed: number;
};

/** Short lists for the header, from the same results the Explore page shows. */
export function suggest(menus: Venues, search: Search): Suggestions {
  const text = search.q.toLowerCase().trim();
  const match = matcher(search.q);
  // Names that start with the search come first, then names with a word that does.
  const rank = (name: string) => {
    const at = (" " + name.toLowerCase()).indexOf(" " + text);
    return at < 0 ? 2 : Math.min(at, 1);
  };
  const { results, closed } = find(menus, search);
  const dishes = new Map<string, { name: string; kitchens: number; from: number }>();
  const cuisines = new Map<string, number>();
  const kitchens: Suggestions["kitchens"] = [];
  for (const { r, dishes: matching } of results) {
    // The server marks dishes that break the saved diet, allergies or limits. Never suggest those.
    const allowed = matching.filter((d) => !d.warning && match(d.name));
    if (match(r.cuisine)) cuisines.set(r.cuisine, (cuisines.get(r.cuisine) ?? 0) + 1);
    if (allowed.length || match(r.name) || match(r.cuisine)) kitchens.push({ r, dishes: allowed });
    for (const name of new Set(allowed.map(section))) {
      const from = Math.min(...allowed.filter((d) => section(d) === name).map((d) => d.price));
      const before = dishes.get(name);
      dishes.set(name, {
        name,
        kitchens: (before?.kitchens ?? 0) + 1,
        from: Math.min(from, before?.from ?? Infinity),
      });
    }
  }
  const order = (r: Venue) => (match(r.name) ? rank(r.name) : match(r.cuisine) ? 3 : 4);
  return {
    dishes: [...dishes.values()]
      .sort((a, b) => rank(a.name) - rank(b.name) || b.kitchens - a.kitchens || a.name.localeCompare(b.name))
      .slice(0, 5),
    kitchens: kitchens.sort((a, b) => order(a.r) - order(b.r) || b.r.rating - a.r.rating).slice(0, 4),
    cuisines: [...cuisines].map(([name, kitchens]) => ({ name, kitchens })).slice(0, 3),
    total: results.length,
    closed,
  };
}
