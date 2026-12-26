import type { Update } from "./stream";

const key = "twiggy-chat";
const limit = 60;
/** Come back within this long and the chat is as you left it. */
export const away = 10 * 60_000;

/** `at` is when the chat was last used or on screen. The ID keeps each chat's memory apart on the server. */
export type Conversation = { id: string; at: number; lines: Update[]; suggestion?: string };
/** The chat on screen, and the earlier one the user can go back to today. */
export type Chats = { now: Conversation; before?: Conversation };

export const unfinished = ({ activity }: Update) =>
  activity?.state === "Pending" || activity?.state === "Running";
export const blank = (lines: Update[] = []): Conversation => ({ id: crypto.randomUUID(), at: Date.now(), lines });

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
/** What to show someone who opens the chat at `time`. Returns the same object when nothing changes. */
export function resume(chats: Chats, time = Date.now()): Chats {
  const { now, before } = chats;
  if (now.lines.length && time - now.at < away) return chats;
  const earlier = now.lines.length ? now : before;
  const kept = earlier && sameDay(earlier.at, time) ? earlier : undefined;
  if (!now.lines.length && kept === before) return chats;
  return { now: now.lines.length ? blank() : now, before: kept };
}

// Older saved chats have the delivery address on its own line under the total.
const oldAddress = /^(₹\d+ · \d+ min)\n[^]*, (?:Bengaluru|Chennai|Delhi|Hyderabad|Mumbai|Pune)$/m;
// Consent and addresses are never kept, so an old preview can't be approved.
const clean = ({ confirmation, ...line }: Update): Update => ({
  ...line,
  ...(confirmation && { preview: true }),
  ...(line.text && !line.mine && { text: line.text.replace(oldAddress, "$1") }),
});
const slim = (chat: Conversation): Conversation => ({
  ...chat,
  lines: chat.lines.slice(-limit).map((line) => ({ ...clean(line), review: undefined, cart: undefined, address: undefined })),
});
/** Keeps the chats in this browser until the user logs out. */
export function save(account: string, { now, before }: Chats, storage: Storage = localStorage) {
  try {
    const next = JSON.stringify({ account, now: slim(now), before: before && slim(before) });
    if (storage.getItem(key) !== next) storage.setItem(key, next);
  } catch {
    // Storage can be full or blocked. The chat still works.
  }
}
/** The saved chats as they are, or nothing when they belong to another account. */
export function read(account: string, storage: Storage = localStorage): Chats | undefined {
  try {
    const saved = JSON.parse(storage.getItem(key) ?? "null");
    if (saved?.account !== account || !Array.isArray(saved.now?.lines)) return;
    const tidy = (chat: Conversation) => ({ ...chat, lines: chat.lines.map(clean) });
    return { now: tidy(saved.now), before: Array.isArray(saved.before?.lines) ? tidy(saved.before) : undefined };
  } catch {}
}
/** The chats to open the page with. */
export function load(account: string, storage?: Storage, time?: number): Chats {
  const saved = read(account, storage);
  if (!saved) return { now: blank() };
  const { lines } = saved.now;
  const last = lines.at(-1);
  const done = lines.filter((line) => !unfinished(line));
  if (last?.mine || last?.activity)
    done.push({
      error: "This reply was interrupted. Check your cart and Orders before trying again.",
      orders: true,
    });
  return resume({ ...saved, now: { ...saved.now, lines: done } }, time);
}
/** Follows the copy another tab saved. Lines this tab already shows keep the approval and address the copy leaves out. */
export function follow(shown: Conversation, saved: Chats): Chats {
  if (saved.now.id !== shown.id) return saved;
  const known = (line: Update) => shown.lines.find((own) => !own.mine && own.time === line.time && own.text === line.text);
  return { ...saved, now: { ...saved.now, lines: saved.now.lines.map((line) => (!line.mine && line.time && known(line)) || line) } };
}
export function clear() {
  try {
    localStorage.removeItem(key);
  } catch {}
}
export const listen = (changed: () => void) => {
  const heard = (event: StorageEvent) => event.key === key && changed();
  window.addEventListener("storage", heard);
  return () => window.removeEventListener("storage", heard);
};

// Answers and buttons, which say nothing about what the chat was about.
const reply =
  /^(?:(?:yes|yeah|no|ok(?:ay)?|sure|haan|nahi|thanks?|thank you|hi|hello|hey)\b.{0,12}|add (?:it|that|this|them|these).{0,12}|make it .{1,8}|add to cart|replace cart|not now|confirm.*|cancel.*|preview.*|check ?out|order (?:this|it)|\d+)[.!?]*$/i;
const short = (text: string, max: number) => (text.length > max ? text.slice(0, max - 1).trimEnd() + "…" : text);

/** One line on what a chat was about: the last thing asked for, and what came of it. */
export function describe({ lines }: Conversation): string {
  const asked = lines.findLast((line) => line.mine && line.text && !reply.test(line.text.trim()))?.text;
  let outcome = "";
  for (let i = lines.length - 1; i >= 0 && !outcome; i--) {
    const { text = "", updated, mine, suggestion, dishId } = lines[i];
    if (mine) continue;
    if (text.startsWith("Order placed · ")) outcome = "Order placed";
    else if (updated) {
      const { items } = updated.cart;
      const names = items.slice(0, 2).map((i) => i.quantity + " × " + i.name).join(", ");
      outcome = items.length ? names + (items.length > 2 ? " and " + (items.length - 2) + " more" : "") + " in your cart" : "Cart emptied";
    } else if (suggestion || dishId) {
      const name = /^[^·\n]+ · (.+?)(?: \(D\d{4}\))? · ₹/.exec(text)?.[1];
      if (name) outcome = "Suggested " + name;
    } else {
      const names = [...text.matchAll(/^\d+\. (.+?) · ₹/gm)].map((m) => m[1]);
      if (names.length) outcome = "Suggested " + names.slice(0, 2).join(", ") + (names.length > 2 ? " and " + (names.length - 2) + " more" : "");
    }
  }
  return [asked && "“" + short(asked.trim(), 60) + "”", outcome].filter(Boolean).join(" • ") || "Pick up where you left off";
}
