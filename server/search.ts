import "server-only";
import type { Db } from "mongodb";
import { z } from "zod";
import {
  centres, city, coordinates, dish, rating, restaurant, restaurantId, spice, vegType,
  type Dish, type Point, type Restaurant,
} from "./catalogue";

const text = z.string().trim().min(1).max(100);
const limit = z.number().nonnegative();
export const filters = z.strictObject({
  city: text.optional(), cuisine: text.optional(), restaurantName: text.optional(),
  dishText: text.optional(), vegType: vegType.optional(), minSpice: spice.optional(),
  maxSpice: spice.optional(), minPrice: limit.optional(), maxPrice: limit.optional(),
  priceUnder: limit.optional(), minRating: rating.optional(), maxRating: rating.optional(),
  minDishRating: rating.optional(), maxDishRating: rating.optional(),
  maxEta: limit.optional(), etaUnder: limit.optional(), includeClosed: z.boolean().optional(),
});
export type Filters = z.infer<typeof filters>;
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
    const requestedCity = f.city?.toLowerCase();
    const target = requestedCity
      ? city.options.find(c => c.toLowerCase() === requestedCity)
      : id ? undefined : user.city;
    if (requestedCity && !target) return [];
    const query: Partial<Restaurant> = {};
    if (target) query.city = target;
    if (id) query.id = id;
    else if (!f.includeClosed) query.is_open = true;

    const matches = (await source.restaurants(query)).map(row => restaurant.parse(row))
      .filter(r => (!f.cuisine || r.cuisine.toLowerCase() === f.cuisine.toLowerCase()) &&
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
