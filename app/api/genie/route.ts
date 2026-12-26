import { NextRequest } from "next/server";
import { z } from "zod";
import { genieTools } from "../../../server/genie-tools";
import { database } from "../../../server/account-http";
import { checkout } from "../../../server/checkout";
import { turn } from "../../../server/genie";
import { edit } from "../../../server/cart";
import { cart } from "../../../server/mcp";
import { dish } from "../../../server/catalogue";
import { sameAccount } from "../../../server/identity";
import { conversation } from "../../../server/memory";
import { Refusal } from "../../../server/refusal";

// Which chat this belongs to. The server keeps each one's memory apart.
const chat = z.uuid().optional();
const input = z.union([
  z.strictObject({ edit }),
  z.strictObject({ track: z.uuid(), cancel: z.literal(true).optional() }),
  z.strictObject({ cart: z.literal(true) }),
  z.strictObject({ dish: dish.shape.id, chat }),
  z.strictObject({ again: z.uuid(), chat }),
  z.strictObject({
    text: z.string().trim().min(1).max(400),
    confirmation: z.uuid().optional(),
    suggestion: z.uuid().optional(),
    chat,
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
          const login = await genieTools(
            cookie,
            (step) => emit({ step }),
            signal,
            undefined,
            (activity) => emit({ activity }),
            (cart) => emit({ cart }),
          );
          sameAccount(request.headers.get("x-twiggy-account"), login.owner.userId);
          const tools = { ...login, session: conversation(login.session, "chat" in data.data ? data.data.chat : undefined) };
          if ("cart" in data.data) {
            const current = await tools.call("view_cart", {}, cart);
            const [waiting, newest] = await Promise.all([tools.waiting(current.revision), tools.newestOrder()]);
            emit({ cart: current, waiting, newest });
          } else if ("edit" in data.data) await tools.call("add_to_cart", data.data, cart);
          else if ("track" in data.data) {
            const { orderId } = await tools.call(
              data.data.cancel ? "cancel_order" : "track_order",
              { orderId: data.data.track },
              z.object({ orderId: z.uuid() }),
            );
            const [{ status, updatedAt }] = await checkout(database()).pastOrders(login.owner.userId, orderId);
            emit({ tracking: { orderId, status, updatedAt: updatedAt.toISOString() } });
          } else if ("dish" in data.data)
            await turn(tools, "", undefined, emit, signal, undefined, null, data.data.dish);
          else if ("again" in data.data)
            await turn(tools, "", undefined, emit, signal, undefined, null, undefined, data.data.again);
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
          // The order may exist even though the reply to an approval failed.
          const unsure = "text" in data.data && !!data.data.confirmation;
          if (error instanceof Refusal && !(unsure && error.reason === "unavailable"))
            emit({ error: error.message, reason: error.reason });
          else if (error instanceof Error && error.message === "Credit limit")
            emit({ error: "Genie has reached its spending limit." });
          else if (unsure)
            emit({
              error: "Genie couldn’t confirm the result. Check Orders before trying again.",
              orders: true,
            });
          else emit({ error: "Genie is unavailable. Check your cart before trying again." });
        } finally {
          controller.close();
        }
      },
    }),
    { headers },
  );
}
