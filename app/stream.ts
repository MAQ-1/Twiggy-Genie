import type { Activity } from "../server/genie-tools";
import type { Review } from "./orders";
import type { Cart } from "./discovery";
export type Update = {
  activity?: Activity;
  review?: Review;
  dishId?: string;
  choices?: string[];
  tracking?: { status: string; orderId: string };
  mine?: boolean;
  time?: number;
  text?: string;
  error?: string;
  step?: string;
  cart?: Cart;
  confirmation?: string;
  suggestion?: string;
  settings?: boolean;
};
export async function stream(input: object, receive: (event: Update) => void) {
  const response = await fetch("/api/genie", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(35000),
  });
  if (!response.ok || !response.body) throw Error();
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const lines = (pending + value).split("\n");
    pending = lines.pop()!;
    for (const line of lines) receive(JSON.parse(line));
  }
}
