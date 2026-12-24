import assert from "node:assert/strict";
import test from "node:test";
import { databaseConfig } from "../server/config";

test("database configuration is independent of LLM access", () => {
  const env = {
    NODE_ENV: "test", MONGODB_URI: "mongodb+srv://private.example.invalid",
    MONGODB_DB: "twiggy", MONGODB_TEST_DB: "twiggy_test",
  } as const;
  assert.deepEqual(databaseConfig(env), {
    MONGODB_URI: env.MONGODB_URI, MONGODB_DB: "twiggy", MONGODB_TEST_DB: "twiggy_test",
  });
  for (const name of ["", "twiggy", "TWIGGY"]) {
    assert.throws(() => databaseConfig({ ...env, MONGODB_TEST_DB: name }),
      { message: "Expected an Atlas URI and two distinct database names." });
  }
});
