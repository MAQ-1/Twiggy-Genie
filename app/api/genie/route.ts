import { NextRequest } from "next/server";
import { z } from "zod";
import { genieTools } from "../../../server/genie-tools";
import { turn } from "../../../server/genie";
import { edit } from "../../../server/cart";
import { cart } from "../../../server/mcp";
import { dish } from "../../../server/catalogue";
import { Refusal } from "../../../server/refusal";

const input = z.union([
  z.strictObject({ edit }),
  z.strictObject({ track: z.uuid(), cancel: z.literal(true).optional() }),
  z.strictObject({ cart: z.literal(true) }),
  z.strictObject({ dish: dish.shape.id }),
  z.strictObject({
    text: z.string().trim().min(1).max(400),
    confirmation: z.uuid().optional(),
    suggestion: z.uuid().optional(),
  }),
]);
export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store", "Content-Type": "application/x-ndjson" };
  const cookie = request.cookies.get("__Host-twiggy")?.value;
  if (
    !cookie ||
    request.headers.get("origin") !== request.nextUrl.origin ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return new Response(null, { status: 403, headers });
  const data = input.safeParse(await request.json().catch(() => null));
  if (!data.success) return new Response(null, { status: 400, headers });
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(30000)]);
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      async start(controller) {
        function emit(event: object) {
          if (!request.signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        }
        try {
          const tools = await genieTools(
            cookie,
            (step) => emit({ step }),
            signal,
            undefined,
            (activity) => emit({ activity }),
            (cart) => emit({ cart }),
          );
          if ("cart" in data.data) emit({ cart: await tools.call("view_cart", {}, cart) });
          else if ("edit" in data.data) await tools.call("add_to_cart", data.data, cart);
          else if ("track" in data.data)
            emit({
              tracking: await tools.call(
                data.data.cancel ? "cancel_order" : "track_order",
                { orderId: data.data.track },
                z.object({ orderId: z.uuid(), status: z.string() }),
              ),
            });
          else if ("dish" in data.data)
            await turn(tools, "", undefined, emit, signal, undefined, null, data.data.dish);
          else
            await turn(
              tools,
              data.data.text,
              data.data.confirmation,
              emit,
              signal,
              undefined,
              data.data.suggestion ?? null,
            );
        } catch (error) {
          emit({
            error:
              error instanceof Refusal
                ? error.message
                : error instanceof Error && error.message === "Credit limit"
                  ? "Genie has reached its spending limit."
                  : "Genie is unavailable. Check your cart before trying again.",
          });
        } finally {
          controller.close();
        }
      },
    }),
    { headers },
  );
}
