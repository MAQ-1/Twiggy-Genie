import type { NextRequest } from "next/server";
import { database, service } from "../../../../server/account-http";
import { checkout } from "../../../../server/checkout";
import { sameAccount } from "../../../../server/identity";
import { orderEvents } from "../../../../server/order-events";
import { Refusal } from "../../../../server/refusal";

// Longer than one stream lasts. An order can outlive a stream, and EventSource then connects again by itself.
export const maxDuration = 60;

/** Live statuses of the signed-in user's own orders, as server-sent events. */
export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store, no-transform" };
  try {
    const cookie = request.cookies.get("__Host-twiggy")?.value;
    if (!cookie) throw new Refusal(401, "unauthorized", "Sign in again.");
    // The session alone decides whose orders these are. The account only catches a page left open after switching.
    const owner = await (await service()).sessionOwner(cookie);
    sameAccount(request.nextUrl.searchParams.get("account"), owner.userId);
    const { statuses } = checkout(database());
    const closed = new AbortController();
    const events = orderEvents(() => statuses(owner.userId), AbortSignal.any([request.signal, closed.signal]));
    // Read once before answering, so a failure is an error response and not an empty stream.
    let first: Awaited<ReturnType<typeof events.next>> | undefined = await events.next();
    const encoder = new TextEncoder();
    return new Response(
      new ReadableStream({
        start: (controller) => controller.enqueue(encoder.encode("retry: 2000\n\n")),
        async pull(controller) {
          try {
            const { done, value } = first ?? (await events.next());
            first = undefined;
            if (done) controller.close();
            else controller.enqueue(encoder.encode(value ? "data: " + JSON.stringify(value) + "\n\n" : ":\n\n"));
          } catch {
            // The browser connects again and starts from the current state.
            controller.close();
          }
        },
        cancel: () => closed.abort(),
      }),
      { headers: { ...headers, "Content-Type": "text/event-stream; charset=utf-8", "X-Accel-Buffering": "no" } },
    );
  } catch (error) {
    const { status, reason, message } = error instanceof Refusal ? error : new Refusal(503, "unavailable", "Order updates are unavailable. Try again shortly.");
    return Response.json({ reason, message }, { status, headers });
  }
}
