import { llms } from "../docs/llms";

export const dynamic = "force-static";
export async function GET() {
  return new Response(await llms(), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
