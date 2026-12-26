// Reports model use, cost and latency from the last days. Rows hold no accounts or messages.
//   npm run metrics -- [--days 7] [--test]
import { parseArgs } from "node:util";
import { loadEnvConfig } from "@next/env";
import { database } from "../server/account-http";
import { summarize, type Metric } from "../server/metrics";
loadEnvConfig(process.cwd());
const { values } = parseArgs({ options: { days: { type: "string", default: "7" }, test: { type: "boolean" } } });
if (values.test)
  [process.env.MONGODB_DB, process.env.MONGODB_TEST_DB] = [process.env.MONGODB_TEST_DB, process.env.MONGODB_DB];
async function main() {
  const db = database();
  try {
    const since = new Date(Date.now() - Number(values.days) * 86_400_000);
    const rows = await db.collection<Metric>("genieMetrics").find({ at: { $gt: since } }).toArray();
    const report = summarize(rows);
    // Groq's list price per million tokens. An estimate, because the current key is not billed.
    const { input, cached, output } = report.groq;
    const listed = ((input - cached) * 0.17 + cached * 0.09 + output * 0.36) / 1e6;
    console.dir({ database: db.databaseName, ...report, groqAtListPriceUSD: Number(listed.toFixed(6)) }, { depth: 4 });
  } finally {
    await db.client.close();
  }
}
main().catch((error) => {
  console.error("Metrics failed", error instanceof Error ? error.name : "");
  process.exitCode = 1;
});
