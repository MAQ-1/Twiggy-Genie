import "server-only";
import type { ObjectId } from "mongodb";
import { z } from "zod";
import { type dependencies, handleMcp } from "./mcp";

const schema = z.record(z.string(), z.unknown());
const reply = z.object({
  result: z.object({
    tools: z.array(z.object({
      name: z.string(), description: z.string(), inputSchema: schema, outputSchema: schema,
      annotations: z.object({
        title: z.string(), readOnlyHint: z.boolean(), destructiveHint: z.boolean(),
        idempotentHint: z.boolean().optional(), openWorldHint: z.boolean(),
      }),
    })),
  }),
});
export type Tool = z.infer<typeof reply>["result"]["tools"][number];

// Ask the real handler for its tools, so the docs always match what clients receive.
// Listing touches no account, cart or menu, so it needs no database.
export async function toolList(): Promise<Tool[]> {
  const nobody = { userId: "" as unknown as ObjectId, kind: "regular" };
  const offline = { auth: Promise.resolve({ bearer: async () => nobody, admit: async () => {} }), catalogue: {}, commerce: {} };
  const response = await handleMcp(new Request("http://localhost/mcp", {
    method: "POST",
    headers: { authorization: "Bearer docs", "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  }), () => offline as unknown as ReturnType<typeof dependencies>);
  const text = await response.text();
  return reply.parse(JSON.parse(/^data: (.+)$/m.exec(text)?.[1] ?? text)).result.tools;
}
