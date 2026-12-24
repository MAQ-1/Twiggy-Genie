import { deepStrictEqual } from "node:assert";
import { readCatalogue } from "./catalogue";
import { reportFailure, withDatabases } from "./database";

async function seed() {
  const args = process.argv.slice(2);
  if (args.length > 1 || args.some(arg => !["--test", "--dry-run"].includes(arg))) {
    console.error("Usage: npm run seed -- [--test | --dry-run]");
    process.exitCode = 1;
    return;
  }
  const { restaurants, dishes } = await readCatalogue();
  console.log("Validated JSON and CSV for 120 restaurants and 3000 dishes.");
  if (args.includes("--dry-run")) return;

  await withDatabases(async (app, test) => {
    const db = args.includes("--test") ? test : app;
    for (const [name, rows] of Object.entries({ restaurants, dishes })) {
      const collection = db.collection(name);
      await collection.createIndex({ id: 1 }, { unique: true });
      if (name === "restaurants") await collection.createIndex({ city: 1, cuisine: 1, is_open: 1 });
      else await collection.createIndex({ restaurant_id: 1 });
      await collection.bulkWrite(rows.map(row => ({
        replaceOne: { filter: { id: row.id }, replacement: row, upsert: true },
      })));
    }
    for (const [name, rows] of Object.entries({ restaurants, dishes })) {
      const stored = await db.collection(name).find({}, { projection: { _id: 0, checkoutVersion: 0 } }).sort({ id: 1 }).toArray();
      deepStrictEqual(stored, rows);
    }
    console.log(db === test ? "Seeded test database." : "Seeded app database.");
  });
}

seed().catch(reportFailure);
