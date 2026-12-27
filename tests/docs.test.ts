import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { inputs, outputs } from "../app/docs/fields";
import { llms } from "../app/docs/llms";
import { toolList } from "../server/tool-list";

const folder = "content/docs/mcp/";
const names = ["add_to_cart", "cancel_order", "get_menu", "place_order", "preview_order",
  "search_restaurants", "track_order", "view_cart"];

test("every tool says whether it reads, writes or can't be undone", async () => {
  const tools = await toolList();
  assert.deepEqual(tools.map((tool) => tool.name).sort(), names);
  const having = (hint: "readOnlyHint" | "destructiveHint") =>
    tools.filter((tool) => tool.annotations[hint]).map((tool) => tool.name).sort();
  assert.deepEqual(having("readOnlyHint"), ["track_order"]);
  assert.deepEqual(having("destructiveHint"), ["add_to_cart", "cancel_order", "place_order"]);
  for (const { annotations } of tools) {
    assert.ok(annotations.title);
    assert.equal(annotations.openWorldHint, false);
  }
});

test("every tool input and output is documented", async () => {
  for (const tool of await toolList()) {
    const properties = tool.inputSchema.properties as Record<string, unknown>;
    for (const name of Object.keys(properties)) {
      const field = inputs(tool).find((row) => row.name === name);
      assert.ok(field && /[a-z]/i.test(field.about), tool.name + "." + name + " needs a description");
    }
    assert.ok(outputs(tool).length, tool.name + " has no outputs");
  }
});

test("the tools page and llms.txt cover exactly the live tools", async () => {
  const page = readFileSync(folder + "tools.mdx", "utf8");
  assert.deepEqual([...page.matchAll(/<Tool name="(\w+)"/g)].map((match) => match[1]).sort(), names);
  for (const name of names) assert.match(page, new RegExp("^## " + name + "$", "m"));
  const text = await llms();
  assert.deepEqual([...text.matchAll(/^### (\w+)$/gm)].map((match) => match[1]).sort(), names);
  assert.doesNotMatch(text, /undefined|\[object/);
});

test("links between docs pages lead somewhere", async () => {
  const files = readdirSync(folder).filter((name) => name.endsWith(".mdx"));
  const pages = new Set(files.map((name) => name === "index.mdx" ? "/docs/mcp" : "/docs/mcp/" + name.slice(0, -4)));
  for (const text of [...files.map((name) => readFileSync(folder + name, "utf8")), await llms()])
    for (const [link] of text.matchAll(/\/docs\/mcp(?:\/[a-z]+)?/g)) assert.ok(pages.has(link), link);
});
