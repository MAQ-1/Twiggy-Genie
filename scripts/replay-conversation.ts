import { loadEnvConfig } from "@next/env";
import { NextRequest } from "next/server";
import assert from "node:assert/strict";
import { database, service } from "../server/account-http";
import { POST } from "../app/api/genie/route";
loadEnvConfig(process.cwd());
// Use the test database. Fill it once with npm run seed -- --test.
[process.env.MONGODB_DB, process.env.MONGODB_TEST_DB] = [process.env.MONGODB_TEST_DB, process.env.MONGODB_DB];
// This regression must run without an inference provider.
process.env.GROQ_API_KEY = "";
delete process.env.AICREDITS_API_KEY;
const db = database();
async function main() {
  const api = await service();
  const { cookie } = await api.browser(
    {
      action: "signup",
      email: crypto.randomUUID() + "@example.org",
      password: crypto.randomUUID(),
      profile: { city: "Delhi", diet: "nonveg", budget: 500, addressLine: "Test road", allergens: [] },
    },
    undefined,
    "replay72",
  );
  const { userId: owner } = await api.sessionOwner(cookie!);
  let suggestion: string | undefined, confirmation: string | undefined;
  async function events(input:object) {
    const r = await POST(
      new NextRequest("https://test.local/api/genie", {
        method: "POST",
        headers: {
          origin: "https://test.local",
          "content-type": "application/json",
          cookie: "__Host-twiggy=" + cookie,
        },
        body: JSON.stringify(input),
      }),
    );
    assert.equal(r.status, 200);
    const lines = (await r.text())
      .trim()
      .split("\n")
      .map((x) => JSON.parse(x));
    for(const {activity} of lines){
      if(!activity)continue;
      assert(!JSON.stringify(activity).includes(cookie!));
      if(activity.state==="Completed")assert(activity.duration>=0);
    }
    return lines;
  }
  async function send(text:string){
    const lines=await events({text,suggestion,confirmation});
    suggestion = lines.find((x) => x.suggestion)?.suggestion;
    confirmation = lines.find((x) => x.confirmation)?.confirmation;
    const answer = lines
      .map((x) => x.text || x.error)
      .filter(Boolean)
      .join("\n");
    assert(!lines.some((x) => x.error), text);
    return answer;
  }
  const cart = async () => (await db.collection("carts").findOne({ _id: owner }))?.lines ?? [];
  try {
    assert.match(await send("add some fruits and nuts choclates"), /Chocolate Brownie/);
    const rice = await send("add biryani");
    assert.match(rice, /Rice|Khichdi/);
    assert.deepEqual(await cart(), []);
    await send("ok then just add that what is available here");
    const saved = await cart();
    assert.deepEqual(saved, [{ dishId: rice.match(/D\d{4}/)![0], quantity: 1 }]);
    await send("chicken kathi roll");
    assert.match(await send("yes"), /combine restaurants/);
    await send("give me a fresh order preivew first");
    assert(confirmation);
    await send("kathi roll");
    assert(!confirmation);
    assert.match(await send("yes add that to my cart"), /combine restaurants/);
    assert.deepEqual(await cart(), saved);
    await send("remove the last one");
    assert.deepEqual(await cart(), []);
    await send("kathi roll");
    suggestion = crypto.randomUUID();
    await send("yes");
    assert.deepEqual(await cart(), []);
    await send("chicken kathi roll");
    await send("no");
    await send("yes add that to my cart");
    assert.deepEqual(await cart(), []);
    const roll = await send("chicken kathi roll");
    const key = suggestion;
    await send("yes");
    assert.deepEqual(await cart(), [{ dishId: roll.match(/D\d{4}/)![0], quantity: 1 }]);
    suggestion = key;
    await send("yes");
    assert.equal((await cart())[0].quantity, 1);
    await send("kathi roll");
    await send("yes add that to my cart");
    assert.equal((await cart())[0].quantity, 2);
    await send("preview");
    assert(confirmation);
    await send("no");
    await send("yes");
    const current=(await events({cart:true})).find(e=>e.cart).cart;
    const edit={operation:"set",dishId:current.items[0].id,quantity:3,revision:current.revision};
    const changed=await events({edit});
    assert.deepEqual(changed.filter(e=>e.activity).map(e=>e.activity.state),["Pending","Running","Completed"]);
    assert.equal(changed.find(e=>e.cart).cart.items[0].quantity,3);
    const stale=await events({edit});
    assert(stale.some(e=>e.activity?.state==="Failed"));
    assert.equal((await cart())[0].quantity,3);
    await send("replace chicken kathi roll with dosa");
    assert.equal((await cart())[0].dishId,edit.dishId);
    assert.equal(await db.collection("orders").countDocuments({ owner }), 0);
    console.log("Delhi conversation passed. Verified cart, interrupted preview, stale replies and zero orders.");
  } finally {
    for (const n of ["orders", "previews"]) await db.collection(n).deleteMany({ owner });
    for (const n of ["accounts", "carts", "genie"]) await db.collection(n).deleteOne({ _id: owner });
  }
}
main()
  .catch((e) => {
    console.error("Replay failed", e.name);
    process.exitCode = 1;
  })
  .finally(() => db.client.close());
