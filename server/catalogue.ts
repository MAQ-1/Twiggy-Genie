import "server-only";
import { z } from "zod";

// Midpoints of the v1 restaurant bounding boxes, used only without an address.
export const centres = {
  Bengaluru: { lat: 12.97146, lng: 77.5877 },
  Mumbai: { lat: 19.07072, lng: 72.8796 },
  Delhi: { lat: 28.61817, lng: 77.207675 },
  Hyderabad: { lat: 17.39148, lng: 78.487025 },
  Pune: { lat: 18.52122, lng: 73.86615 },
  Chennai: { lat: 13.08131, lng: 80.282165 },
};

export const coordinates = z.object({
  lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180),
});
export type Point = z.infer<typeof coordinates>;
export const city = z.enum(Object.keys(centres) as (keyof typeof centres)[]);
type City = z.infer<typeof city>;

// Match names whatever their case or spacing, and publish the exact values in JSON Schema.
export function named<T extends string>(options: readonly T[], aliases: [string, T][] = []) {
  const key = (name: string) => name.trim().toLowerCase().replace(/[\s_-]+/g, " ");
  const known = new Map([...aliases, ...options.map((name): [string, T] => [key(name), name])]);
  return z.preprocess(input => typeof input === "string" ? known.get(key(input)) ?? input : input,
    z.enum(options)) as unknown as z.ZodType<T, string>;
}
export const cityName = named<City>(city.options, [["bangalore", "Bengaluru"], ["bombay", "Mumbai"],
  ["new delhi", "Delhi"], ["poona", "Pune"], ["madras", "Chennai"]]);
export const rating = z.number().min(0).max(5);
export const spice = rating.int();
export const vegType = z.enum(["veg", "egg", "nonveg"]);
export const restaurantId = z.string().regex(/^R\d{3}$/, "Use a restaurant ID like R085");

// Only audited words and dish variants can appear in display fields.
const restaurantName = /^(Chaat|Dosa|Royal|Tadka|Sweet|Dragon|Tiffin|Desi|Spice|Urban|Masala|Green|Biryani|Grill|Coastal) (Hub|Express|Point|Corner|Junction|House|Cafe|Darbar|Kitchen|Co) [1-9]\d{0,2}$/;
// The number belongs to the name. "Sweet Corner 85" is never a price.
const restaurantNames = new RegExp(restaurantName.source.slice(1, -1).replaceAll(" ", "\\s+") + "\\b", "gi");
export function restaurantIn(text: string) {
  return text.match(restaurantNames)?.[0].replace(/\s+/g, " ");
}
export function withoutRestaurants(text: string) {
  return text.replace(restaurantNames, " ");
}
const dishes = new Set([
  "Mysore Masala Dosa", "Chettinad Chicken", "Rava Upma", "Idli Sambar", "Medu Vada",
  "Masala Dosa", "Lemon Rice", "Veg Manchurian", "Kung Pao Chicken", "Chilli Paneer",
  "Schezwan Fried Rice", "Egg Fried Rice", "Veg Hakka Noodles", "Paneer Biryani",
  "Egg Biryani", "Veg Dum Biryani", "Mutton Biryani", "Hyderabadi Chicken Biryani",
  "Pav Bhaji", "Vada Pav", "Pani Puri", "Dabeli", "Bhel Puri", "Chicken Kathi Roll",
  "Sprouts Chaat", "Paneer Tikka Salad", "Millet Khichdi", "Grilled Chicken Bowl",
  "Quinoa Salad", "Rasmalai", "Fruit Custard", "Peanut Chikki", "Gulab Jamun",
  "Chocolate Brownie", "Jeera Rice", "Chole Bhature", "Dal Makhani", "Aloo Paratha",
  "Rogan Josh", "Butter Chicken", "Paneer Butter Masala", "Kadai Paneer",
  "Veg Thali (Coastal)", "Fish Fry", "Crab Masala", "Prawn Curry",
]);

// "Masala dosas" and "Masala Dosa" name the same dish.
export function singular(text: string) {
  return text.toLowerCase().replace(/([a-z]{3,})s\b/g, "$1");
}

const size = /\s*\((?:large|combo|regular|special)\)$/i;
// A bare menu name or suffix is a search, never an instruction to edit a cart.
export function menuPhrase(text: string) {
  const phrase = singular(text).replace(size, "");
  return phrase.length >= 4 && [...dishes].some(name =>
    singular(name) === phrase || singular(name).endsWith(" " + phrase));
}

// Includes short forms such as "veg biryani" for Veg Dum Biryani. Longest first.
const dishNames = new RegExp("\\b(?:" + [...dishes].flatMap(name => {
  const words = name.replace(/ \(.*/, "").replace(/s$/, "").split(" ");
  return words.length > 2 ? [words, [words[0], words.at(-1)!]] : [words];
}).map(words => words.join("\\s+")).sort((a, b) => b.length - a.length).join("|") + ")s?\\b", "gi");
export function withoutDishNames(text: string) {
  return text.replace(dishNames, " ");
}

// Every dish a message names, with its size, in order and without repeats.
export function dishesIn(text: string) {
  const found = text.match(new RegExp(dishNames.source + "(?:\\s*\\((?:large|combo|regular|special)\\))?", "gi")) ?? [];
  return found.filter((name, i) => found.findIndex(other => singular(other) === singular(name)) === i);
}

export const cuisine = z.enum(["South Indian", "Chinese", "Biryani", "Street Food", "Healthy",
  "Desserts", "North Indian", "Seafood"]);
export const restaurant = coordinates.extend({
  id: restaurantId, name: z.string().regex(restaurantName), city,
  cuisine,
  rating, open_hours: z.enum(["10:00-23:00", "18:00-02:00"]),
  is_open: z.boolean(), price_band: z.int().min(1).max(4),
});
export const dish = z.object({
  id: z.string().regex(/^D\d{4}$/, "Use a dish ID like D2114"), restaurant_id: restaurantId,
  name: z.string().refine(name => dishes.has(name.replace(/ \((Large|Combo|Regular|Special)\)$/, ""))),
  veg_type: vegType, jain_friendly: z.boolean(), spice_level: spice,
  allergens: z.array(z.enum(["gluten", "tree_nut", "peanut", "soy", "dairy", "egg", "shellfish"])),
  price: z.int().positive(), prep_minutes: z.int().positive(), rating,
});
export type Restaurant = z.infer<typeof restaurant>;
export type Dish = z.infer<typeof dish>;
