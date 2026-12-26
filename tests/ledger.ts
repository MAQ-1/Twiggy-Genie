import { randomUUID } from "node:crypto";
import type { TestContext } from "node:test";
import { Db } from "mongodb";

// Mocked model calls must not spend the test database's real allowance or daily limit, which are never reset.
// Gives this run its own copies and returns a function that drops them.
export function separateLedger(t: TestContext, db: Db) {
  const suffix = "-mock-" + randomUUID();
  const names = ["aiAllowance", "aiStatus"];
  const real = Db.prototype.collection;
  const collection = function (this: Db, name: string, ...rest: []) {
    return real.call(this, names.includes(name) ? name + suffix : name, ...rest);
  };
  t.mock.method(Db.prototype, "collection", collection as typeof real);
  return () => Promise.all(names.map((name) => db.dropCollection(name + suffix)));
}
