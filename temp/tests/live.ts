// Runs real multi-turn chats on the configured providers and prints each reply, provider and token count.
//   npx tsx --conditions=react-server temp/tests/live.ts <chats.json> [--fallback] [--only regex]
// chats.json: [{ "id": "...", "profile": {...}, "say": ["...", "<refresh>"] }]. Uses the test database and temporary accounts.
// Groq allows few tokens a minute, so calls wait for room. Paid fallback is off unless --fallback is given.
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { loadEnvConfig } from "@next/env";
import { NextRequest } from "next/server";
import { pace } from "./pace";
loadEnvConfig(process.cwd());
if (!process.argv.includes("--fallback")) process.env.ENABLE_PAID_FALLBACK = "false";
[process.env.MONGODB_DB, process.env.MONGODB_TEST_DB] = [process.env.MONGODB_TEST_DB, process.env.MONGODB_DB];
type Chat = { id: string; profile?: object; say: string[] };
const only = process.argv.includes("--only") ? new RegExp(process.argv[process.argv.indexOf("--only") + 1], "i") : /./;
const chats: Chat[] = JSON.parse(readFileSync(process.argv[2], "utf8")).filter((c: Chat) => only.test(c.id));
const usage = pace();
(async () => {
  const { database, service } = await import("../../server/account-http");
  const { POST } = await import("../../app/api/genie/route");
  const db = database();
  if (!/test/.test(db.databaseName)) throw Error("wrong database");
  const api = await service();
  const all: object[] = [];
  for (const chat of chats) {
    const profile = { city: "Bengaluru", diet: "nonveg", allergens: [], budget: 500, addressLine: "T", ...chat.profile };
    const { cookie } = await api.browser({ action: "signup", email: randomUUID() + "@example.org", password: randomUUID(), profile } as never, undefined, randomUUID());
    const { userId } = await api.sessionOwner(cookie!);
    let suggestion: string | undefined, confirmation: string | undefined;
    console.log("\n=== " + chat.id);
    try {
      for (const text of chat.say) {
        if (text === "<refresh>") { suggestion = confirmation = undefined; console.log("  (page refreshed)"); continue; }
        usage.reset();
        const start = performance.now();
        const response = await POST(new NextRequest("https://test.local/api/genie", { method: "POST", headers: { origin: "https://test.local", "content-type": "application/json", cookie: "__Host-twiggy=" + cookie }, body: JSON.stringify({ text, suggestion, confirmation }) }));
        const lines = (await response.text()).trim().split("\n").map((l) => JSON.parse(l));
        const ms = Math.round(performance.now() - start - usage.waited());
        suggestion = lines.findLast((l) => l.suggestion)?.suggestion;
        confirmation = lines.findLast((l) => l.confirmation)?.confirmation;
        const reply = lines.map((l) => l.text ?? l.error).filter(Boolean).join(" ¶ ").replaceAll("\n", " / ");
        const cart = ((await db.collection("carts").findOne({ _id: userId }))?.lines ?? []).map((l: { dishId: string; quantity: number }) => l.dishId + "x" + l.quantity).join(", ");
        console.log("> " + text + "\n    " + reply + (cart ? "\n    cart " + cart : "") + "\n    " + ms + " ms" + usage.notes());
        all.push({ chat: chat.id, text, reply, cart, ms, calls: usage.calls() });
      }
    } finally {
      for (const c of ["orders", "previews", "genieTurns"]) await db.collection(c).deleteMany({ owner: userId });
      for (const c of ["accounts", "carts", "genie"]) await db.collection(c).deleteOne({ _id: userId } as never);
    }
  }
  writeFileSync(".local/live77-" + Date.now() + ".json", JSON.stringify(all, null, 1));
  console.log("\nGroq requests left today: " + usage.left());
  await db.client.close();
})();
