import "server-only";
import type { Db } from "mongodb";
import { z } from "zod";
import {
  centres, city, cityName, coordinates, cuisine, dish, named, rating, restaurant, restaurantId, spice, vegType,
  type Dish, type Point, type Restaurant,
} from "./catalogue";

const text = z.string().trim().min(1).max(100);
const limit = z.number().nonnegative();
export const filters = z.strictObject({
  city: cityName.optional().describe("City to search. Defaults to the profile city"),
  cuisine: named(cuisine.options).optional().describe("Restaurant cuisine"),
  restaurantName: text.optional().describe("Part of a restaurant name"),
  dishText: text.optional().describe("Part of a dish name"),
  vegType: vegType.optional().describe("Type of dish"),
  minSpice: spice.optional().describe("Mildest spice level, inclusive"),
  maxSpice: spice.optional().describe("Hottest spice level, inclusive"),
  minPrice: limit.optional().describe("Lowest dish price in INR, inclusive"),
  maxPrice: limit.optional().describe("Highest dish price in INR, inclusive"),
  priceUnder: limit.optional().describe("Dish price below this many INR, exclusive"),
  minRating: rating.optional().describe("Lowest restaurant rating, inclusive"),
  maxRating: rating.optional().describe("Highest restaurant rating, inclusive"),
  minDishRating: rating.optional().describe("Lowest dish rating, inclusive"),
  maxDishRating: rating.optional().describe("Highest dish rating, inclusive"),
  maxEta: limit.optional().describe("Longest delivery time in minutes, inclusive"),
  etaUnder: limit.optional().describe("Delivery time below this many minutes, exclusive"),
  includeClosed: z.boolean().optional().describe("Also return closed restaurants. They cannot take orders"),
});
export type Filters = z.input<typeof filters>;
const location = z.object({ city, address: coordinates.optional() });
type Location = z.infer<typeof location>;

export function travelMinutes(from: Point, to: Point) {
  const rad = Math.PI / 180;
  const a = Math.sin((to.lat - from.lat) * rad / 2) ** 2 +
    Math.cos(from.lat * rad) * Math.cos(to.lat * rad) *
    Math.sin((to.lng - from.lng) * rad / 2) ** 2;
  return 3 * 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function cartEta(items: Pick<Dish, "prep_minutes">[], from: Point, to: Point) {
  if (!items.length) throw new Error("Empty cart");
  return Math.max(...items.map(item => item.prep_minutes)) + travelMinutes(from, to);
}

function between(value: number, min = 0, max = Infinity) {
  return min <= value && value <= max;
}
function contains(name: string, query?: string) {
  return !query || name.toLowerCase().includes(query.toLowerCase());
}

// Trim evenly so every restaurant stays listed, keeping dishes the user can order first.
export function trim<D extends { allowed: boolean }, V extends { dishes: D[] }>(venues: V[], limit: number) {
  const ranked = venues.flatMap(venue => [...venue.dishes]
    .sort((a, b) => Number(b.allowed) - Number(a.allowed)).map((d, rank) => ({ d, rank })));
  if (ranked.length <= limit) return venues;
  const kept = new Set(ranked.sort((a, b) => a.rank - b.rank).slice(0, limit).map(({ d }) => d));
  return venues.map(venue => ({ ...venue, dishes: venue.dishes.filter(d => kept.has(d)) }))
    .filter(venue => venue.dishes.length);
}

type Source = {
  restaurants(query: Partial<Restaurant>): Promise<unknown[]>;
  dishes(ids: string[]): Promise<unknown[]>;
};

export function atlasCatalogue(db: Db, prefix = "") {
  return catalogueService({
    restaurants: query => db.collection(prefix + "restaurants").find(query).sort({ id: 1 }).toArray(),
    dishes: ids => db.collection(prefix + "dishes").find({ restaurant_id: { $in: ids } }).sort({ id: 1 }).toArray(),
  });
}

export function catalogueService(source: Source) {
  async function lookup(profile: Location, input: Filters, id?: string) {
    const user = location.parse(profile);
    const f = filters.parse(input);
    const target = f.city ?? (id ? undefined : user.city);
    const query: Partial<Restaurant> = {};
    if (target) query.city = target;
    if (id) query.id = id;
    else if (!f.includeClosed) query.is_open = true;

    const matches = (await source.restaurants(query)).map(row => restaurant.parse(row))
      .filter(r => (!f.cuisine || r.cuisine === f.cuisine) &&
        contains(r.name, f.restaurantName) && between(r.rating, f.minRating, f.maxRating));
    if (!matches.length) return [];

    const groups = new Map<string, Dish[]>();
    for (const row of await source.dishes(matches.map(r => r.id))) {
      const d = dish.parse(row);
      if (!contains(d.name, f.dishText) || (f.vegType && d.veg_type !== f.vegType) ||
          !between(d.spice_level, f.minSpice, f.maxSpice) ||
          !between(d.rating, f.minDishRating, f.maxDishRating) ||
          !between(d.price, f.minPrice, f.maxPrice) || d.price >= (f.priceUnder ?? Infinity)) continue;
      const group = groups.get(d.restaurant_id) ?? [];
      group.push(d);
      groups.set(d.restaurant_id, group);
    }
    return matches.flatMap(r => {
      const destination = user.address ?? centres[user.city];
      const travel = travelMinutes(r, destination);
      const dishes = (groups.get(r.id) ?? []).flatMap(d => {
        const eta = travel + d.prep_minutes;
        if (eta > (f.maxEta ?? Infinity) || eta >= (f.etaUnder ?? Infinity)) return [];
        return [{ ...d, etaMinutes: Math.ceil(eta) }];
      });
      return dishes.length || id ? [{ ...r, dishes }] : [];
    });
  }

  return {
    searchRestaurants: (profile: Location, input: Filters = {}) => lookup(profile, input),
    async getMenu(profile: Location, id: string, input: Filters = {}) {
      const results = await lookup(profile, input, restaurantId.parse(id));
      return results[0] ?? null;
    },
  };
}
