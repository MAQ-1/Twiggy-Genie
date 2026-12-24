import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { z } from "zod";
import { restaurant, dish } from "../server/catalogue";

export const directory = "1797832421911-twiggy_genie_v1/twiggy_genie_v1/";

async function readRows<T extends { id: string; name: string }>(
  name: string, schema: z.ZodType<T>, count: number, digest: string,
) {
  const path = directory + name;
  const rows = z.array(schema).length(count).parse(JSON.parse(await readFile(path + ".json", "utf8")));
  const pairs = rows.map(row => [row.id, row.name]);
  if (new Set(rows.map(row => row.id)).size !== count ||
      createHash("sha256").update(JSON.stringify(pairs)).digest("hex") !== digest) {
    throw new Error("Unexpected catalogue IDs or display names");
  }
  // The v1 CSV has one physical line per record, with quoted descriptions.
  const [header, ...lines] = (await readFile(path + ".csv", "utf8")).trimEnd().split(/\r?\n/);
  const fields = header.split(",");
  if (lines.length !== count || fields.length !== Object.keys(rows[0]).length ||
      new Set(fields).size !== fields.length) throw new Error("Unexpected CSV shape");
  rows.forEach((row, i) => {
    const cells = [...("," + lines[i]).matchAll(/,("(?:[^"]|"")*"|[^,"]*)/g)];
    if (cells.length !== fields.length || cells.map(m => m[0]).join("") !== "," + lines[i])
      throw new Error("Invalid CSV record");
    fields.forEach((field, j) => {
      const value = row[field as keyof T];
      const cell = cells[j][1].replace(/^"|"$/g, "").replaceAll('""', '"');
      const expected = Array.isArray(value) ? value.join(";") :
        typeof value === "boolean" ? (value ? "True" : "False") : String(value);
      if (!Object.hasOwn(row, field) || (typeof value === "number"
        ? !cell.trim() || Number(cell) !== value : cell !== expected))
        throw new Error("CSV mismatch at " + row.id + " " + field);
    });
  });
  return rows;
}

export async function readCatalogue() {
  const raw = await readRows("restaurants", restaurant.extend({ description: z.string() }).strict(),
    120, "85f1a3eea136c33a85652cbe4a2c14dc4c6c360efb23dd7a93aca31adba4aa66");
  const restaurants = raw.map(row => restaurant.parse(row));
  const dishes = await readRows("dishes", dish.strict(), 3000,
    "fbaf0dbe3935d3106f7f4c48e034bca03e52ae8f3c4782074930b34265c9aaf4");
  if (new Set(restaurants.map(r => r.city)).size !== 6 ||
      restaurants.some(r => dishes.filter(d => d.restaurant_id === r.id).length !== 25))
    throw new Error("Invalid restaurant coverage");
  return { restaurants, dishes };
}
