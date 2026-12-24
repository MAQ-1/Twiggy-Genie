import { loadEnvConfig } from "@next/env";
import { MongoClient, type Db } from "mongodb";
import { databaseConfig } from "../server/config";

export async function withDatabases(task: (app: Db, test: Db) => Promise<void>) {
  loadEnvConfig(process.cwd());
  const config = databaseConfig();
  const client = new MongoClient(config.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  try {
    await client.connect();
    await task(client.db(config.MONGODB_DB), client.db(config.MONGODB_TEST_DB));
  } finally {
    await client.close();
  }
}

export function reportFailure() {
  console.error("Check the dataset, Atlas URI, network access, permissions and distinct database names. Connection details withheld.");
  process.exitCode = 1;
}
