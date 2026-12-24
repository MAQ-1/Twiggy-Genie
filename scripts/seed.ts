import { readFile } from "node:fs/promises";
import { z } from "zod";
import { reportFailure, withDatabases } from "./database";

async function readDataset(name: string) {
  const path = "1797832421911-twiggy_genie_v1/twiggy_genie_v1/" + name + ".json";
  return JSON.parse(await readFile(path, "utf8")) as unknown;
}

async function seed() {
  const args = process.argv.slice(2);
  if (args.length > 1 || args.some(arg => !["--test", "--dry-run"].includes(arg))) {
    console.error("Usage: npm run seed -- [--test | --dry-run]");
    process.exitCode = 1;
    return;
  }
  const restaurantId = z.string().regex(/^R\d{3}$/);
  const restaurants = z.array(z.looseObject({ id: restaurantId })).length(120)
    .parse(await readDataset("restaurants"));
  const dishes = z.array(z.looseObject({
    id: z.string().regex(/^D\d{4}$/), restaurant_id: restaurantId,
  })).length(3000).parse(await readDataset("dishes"));
  const ids = new Set(restaurants.map(row => row.id));
  const dishIds = new Set(dishes.map(row => row.id));
  if (ids.size !== restaurants.length || dishIds.size !== dishes.length ||
      !ids.has("R001") || !dishIds.has("D0001") ||
      dishes.some(dish => !ids.has(dish.restaurant_id))) {
    throw new Error("Invalid dataset IDs");
  }
  console.log("Validated 120 restaurant and 3000 dish IDs and references.");
  if (args.includes("--dry-run")) return;

  await withDatabases(async (app, test) => {
    const db = args.includes("--test") ? test : app;
    for (const [name, rows] of Object.entries({ restaurants, dishes })) {
      const collection = db.collection(name);
      await collection.createIndex({ id: 1 }, { unique: true });
      await collection.bulkWrite(rows.map(row => ({
        replaceOne: { filter: { id: row.id }, replacement: row, upsert: true },
      })));
    }
    console.log(db === test ? "Seeded test database." : "Seeded app database.");
  });
}

seed().catch(reportFailure);
