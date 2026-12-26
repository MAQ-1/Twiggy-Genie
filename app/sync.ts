import type { Activity } from "../server/genie-tools";
import type { Update } from "./stream";

type Versions = { revision: number; policyVersion: number };
/** The later of two carts. Both numbers only rise, so an answer that is lower in either was overtaken. */
export function later<T extends Versions>(shown: T | undefined, next: T): T {
  return shown && (next.revision < shown.revision || next.policyVersion < shown.policyVersion) ? shown : next;
}

/** Whether menus, rules or orders on the page are older than the last cart check. */
export function behind(
  seen: { policyVersion: number; newest?: string },
  version: number,
  orders: { id: string }[] | undefined,
) {
  return !orders || seen.policyVersion > version || (!!seen.newest && !orders.some(({ id }) => id === seen.newest));
}

/** Puts a turn's finished steps on its last line. Steps cut off midway have no result to show. */
export function withSteps(lines: Update[], steps: Activity[]): Update[] {
  const done = steps.filter(({ state }) => state === "Completed" || state === "Failed");
  const last = lines.at(-1);
  if (!done.length || !last || last.mine) return lines;
  return [...lines.slice(0, -1), { ...last, completedActivities: done }];
}

/** How the page shows Genie's answer to a button outside the chat. A question needs an answer, so it opens the chat. */
export function aside(reply: Update): { chat: true } | { chat?: false; note: string } | undefined {
  if (!reply.text || reply.review || reply.placed) return;
  return reply.text.includes("?") ? { chat: true } : { note: reply.text.split("\n")[0] };
}
