import assert from "node:assert/strict";
import test from "node:test";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

const legacy = "2025-11-25";
const modern = "2026-07-28";

function factory() {
  const server = new McpServer({ name: "transport-test", version: "1" });
  server.registerTool("probe", {
    description: "Echo a test value",
    inputSchema: z.object({ value: z.string() }),
  }, ({ value }) => ({ content: [{ type: "text", text: value }] }));
  return server;
}

async function exchange(version: string, method: string, params: object = {}) {
  const handler = createMcpHandler(factory, { legacy: "stateless" });
  const headers = new Headers({
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  });
  const meta = version === legacy ? {} : {
    _meta: {
      "io.modelcontextprotocol/protocolVersion": version,
      "io.modelcontextprotocol/clientCapabilities": {},
    },
  };
  if (method !== "initialize") headers.set("MCP-Protocol-Version", version);
  if (version !== legacy) {
    headers.set("Mcp-Method", method);
    if (method === "tools/call") headers.set("Mcp-Name", "probe");
  }
  const body = { jsonrpc: "2.0", id: method.startsWith("notifications/") ? undefined : 1,
    method, params: { ...meta, ...params } };
  try {
    const response = await handler.fetch(new Request("https://test.invalid/mcp", {
      method: "POST", headers, body: JSON.stringify(body),
    }));
    const raw = await response.text();
    const data = raw.startsWith("event:") ? raw.split("data: ")[1] : raw;
    const reply = data ? JSON.parse(data) : null;
    console.log(JSON.stringify({ version, body, status: response.status, reply }));
    return { status: response.status, reply };
  } finally {
    await handler.close();
  }
}

for (const version of [legacy, modern]) {
  test(version + " lists and calls across fresh handlers", async () => {
    if (version === legacy) {
      const init = await exchange(version, "initialize", {
        protocolVersion: version, clientInfo: { name: "fixture", version: "1" }, capabilities: {},
      });
      assert.equal(init.reply.result.protocolVersion, version);
      assert.equal((await exchange(version, "notifications/initialized")).status, 202);
    }
    const list = await exchange(version, "tools/list");
    assert.equal(list.status, 200);
    assert.equal(list.reply.result.tools[0].name, "probe");
    const call = await exchange(version, "tools/call", { name: "probe", arguments: { value: "ok" } });
    assert.equal(call.status, 200);
    assert.deepEqual(call.reply.result.content, [{ type: "text", text: "ok" }]);
  });
}

test("rejects unknown protocol versions", async () => {
  const result = await exchange("2099-01-01", "tools/list");
  assert.equal(result.status, 400);
  assert.equal(result.reply.error.code, -32022);
});

