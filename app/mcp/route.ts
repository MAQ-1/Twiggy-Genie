import { handleMcp } from "../../server/mcp";

export const runtime = "nodejs";

export function POST(request: Request) {
  return handleMcp(request);
}
