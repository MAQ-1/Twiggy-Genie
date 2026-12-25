// Replays chats for one profile and prints every reply. Free unless --live is given: without it, model calls are only listed.
import { randomUUID } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { NextRequest } from "next/server";
loadEnvConfig(process.cwd());
const live = process.argv.includes("--live");
[process.env.MONGODB_DB, process.env.MONGODB_TEST_DB] = [process.env.MONGODB_TEST_DB, process.env.MONGODB_DB];
const chats: string[][] = JSON.parse(process.argv[2]);
const real = globalThis.fetch;
const calls = new Map<string, string>();
globalThis.fetch = async (url, init) => {
  const target = String(url instanceof Request ? url.url : url);
  // The app books a call's top price before sending it, so quote almost nothing when calls are blocked.
  if (!live && target.endsWith("/models")) {
    const model = (await (await real(url, init)).json()).data.find((m: { id: string }) => m.id === process.env.AICREDITS_MODEL);
    return Response.json({ data: [{ ...model, input_cost_per_token_inr: 1e-12, output_cost_per_token_inr: 1e-12 }] });
  }
  if (live || !target.startsWith("https://api.aicredits.in/")) {
    const response = await real(url, init);
    if (target.includes("completions")) {
      const text = await response.text();
      const args = text.split("\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6)).choices?.[0]?.delta?.tool_calls?.[0]?.function?.arguments ?? "").join("");
      calls.set(JSON.parse(String(init?.body)).messages.at(-1).content, args);
      return new Response(text, { status: response.status, headers: response.headers });
    }
    return response;
  }
  calls.set(JSON.parse(String(init?.body)).messages.at(-1).content, "NEEDS MODEL");
  throw Error("not called");
};
(async () => {
  const { database, service } = await import("../../server/account-http");
  const { POST } = await import("../../app/api/genie/route");
  const db = database();
  if (db.databaseName !== "twiggy_test") throw Error("wrong database");
  const api = await service();
  const run = async (chat: string[]) => {
    const profile = { city: "Delhi", diet: "nonveg", allergens: ["nuts"], budget: 500, addressLine: "T" };
    const { cookie } = await api.browser({ action: "signup", email: randomUUID() + "@example.org", password: randomUUID(), profile } as never, undefined, randomUUID());
    const { userId } = await api.sessionOwner(cookie!);
    const out: string[] = [];
    let suggestion: string | undefined, confirmation: string | undefined;
    for (const text of chat) {
      if (text === "<refresh>") { suggestion = confirmation = undefined; out.push("  (page refreshed)"); continue; }
      const response = await POST(new NextRequest("https://test.local/api/genie", { method: "POST", headers: { origin: "https://test.local", "content-type": "application/json", cookie: "__Host-twiggy=" + cookie }, body: JSON.stringify({ text, suggestion, confirmation }) }));
      const lines = (await response.text()).trim().split("\n").map((l) => JSON.parse(l));
      suggestion = lines.find((l) => l.suggestion)?.suggestion;
      confirmation = lines.find((l) => l.confirmation)?.confirmation;
      const cart = await db.collection("carts").findOne({ _id: userId });
      out.push("> " + text + (calls.has(text) ? "   [model " + calls.get(text)!.slice(0, 230) + "]" : ""), "    " + lines.map((l) => l.text ?? l.error).filter(Boolean).join(" ¶ ").replaceAll("\n", " / "), "    cart: " + ((cart?.lines ?? []).map((l: { dishId: string; quantity: number }) => l.dishId + "x" + l.quantity).join(", ") || "empty"));
    }
    for (const c of ["orders", "previews"]) await db.collection(c).deleteMany({ owner: userId });
    for (const c of ["accounts", "carts", "genie"]) await db.collection(c).deleteOne({ _id: userId });
    return out.join("\n");
  };
  const queue = chats.map((c, i) => [c, i] as const), results: string[] = [];
  await Promise.all(Array.from({ length: live ? 1 : 5 }, async () => { for (let n = queue.shift(); n; n = queue.shift()) results[n[1]] = await run(n[0]).catch((e) => "FAILED " + e.message); }));
  console.log(results.join("\n\n"));
  await db.client.close();
})();
