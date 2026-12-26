import assert from "node:assert/strict";
import test from "node:test";
import "./react";
import type { Dish, Venue } from "../app/discovery";
import { everything, find, suggest } from "../app/search";

let id = 0;
const dish = (name: string, price: number, more: Partial<Dish> = {}) =>
  ({ id: "D" + ++id, name, price, veg_type: "veg", jain_friendly: false, spice_level: 2, allergens: [], etaMinutes: 25, rating: 4, warning: "", ...more }) as unknown as Dish;
const kitchen = (name: string, cuisine: string, dishes: Dish[], more: Partial<Venue> = {}) =>
  ({ id: "R" + ++id, name, cuisine, city: "Pune", rating: 4, is_open: true, dishes, ...more }) as unknown as Venue;

const menus = [
  kitchen("Tiffin House 1", "South Indian", [dish("Mysore Masala Dosa", 120), dish("Masala Dosa", 100), dish("Masala Dosa (Large)", 90)]),
  kitchen("Dosa Hub 2", "South Indian", [dish("Masala Dosa (Combo)", 150), dish("Medu Vada", 60)], { rating: 3 }),
  kitchen("Royal Darbar 3", "Biryani", [
    dish("Veg Dum Biryani", 200),
    dish("Mutton Biryani", 320, { veg_type: "nonveg", warning: "Outside your diet" }),
  ]),
  kitchen("Wok Point 4", "Chinese", [dish("Veg Manchurian", 180, { warning: "Restaurant closed" })], { is_open: false }),
];
const ask = (q: string, more = {}) => suggest(menus, { ...everything, q, ...more });

test("header suggestions join sizes of one dish and list the closest names first", () => {
  const { dishes, kitchens, total } = ask(" masala DOSA ");
  assert.deepEqual(dishes, [
    { name: "Masala Dosa", kitchens: 2, from: 90 },
    { name: "Mysore Masala Dosa", kitchens: 1, from: 120 },
  ]);
  assert.equal(total, 2);
  // A kitchen named after the search beats a better rated one that only serves it.
  assert.deepEqual(ask("dosa").kitchens.map(({ r }) => r.name), ["Dosa Hub 2", "Tiffin House 1"]);
  assert.equal(kitchens.length, 2);
});

test("header suggestions cover cuisines and keep the filters in use", () => {
  assert.deepEqual(ask("south").cuisines, [{ name: "South Indian", kitchens: 2 }]);
  assert.deepEqual(ask("masala", { max: "95" }).dishes, [{ name: "Masala Dosa", kitchens: 1, from: 90 }]);
  assert.equal(ask("dosa", { cuisine: "Biryani" }).total, 0);
});

test("header suggestions never offer a dish the account can't order", () => {
  assert.deepEqual(ask("mutton"), { dishes: [], kitchens: [], cuisines: [], total: 1, closed: 0 });
  assert.deepEqual(ask("biryani").dishes.map((d) => d.name), ["Veg Dum Biryani"]);
});

test("closed kitchens are counted, and listed once the filter allows them", () => {
  assert.deepEqual(ask("manchurian"), { dishes: [], kitchens: [], cuisines: [], total: 0, closed: 1 });
  assert.deepEqual(ask("wok", { openNow: false }).kitchens.map(({ r }) => r.name), ["Wok Point 4"]);
  const { results, closed } = find(menus, everything);
  assert.deepEqual([results.length, closed], [3, 1]);
});
