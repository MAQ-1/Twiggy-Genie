import "server-only";
import type { Db, ObjectId } from "mongodb";
import { singular } from "./catalogue";
import { aiSettings } from "./config";

// Conversation memory, stored per account and login session so any server instance can read it.
// It only helps a model understand a message. Diets, allergies, limits, prices, carts and orders
// always come from their own records.

export type Shown = {
  id: string;
  name: string;
  price: number;
  spice: number;
  minutes: number;
  rating: number;
  venue: string;
  restaurantId: string;
  // Why it was picked, so Genie can explain itself truthfully later.
  why?: "venue" | "cheapest" | "fastest" | "rated" | "closest" | "asked";
  // Set on a fresh lookup when current restrictions rule it out. Never stored.
  blocked?: string;
};
type Exchange = {
  owner: ObjectId;
  session: string;
  at: Date;
  expires: Date;
  said: string;
  reply: string;
  // In the order Genie displayed them.
  dishes: Shown[];
};

const kept = 7 * 86_400_000; // as long as a login session
export const idle = 2 * 3_600_000; // after this, an exchange is history, not the current conversation
const scanned = 60;
// An order ID means nothing to a model, and it began as a confirmation ID.
const ids = /(?: · )?\b[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\b(?: · )?/g;
const collection = (db: Db) => db.collection<Exchange>("genieTurns");

let ready: Promise<unknown> | undefined;
function prepare(db: Db) {
  return (ready ??= Promise.all([
    collection(db).createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
    collection(db).createIndex({ owner: 1, session: 1, at: -1 }),
  ]).catch(() => (ready = undefined)));
}

export async function remember(
  db: Db,
  owner: ObjectId,
  session: string,
  exchange: Pick<Exchange, "said" | "reply" | "dishes">,
) {
  if (!aiSettings().ENABLE_MEMORY) return;
  await prepare(db);
  const at = new Date();
  await collection(db).insertOne({
    owner,
    session,
    at,
    expires: new Date(at.getTime() + kept),
    said: exchange.said.slice(0, 400),
    reply: exchange.reply.replace(ids, " ").trim().slice(0, 400),
    dishes: exchange.dishes.slice(0, 5).map((dish) => {
      const kept = { ...dish };
      delete kept.blocked;
      return kept;
    }),
  });
}
// A session names one conversation: the login, then the chat within it. Only that chat ever reaches the model.
// Clients that keep a single chat send no ID, and the login alone names it.
export const conversation = (login: string, chat?: string) => (chat ? login + "." + chat : login);
export const loginOf = (session: string) => session.split(".")[0];
// Without a login, forgets everything. With one, forgets the chats of every other login.
export async function forget(db: Db, owner: ObjectId, login?: string) {
  await collection(db).deleteMany({ owner, ...(login && { session: { $not: new RegExp("^" + login + "(?:\\.|$)") } }) });
}
export async function history(db: Db, owner: ObjectId, session: string): Promise<Exchange[]> {
  if (!aiSettings().ENABLE_MEMORY) return [];
  const rows = await collection(db).find({ owner, session }).sort({ at: -1 }).limit(scanned).toArray();
  return rows.reverse();
}
// The first thing the user asked for, which can be older than the rows scanned. A greeting doesn't count.
export async function opening(db: Db, owner: ObjectId, session: string) {
  if (!aiSettings().ENABLE_MEMORY) return null;
  const asked = { owner, session, said: { $ne: "" } };
  const sort = { at: 1 } as const;
  return (await collection(db).findOne({ ...asked, "dishes.0": { $exists: true } }, { sort })) ?? collection(db).findOne(asked, { sort });
}

const beginning = /\b(?:initial\w*|original\w*|start\w*|begin\w*|first|pehl[aei]|shuru\w*)\b/i;
const backward =
  /\b(?:earlier|before|previous\w*|last|again|back|those|both|remember|same|discussed|mentioned|pichhl[aei]|pichl[aei]|wapas|dobara|dono|wahi|usual)\b/i;
export const words = (text: string) => singular(text).split(/[^\p{L}\p{M}\p{N}]+/u).filter((word) => word.length > 2);

// Which older exchanges matter for this message. Plain word matching, so it costs no model call.
export function relevant(rows: Exchange[], text: string, limit = 3) {
  const said = new Set(words(text));
  const start = beginning.test(text),
    back = start || backward.test(text);
  const scored = rows.map((row, i) => {
    const overlap = new Set(words(row.said + " " + row.dishes.map((d) => d.name).join(" ")).filter((word) => said.has(word))).size;
    return { row, i, score: overlap * 2 + (back && row.dishes.length ? 1 : 0) + (start && i < 2 ? 3 : 0) };
  });
  return scored
    .filter(({ score }) => score > (back ? 0 : 2))
    .sort((a, b) => b.score - a.score || b.i - a.i)
    .slice(0, limit)
    .sort((a, b) => a.i - b.i)
    .map(({ row }) => row);
}

// Three bytes a token overestimates English and roughly fits Hindi script.
export const tokens = (text: string) => Math.ceil(Buffer.byteLength(text) / 3);

export type Recollection = {
  context: string;
  // Index 0 is #1 in the context.
  dishes: Shown[];
  // What the user said in the exchanges included, for checking that a dish name was not invented.
  said: string;
  retrieved: number;
};
const flat = (text: string, max: number) => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > max ? line.slice(0, max - 1) + "…" : line;
};

// `facts` are verified lines such as active rules and the cart. They are never dropped.
export function recollect(rows: Exchange[], first: Exchange | null, text: string, facts: string[]): Recollection {
  const s = aiSettings();
  const current = rows.filter((row) => row.at.getTime() > Date.now() - idle);
  const recent = current.slice(-s.MEMORY_WINDOW_SIZE);
  const older = rows.slice(0, rows.length - recent.length);
  const found = s.ENABLE_SELECTIVE_RETRIEVAL ? relevant(older, text) : [];
  // Keep the newest dishes in view even when small talk pushed them out of the window.
  const latest = current.findLast((row) => row.dishes.length);
  const chosen = [...new Set([...found, ...(latest && !recent.includes(latest) ? [latest] : []), ...recent])].sort(
    (a, b) => a.at.getTime() - b.at.getTime(),
  );

  let left = s.MAX_CONTEXT_TOKENS - tokens(facts.join("\n"));
  const fits = (line: string) => {
    const cost = tokens(line) + 1;
    if (cost > left) return false;
    left -= cost;
    return true;
  };
  // The newest exchanges are the most useful, so spend the budget on them first.
  const talk: string[] = [];
  const included = new Set<Exchange>();
  const dishes = new Map<Exchange, Shown[]>();
  for (const row of [...chosen].reverse()) {
    const label = recent.includes(row) ? "" : "(earlier) ";
    const list = row.dishes.map((d) => describe(d)).join("; ");
    if (list && fits("Shown: #00 " + list)) dishes.set(row, row.dishes);
    if (row.said && fits(label + "User: " + flat(row.said, 200) + "\nGenie: " + flat(row.reply, 160))) included.add(row);
  }
  const numbered: Shown[] = [];
  for (const row of chosen) {
    const label = recent.includes(row) ? "" : "(earlier) ";
    if (included.has(row)) talk.push(label + "User: " + flat(row.said, 200), label + "Genie: " + flat(row.reply, 160));
    const list = dishes.get(row);
    if (list)
      talk.push(label + "Shown: " + list.map((d) => "#" + numbered.push(d) + " " + describe(d)).join("; "));
  }
  const start = first && !included.has(first) && !chosen.some((row) => row.at.getTime() === first.at.getTime());
  const opened = start ? "First request in this chat: " + flat(first.said, 120) : "";
  const lines = [...facts, ...(opened && fits(opened) ? [opened] : []), ...(talk.length ? ["Conversation, oldest first:", ...talk] : [])];
  return {
    context: lines.join("\n"),
    dishes: numbered,
    said: [...included].map((row) => row.said).join(" ") + " " + (opened ? first!.said : ""),
    retrieved: found.length,
  };
}
function describe(d: Shown) {
  return d.name + " (₹" + d.price + ", spice " + d.spice + "/5, " + d.minutes + " min, " + d.venue + ")";
}
