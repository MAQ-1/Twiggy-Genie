import type { Activity } from "../server/genie-tools";
import type { CartUpdate } from "../server/genie";
import type { Review } from "./orders";
import type { Cart } from "./discovery";
export type Update = {
  activity?: Activity;
  review?: Review;
  dishId?: string;
  choices?: string[];
  /** The order this reply is about. Its card shows the live status, not this one. */
  tracking?: { status: string; orderId: string; updatedAt: string };
  mine?: boolean;
  time?: number;
  text?: string;
  error?: string;
  reason?: string;
  orders?: boolean;
  waiting?: string | null;
  /** The user's newest order, sent with each cart check. */
  newest?: string | null;
  /** This reply placed an order. */
  placed?: { orderId: string };
  /** Says this order arrived. Added once per order, by the page. */
  delivered?: string;
  /** This reply turned down the waiting preview. */
  declined?: boolean;
  step?: string;
  cart?: Cart;
  /** Genie changed the cart in this reply. */
  updated?: CartUpdate;
  /** The reply is a yes or no question about the cart. This is the label for yes. */
  asks?: string;
  /** The user asked Genie to forget the chat. */
  forgot?: boolean;
  confirmation?: string;
  /** A saved order preview. Its confirmation ID was not kept, so it can only be asked for again. */
  preview?: boolean;
  /** Where the cart in this reply is going. Shown now, never saved. */
  address?: string;
  suggestion?: string;
  settings?: boolean;
  /** The turn's finished steps, failed ones included, on its last line only. */
  completedActivities?: Activity[];
};
// The session ended, or another tab signed in to a different account.
export class AccountError extends Error {
  constructor(readonly reason: "unauthorized" | "account_changed") {
    super("Your session changed.");
  }
}
export function checkAccount(reason: unknown) {
  if (reason === "unauthorized" || reason === "account_changed") throw new AccountError(reason);
}
export async function stream(account: string, input: object, receive: (event: Update) => void) {
  const response = await fetch("/api/genie", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Twiggy-Account": account },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(35000),
  });
  if (response.status === 401 || response.status === 403) throw new AccountError("unauthorized");
  if (!response.ok || !response.body) throw Error();
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const lines = (pending + value).split("\n");
    pending = lines.pop()!;
    for (const line of lines) {
      const event: Update = JSON.parse(line);
      checkAccount(event.reason);
      receive(event);
    }
  }
}
