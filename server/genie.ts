import "server-only";
import { z } from "zod";
import type { ObjectId } from "mongodb";
import { interpretRequest, impossibleCount, cuisineMatches, similarity } from "./request";
import {
  chatReply,
  currentSuggestion,
  foodFamily,
  relatedness,
  simpleFood,
  wantsPreview,
  wantsSuggestion,
  type Suggestion,
} from "./conversation";
import { randomUUID } from "node:crypto";
import { dishesIn, menuPhrase, restaurantIn, singular, withoutDishNames, type Dish } from "./catalogue";
import { database } from "./account-http";
import { cart, maxDishes, menu, placed, preview } from "./mcp";
import { classify, type Intent, type Meter } from "./intent";
import { newCart } from "./new-cart";
import { Busy, Unreadable, type Trace } from "./llm";
import { comparison as contrast, explanation, groupPlan } from "./compose";
import { forget, history, idle, loginOf, opening, recollect, remember, tokens, words, type Recollection, type Shown } from "./memory";
import { record } from "./metrics";
import { inTime, normalize, refusal, within } from "./policy";
import type { Tools } from "./genie-tools";
import { Refusal } from "./refusal";
import { latin } from "./script";
import {
  agrees,
  amountChange,
  bareLimit,
  cartQuestion,
  compares,
  craving,
  describesOnly,
  ordersSuggestion,
  picks,
  pointsBack,
  priceRange,
  repeatsOrder,
  saysNoFood,
  smallTalk,
  takes,
  takesInstead,
  tidyReply,
  wantsCheckout,
  wantsSeveral,
} from "./replies";
import { finished, maxQuantity, restarts, type edit } from "./cart";
import { checkout } from "./checkout";
import { swapRequest, swapsForOffer, type Swap } from "./swap";
import {
  affirmative,
  allergenWords,
  allergyAnswer,
  approves,
  asksAbout,
  claimsAllergy,
  declines,
  deniesAllergy,
  explicitRules,
  hasAllergy,
  hinglish,
  liftsLimit,
  mentionsDiet,
  namedAllergy,
  negative,
  newLimit,
  onlyNamesDish,
  partialDiets,
  removeCount,
  statedLimits,
  statesVegan,
  swapCount,
  trimAllergen,
  unsureAllergy,
  wantsVegDish,
  type Share,
} from "./statements";

type Cart = z.infer<typeof cart>;
type Preview = z.infer<typeof preview>;
type Change = z.infer<typeof edit>;
// What the chat's cart card shows. The browser saves replies, so the address and policy stay out.
const receipt = cart.omit({ address: true, policy: true, policyVersion: true });
export type CartUpdate = { change: ReturnType<typeof cartChange>; cart: z.infer<typeof receipt> };
type State = {
  _id: ObjectId;
  lock?: string;
  until?: Date;
  // Model calls made on this day, in Indian time.
  turns: number;
  day?: string;
  orderId?: string;
  suggestion?: Suggestion;
  pending?: Preview;
  // An edit Genie described but did not make. It needs a yes, or a new limit of at least `needs`.
  proposal?: Change;
  needs?: number;
  // Dishes Genie listed when it asked "Which option do you want?".
  // `over` is the cart dish the chosen one replaces.
  options?: { dishes: Option[]; quantity: number; revision: number; fresh?: boolean; over?: string };
  // Genie asked which of these cart dishes to replace.
  swap?: { lines: string[]; quantity?: number; pick?: number; other?: boolean; revision: number };
  // The dish the last chat edit changed, for "one more".
  focus?: { id: string; revision: number };
  // The last search, so "below 300" or "something else" continues it.
  search?: Search;
  // The last dish Genie showed, to offer again when "add that" has nothing current to refer to.
  seen?: { id: string; expires: number };
  // A meal for a group, waiting for a yes.
  plan?: { items: { id: string; quantity: number }[]; total: number; restaurantId: string; revision: number; fresh?: boolean };
  // Diets that only some of the group follow, for the next plan too.
  party?: { shares: Share[]; expires: number };
  // The last reply was a question the model wrote, so "yes" or "no" answers that.
  open?: boolean;
  // An allergy question in this chat. While `hold` is set the food is unknown, so nothing is added or checked out.
  // `asked` means the last reply was that question, so a short answer belongs to it.
  // `profile` counts the saved allergies then, because adding one in the profile answers it too.
  doubt?: { session: string; hold: boolean; asked: boolean; profile: number };
  // The conversation this belongs to. Another one starts with none of the above.
  talk?: { session: string; at: number; hindi: boolean };
};
type Option = { id: string; name: string; price: number; restaurantId: string; venue?: string };
// `missing` when no menu had it. A limit still applies to it, but "something else" moves on.
// `latest` is the dish a cart change put in after it, which "something cheaper" then compares with.
type Search = { missing?: boolean; dish?: string; cuisine?: string; restaurant?: string; spicy?: boolean; mild?: boolean; latest?: string; shown: string[]; expires: number };
const dailyCalls = 60;
const examples = "Try “something spicy under 300”, “show my cart” or “checkout”.";
type Emit = (event: {
  text?: string;
  suggestion?: string;
  confirmation?: string;
  settings?: boolean;
  review?: Preview;
  dishId?: string;
  choices?: string[];
  updated?: CartUpdate;
  // Where the cart in this reply is going.
  address?: string;
  // The reply is a yes or no question about the cart. This names what yes does, for a button.
  asks?: string;
  // This reply placed an order, or turned down the waiting preview.
  placed?: { orderId: string };
  declined?: boolean;
  // The status this reply reports.
  tracking?: { orderId: string; status: string };
  // The user asked to forget the chat, so the browser drops its copy too.
  forgot?: boolean;
}) => void;
export function acceptsPreview(
  text: string,
  confirmation: string | undefined,
  pending: Pick<Preview, "confirmationId" | "expires">,
) {
  return (
    approves(text) && confirmation === pending.confirmationId && Date.parse(pending.expires) > Date.now()
  );
}
// Read "can you add X?" as "add X". The question mark still means Genie asks first.
export function politeRequest(text: string) {
  return (
    /^(?:can|could|will|would) you (?:(?:please|also) )*((?:add|remove|replace|swap|make|put|double)\b.+?)[\s?.!]*$/i.exec(
      text,
    )?.[1] ?? text
  );
}

const orderStatus = z.enum(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"]);
// How Genie says each status, in English and Hinglish.
const says: Record<z.infer<typeof orderStatus>, readonly [string, string]> = {
  PLACED: ["has been placed.", "place ho gaya hai."],
  ACCEPTED: ["has been accepted.", "accept ho gaya hai."],
  PREPARING: ["is being prepared.", "ban raha hai."],
  OUT_FOR_DELIVERY: ["is out for delivery.", "raste mein hai."],
  DELIVERED: ["has been delivered.", "deliver ho gaya hai."],
  CANCELLED: ["is cancelled.", "cancel ho gaya hai."],
};
const shortId = (id: string) => "#" + id.slice(0, 8).toUpperCase();

type Request = Intent & {
  double?: boolean;
  all?: boolean;
  by?: number;
  pick?: Option;
  // Read by a rule from the whole message, so no confirmation is needed.
  clear?: boolean;
  // Continues the last search, whose words are not in this message.
  again?: boolean;
  // "Not too spicy".
  mild?: boolean;
  // A cuisine the model thinks suits the mood. Used only when something matches.
  lean?: string;
};
const forgetting =
  /^(?:please )?(?:(?:start (?:a )?)?new (?:chat|conversation)|(?:clear|reset|delete) (?:the |this |our |my )?(?:chat|conversation)(?: history)?|forget (?:this|our|the) (?:chat|conversation)|forget everything)(?: please)?[.!]?$/i;
const takesAll =
  /^(?:(?:yes|yeah|ok(?:ay)?|haan|sure),? )?(?:please )?(?:(?:add|order) (?:them|all|these|those|everything|both|it all)(?: all| of (?:them|these))?|sab (?:add )?(?:kar|daal) ?do)(?: to (?:my |the )?cart)?(?: please)?[.!]?$/i;
// Allow for spelling, so "biriyani" still counts as saying "biryani".
function near(a: string, b: string) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || a[0] !== b[0] || Math.abs(a.length - b.length) > 2) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + Number(a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length] <= 2;
}
// "Add butter chicken" right after Genie suggested Butter Chicken.
function namesOffer(text: string, s: Suggestion | undefined, replyTo: string | null | undefined) {
  if (!s?.name || !currentSuggestion(s, replyTo, s.revision)) return false;
  const said =
    /^(?:please )?(?:add|get me|i want|i'?ll have) (?:the |a |one |that |this )?(.+?)(?: (?:to|in|into) (?:my |the )?(?:cart|basket))?(?: please)?[.!]?$/i.exec(
      text.trim(),
    )?.[1];
  const plain = (name: string) => singular(name).replace(/[()]/g, "");
  return !!said && [s.name, s.name.replace(/ \([^)]*\)$/, "")].some((name) => plain(name) === plain(said));
}
const clearing =
  /^(?:please )?(?:(?:clear|empty|reset) (?:my |the )?(?:cart|basket)|(?:remove|delete|clear) (?:everything|all(?: (?:the )?(?:items|dishes))?)(?: from (?:my |the )?(?:cart|basket))?|(?:mera )?cart (?:khali|saaf|clear) kar ?do|sab(?: kuch)? hata ?do|start over)(?: please)?[.!]?$/i;
export function followUp(text: string): Request | undefined {
  if (clearing.test(text)) return { action: "remove", all: true };
  if (/^make it (?:0|zero)[.!]?$/i.test(text)) return { action: "remove" };
  if (
    /^(?:please )?(?:double (?:it|that|this)|make it double|(?:(?:isko|ise|isse) )?double kar ?do)(?: please)?[.!]?$/i.test(
      text,
    )
  )
    return { action: "set", double: true };
  const count = /^(?:add it,? (?:and )?)?make it (two|[1-9]\d?)[.!]?$/i.exec(text);
  if (count) return { action: "set", quantity: count[1].toLowerCase() === "two" ? 2 : Number(count[1]) };
  if (wantsSuggestion(text)) return { action: "add" };
  if (/^remove the last one[.!]?$/i.test(text)) return { action: "remove" };
  if (/^swap one for something (less spicy|milder)[.!]?$/i.test(text)) return { action: "swap", quantity: 1 };
  const bulk = /^office ke liye ([1-9]\d?) (.+) from (.+?)[.!]?$/i.exec(text);
  if (bulk)
    return {
      action: "add",
      quantity: Number(bulk[1]),
      dish: bulk[2],
      restaurant: bulk[3],
      checkout: true,
      hinglish: true,
    };
}

const plainName = (name: string) => singular(name).replace(/[()]|\b(?:a|an|the|some) /g, "").replace(/\s+/g, " ");
// "Veg biryani" is Veg Dum Biryani too, so every word has to appear but not side by side.
function nameHas(name: string, part: string) {
  const whole = plainName(name).split(" ");
  return plainName(name).includes(plainName(part)) || plainName(part).split(" ").every((word) => whole.includes(word));
}

type Counts = { items: Pick<Cart["items"][number], "id" | "quantity">[] };
// A swap both adds and removes, so it counts as a change.
export function cartChange(before: Counts, after: Counts) {
  const grew = (from: Counts, to: Counts) =>
    to.items.some((i) => i.quantity > (from.items.find((j) => j.id === i.id)?.quantity ?? 0));
  const more = grew(before, after);
  return more === grew(after, before) ? "changed" : more ? "added" : "removed";
}
// Replies are saved and remembered, so the address is sent beside the text and never in it.
export function summary(c: Cart) {
  if (!c.items.length) return "Your cart is empty.";
  return [
    c.restaurantName,
    ...c.items.map((i) => i.quantity + " × " + i.name + " · ₹" + i.price + " each"),
    "₹" + c.total + " · " + c.etaMinutes + " min",
    ...c.warnings,
  ].join("\n");
}

export async function turn(
  tools: Tools,
  text: string,
  confirmation: string | undefined,
  send: Emit,
  signal: AbortSignal,
  meter?: Meter,
  replyTo?: string | null,
  dishId?: string,
  orderId?: string,
) {
  // "Clear my cart and add this" reads as "add this" to an empty cart. The edit itself then replaces everything at once.
  const original = text;
  const swapping = swapRequest(text);
  const fresh = swapping ? undefined : newCart(text);
  if (fresh) text = fresh;
  const db = database(),
    store = db.collection<State>("genie");
  const { owner, browser, session } = tools;
  const began = performance.now();
  const trace: Trace = { calls: [] };
  const log = { action: "rules", tools: 0, contextTokens: 0 };
  // What this turn said and showed, for the next one to refer back to.
  const said: string[] = [];
  const showing: Shown[] = [];
  let memo: Recollection = { context: "", dishes: [], said: "", retrieved: 0 };
  let open = false,
    erased = false;
  const key = { _id: owner.userId };
  const lock = randomUUID();
  await store.updateOne(key, { $setOnInsert: { turns: 0 } }, { upsert: true });
  const state = await store.findOneAndUpdate(
    { ...key, $or: [{ until: { $exists: false } }, { until: { $lt: new Date() } }] },
    {
      $set: { lock, until: new Date(Date.now() + 60000) },
      $unset: { pending: "", proposal: "", needs: "", suggestion: "", options: "", swap: "", plan: "", open: "" },
    },
    { returnDocument: "before" },
  );
  if (!state) return send({ text: "Please wait for your previous request." });
  // Signing in again or starting afresh begins a new conversation. Orders and the daily limit belong to the account.
  const talking = state.talk?.session === session;
  if (state.talk && !talking) {
    for (const key of ["pending", "proposal", "needs", "suggestion", "options", "swap", "focus", "search", "seen", "plan", "party", "open"] as const)
      delete state[key];
    // The lock above cleared the rest. Left stored, these would look current from the next message on.
    await store.updateOne({ ...key, lock }, { $unset: { focus: "", search: "", seen: "", party: "" } });
  }
  const current = talking && state.talk!.at > Date.now() - idle;
  // The suggestion on screen lasts through questions and limits. It ends when the cart changes,
  // when Genie shows something else or when the user declines it.
  let held =
    state.suggestion && !state.pending && currentSuggestion(state.suggestion, replyTo, state.suggestion.revision)
      ? { ...state.suggestion, carried: true }
      : undefined;
  const emit: Emit = (event) => {
    if (event.choices) held = undefined;
    if (event.text) said.push(event.text);
    send(event);
  };
  const call: Tools["call"] = async (name, input, schema) => {
    log.tools++;
    const result = await tools.call(name, input, schema);
    if (name === "add_to_cart" || name === "place_order") held = undefined;
    return result;
  };
  const save = async (data: Partial<State>) => {
    signal.throwIfAborted();
    if (data.suggestion || data.pending || data.proposal || data.options || data.plan) held = undefined;
    if (!(await store.updateOne({ ...key, lock }, { $set: data })).matchedCount) throw Error("Expired turn");
  };
  // Replies to Hindi script use Latin letters, because the fact filter can only read those.
  const devanagari = /\p{Script=Devanagari}/u;
  // "2" or "ok" has no language of its own, so keep the one the user was writing in.
  const hindi =
    hinglish(original) ||
    devanagari.test(text) ||
    (current && state.talk!.hindi && /^(?:\d+|ok(?:ay)?|hmm+|\P{L}*)[.!?]?$/iu.test(text.trim()));
  const say = (line: string, translated?: string) => emit({ text: (hindi && translated) || line });
  const decline = () =>
    emit({
      text: hindi
        ? "Theek hai. Order place nahi hua. Cart mein koi change nahi hua."
        : "Okay. No order placed. Your cart is unchanged.",
      ...((state.pending || confirmation) && { declined: true }),
    });
  // The chat draws `updated` as a card. The text is what memory and other readers use.
  const showUpdate = (before: Cart, after: Cart) =>
    emit({
      text: (hindi ? "Ho gaya!" : "Cart updated") + "\n" + summary(after),
      updated: { change: cartChange(before, after), cart: receipt.parse(after) },
    });
  const show = async (p: Preview) => {
    await save({ pending: p });
    emit({
      text:
        summary(p) +
        "\n" +
        (p.stage === "second"
          ? hindi
            ? "₹2,000 se upar hai. Order place karne ke liye dobara confirm karein?"
            : "Above ₹2,000. Confirm again to place this order?"
          : hindi
            ? "Yeh order warnings ke saath place karun?"
            : "Place this order and accept any warnings?") +
        "\nValid until " +
        new Date(p.expires).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" }) +
        " IST.",
      confirmation: p.confirmationId,
      review: p,
    });
  };
  try {
    const pending = state.pending;
    if (pending) {
      const { confirmationId, stage } = pending;
      const accept = acceptsPreview(text, confirmation, pending);
      if (Date.parse(pending.expires) > Date.now())
        await browser({ action: "decide", confirmationId, stage, accept, acceptBudget: accept });
      if (accept) {
        const result = await call("place_order", { confirmationId }, placed);
        if (result.outcome === "confirm_again") return await show(result);
        if (result.outcome === "placed") {
          await save({ orderId: result.orderId });
          // What was searched for belongs to this order. The next request starts a new one.
          await store.updateOne({ ...key, lock }, { $unset: { focus: "", search: "", seen: "", party: "" } });
          emit({ settings: true });
          return emit({ text: "Order placed · " + result.orderId, placed: { orderId: result.orderId } });
        }
      }
    }
    if (forgetting.test(text)) {
      await forget(db, owner.userId);
      await store.updateOne({ ...key, lock }, { $unset: { focus: "", search: "", seen: "", party: "" } });
      held = undefined;
      erased = true;
      return emit({
        forgot: true,
        text: hindi
          ? "Naya start! Maine yeh chat bhula di. Aapka cart, orders aur restrictions waise hi hain."
          : "Fresh start! I’ve forgotten this chat. Your cart, orders and food restrictions are unchanged.",
      });
    }
    // Ask about an allergy once. Without a food to leave out, adding and checkout wait for the answer.
    const doubt = state.doubt?.session === session ? state.doubt : undefined;
    const saved = owner.profile.allergens.length;
    let holding = !!doubt?.hold && saved <= doubt.profile;
    const questioned = !!doubt?.asked && !!text;
    const settle = async () => {
      holding = false;
      await store.updateOne({ ...key, lock }, { $unset: { doubt: "" } });
    };
    const askWhich = async (hold: boolean) => {
      holding = hold;
      await save({ doubt: { session, hold, asked: true, profile: saved } });
      say(
        "Which food are you allergic to? Say “allergic to” and the food, or “no allergies”. You can also add it in Your profile." +
          (hold ? " Until then I won’t add food or check out." : ""),
        "Kaunsa allergen hatana hai? “allergic to” aur khane ka naam likhein, ya “no allergies”. Your profile mein bhi add kar sakte hain." +
          (hold ? " Tab tak main kuch add ya order nahi karunga." : ""),
      );
    };
    const askMore = async () => {
      await save({ doubt: { session, hold: false, asked: true, profile: saved } });
      say(
        "To be safe, I’ll treat that as an allergy. If it isn’t one, clear it in Your profile. Is any other food a problem for you?",
        "Safety ke liye main ise allergy maanunga. Agar nahi hai toh Your profile mein hata dein. Kya kisi aur khane se bhi dikkat hai?",
      );
    };
    if (doubt && !holding) await settle();
    else if (doubt?.asked) await save({ doubt: { ...doubt, asked: false } });
    if (questioned && affirmative.test(text)) return await askWhich(true);
    if (questioned && !holding && negative.test(text)) return say("Got it. What would you like to eat?", "Theek hai. Kya khana hai?");
    if (holding && ((questioned && negative.test(text)) || deniesAllergy(text))) {
      await settle();
      // A request may follow, such as "no allergies, show me a dosa".
      if (!/\b(?:show|add|order|want|suggest|find|get|give|checkout|dikhao|daal|chahiye)\b/i.test(text))
        return say("Okay, no allergy noted. What would you like to eat?", "Theek hai, koi allergy note nahi ki. Kya khana hai?");
    }
    const answered = questioned ? allergyAnswer(text) : undefined;
    // The model asked something and nothing is waiting, so a short answer belongs to that question.
    const answering = !!state.open && current && !pending && !confirmation;
    if (negative.test(text)) held = undefined;
    if (pending && declines(text)) return decline();
    if (negative.test(text) && answering)
      return say("No problem. What would you like instead?", "Koi baat nahi. Phir kya khana pasand karenge?");
    if (negative.test(text)) return decline();
    // An approval that names an order only ever leads to a preview when none is waiting.
    const ordering = approves(text) && /\b(?:order|place)\b/i.test(text);
    const yes = affirmative.test(text) || (approves(text) && !ordering);
    const { proposal, needs } = state;
    const bare = bareLimit(text);
    const limit =
      newLimit(text, needs !== undefined) ?? (proposal && needs !== undefined ? bare?.price?.value : undefined);
    if (yes && proposal && needs !== undefined) {
      await save({ proposal, needs });
      return say("What new limit should I use?", "Nayi limit kitni rakhun?");
    }
    const applying =
      !!proposal &&
      needs === undefined &&
      !pending &&
      (yes || wantsSuggestion(text) || agrees(text) || /^please do[.!]?$/i.test(text));
    const offered = !!state.suggestion && !!replyTo && !pending && !confirmation;
    const taken = offered && !applying && needs === undefined ? takes(text) : undefined;
    const orderOffer = offered && ordersSuggestion(text);
    const instead = takesInstead(text);
    const pointing = instead || wantsSuggestion(text) || pointsBack(text) || namesOffer(text, state.suggestion, replyTo);
    const accepting = !applying && (pointing || (yes && offered) || !!taken || orderOffer);
    const planned = !!state.plan && !pending && (yes || agrees(text) || wantsSuggestion(text) || takesAll.test(text));
    if ((yes || agrees(text)) && !accepting && !applying && !planned && !answering)
      return say(
        "Nothing changed. Say “preview” for a fresh order preview, or tell me what to add.",
        "Kuch change nahi hua. Order dekhne ke liye “preview” likhein, ya batayein kya add karna hai.",
      );

    const lifted = liftsLimit(text);
    if (lifted) {
      const { price, minutes } = owner.rules.limits;
      const gone = [
        price && lifted !== "minutes" && "₹" + price.value,
        minutes && lifted !== "price" && minutes.value + " minute",
      ].filter(Boolean);
      if (!gone.length) return say("You have no such limit set.", "Aisi koi limit set nahi hai.");
      const limits = { ...(lifted === "minutes" && { price }), ...(lifted === "price" && { minutes }) };
      await browser({ action: "limits", version: owner.version, limits: JSON.parse(JSON.stringify(limits)) });
      emit({ settings: true });
      say(
        "Removed your " + gone.join(" and ") + " limit.",
        gone.join(" aur ") + " limit hata di.",
      );
      const current = await call("view_cart", {}, cart);
      if (proposal && needs !== undefined && lifted !== "minutes" && proposal.revision === current.revision)
        showUpdate(current, await call("add_to_cart", { edit: proposal }, cart));
      return;
    }
    // Orders come from the database on every turn, never from what this chat said before.
    const orders = await checkout(db).pastOrders(owner.userId);
    const recent = orders.at(0);
    const live = orders.filter((o) => !finished(o.status));
    // With several on their way, "my order" is the one placed in this chat.
    const active = live.find((o) => o.id === state.orderId) ?? live.at(0);
    const talk = smallTalk(text);
    if (talk === "thanks") return say("You’re welcome! Tell me if you want anything else.", "Koi baat nahi! Aur kuch chahiye toh batayein.");
    if (talk === "hello" && current)
      return say("Hi again! What are you in the mood for?", "Haan ji! Aaj kya khane ka mann hai?");
    if (talk)
      return say(
        (talk === "hello" ? "Hello! " : "") + "I can find dishes, change your cart and place your order. " + examples,
        "Namaste! Main dishes dhoondh sakta hoon, cart badal sakta hoon aur order kar sakta hoon. " + examples,
      );
    const range = priceRange(text);
    const direct = { ...explicitRules(text), ...bare };
    if (answered) direct.allergens = [...new Set([...(direct.allergens ?? []), ...answered])];
    const stated = statedLimits(text);
    const { shares } = partialDiets(latin(text));
    const party = shares.length ? { shares, expires: Date.now() + idle } : state.party;
    if (shares.length) await save({ party });
    if (range) direct.price = { value: range.high, inclusive: true };
    if (limit !== undefined && !bare?.price) direct.price = { value: limit, inclusive: true };
    // While replacing, the rest of the turn sees an empty cart. The stored one stays until the new dish is accepted.
    let replacing = false;
    const startFresh = () => {
      if (!c.items.length) return;
      replacing = true;
      c = { ...c, items: [], total: 0, restaurantId: null, restaurantName: "", warnings: [] };
    };
    const view = async (restrictions?: object) => {
      c = await call("view_cart", restrictions ? { restrictions } : {}, cart);
      if (fresh || replacing) startFresh();
    };
    const unchanged = (hindi: boolean) => (!replacing ? "" : hindi ? " Aapka purana cart waise hi hai." : " Your old cart is unchanged.");
    let c!: Cart;
    await view(Object.keys(direct).length ? direct : undefined);
    // The cart before this turn's first edit.
    let before: Cart | undefined;
    // Returns false when a replacement or a change of several dishes was refused, after saying why.
    const apply = async (edit: Change) => {
      const fewer = "quantity" in edit && edit.operation === "set" && edit.quantity <= (c.items.find((i) => i.id === edit.dishId)?.quantity ?? 0);
      if (holding && edit.operation !== "remove" && !fewer) {
        await askWhich(true);
        return false;
      }
      try {
        const next = await call("add_to_cart", { edit }, cart);
        before ??= c;
        c = next;
        const id = edit.operation === "swap" ? edit.replacement : edit.operation === "set" || edit.operation === "replace" ? edit.dishId : undefined;
        if (id) await save({ focus: { id, revision: c.revision }, ...(state.search && { search: { ...state.search, latest: id } }) });
        return true;
      } catch (error) {
        const whole = restarts(edit) || edit.operation === "set_many";
        if (!whole || !(error instanceof Refusal) || error.reason === "unavailable") throw error;
        // Another client changed something after this turn read the cart. That cart is not "the old one".
        if (error.reason === "stale") {
          say(
            "Your cart or settings changed, so I didn’t update anything. What should I change?",
            "Aapka cart ya settings badal gayi hain, isliye maine kuch update nahi kiya. Kya change karun?",
          );
          return false;
        }
        replacing = restarts(edit);
        const why = error.reason === "closed" ? "That restaurant isn’t taking orders right now." : error.message;
        say(
          why + (unchanged(false) || " Your cart is unchanged."),
          why + (unchanged(true) || " Aapke cart mein koi change nahi hua."),
        );
        return false;
      }
    };
    // One restaurant per cart. Ask once, and let "yes" replace it.
    const askToReplace = async (d: { id: string; name?: string; price: number; venue?: string }, quantity: number) => {
      const total = d.price * quantity;
      const dish = quantity + " × " + (d.name ?? "that dish") + (d.venue ? " from " + d.venue : "");
      if (!within(total, c.policy.limits.price))
        return say(dish + " costs ₹" + total + ", over your ₹" + c.policy.limits.price!.value + " limit. Your cart is unchanged.");
      await save({ proposal: { operation: "replace", revision: c.revision, dishId: d.id, quantity } });
      say(
        "Your cart has items from " + c.restaurantName + ", and an order can only come from one restaurant. Replace your cart with " +
          dish + " for ₹" + total + "?\nSay “yes” to replace it or “no” to keep it.",
        "Aapke cart mein " + c.restaurantName + " ki dishes hain, aur ek order ek hi restaurant se ho sakta hai. Purana cart hata kar " +
          dish + " add karun? ₹" + total + " hoga.\n“yes” ya “no” likhein.",
      );
    };
    type Line = Cart["items"][number];
    const linesNamed = (name: string) => {
      const found = c.items.filter((i) => nameHas(i.name, name));
      // "Masala Dosa" is also part of Mysore Masala Dosa.
      const same = (short: boolean) => found.filter((i) => plainName(short ? i.name.replace(/ \([^)]*\)$/, "") : i.name) === plainName(name));
      return [same(false), same(true), found].find((list) => list.length) ?? [];
    };
    const askWhichLine = async (lines: Line[], want: Swap, note = "") => {
      const { quantity, pick, other } = want;
      await save({
        swap: { lines: lines.map((i) => i.id), ...(quantity && { quantity }), ...(pick !== undefined && { pick }), ...(other && { other }), revision: c.revision },
        // The chosen place only means something beside its list.
        ...(pick !== undefined && listed && { options: listed }),
      });
      const list = lines.map((i, n) => n + 1 + ". " + i.name).join("\n");
      say(note + "Which dish should I replace?\n" + list, note + "Kaunsi dish badlun?\n" + list);
    };
    // The user already said to swap, so this asks nothing unless the cart would be cleared or a limit is in the way.
    const swapTo = async (line: Line, d: Omit<Option, "name"> & { name?: string }, quantity = line.quantity) => {
      if (d.id === line.id) return say(line.name + " is already in your cart. Which dish would you like instead?", line.name + " pehle se cart mein hai. Uski jagah kya chahiye?");
      if (quantity > line.quantity)
        return say("Your cart has only " + line.quantity + " × " + line.name + ". Nothing changed.", "Cart mein sirf " + line.quantity + " × " + line.name + " hai. Kuch change nahi hua.");
      if (d.restaurantId !== c.restaurantId) return await askToReplace(d, quantity);
      const edit: Change = { operation: "swap", revision: c.revision, dishId: line.id, replacement: d.id, quantity };
      const total = c.total + (d.price - line.price) * quantity;
      if (!within(total, c.policy.limits.price)) return await overLimit(edit, total);
      if (await apply(edit)) updated();
    };
    const overLimit = async (edit: Change, total: number) => {
      await save({ proposal: edit, needs: total });
      const cap = c.policy.limits.price?.value;
      say(
        "₹" + total + " exceeds your ₹" + cap + " limit. What new limit should I use?",
        "₹" + total + " aapki ₹" + cap + " limit se zyada hai. Nayi limit kitni rakhun?",
      );
    };
    // With no dish on screen to swap in, show some that would fit in the same cart.
    const swapOptions = async (line: Line, quantity = line.quantity) => {
      const { restaurant } = await call("get_menu", { restaurantId: c.restaurantId }, z.object({ restaurant: menu }));
      if (!restaurant.is_open) return say(c.restaurantName + " isn’t taking orders right now. Your cart is unchanged.");
      const { limits } = c.policy;
      const dishes = restaurant.dishes
        .filter((d) => !c.items.some((i) => i.id === d.id) && !refusal(c.policy, d) && inTime(d.etaMinutes, limits.minutes) &&
          within(c.total + (d.price - line.price) * quantity, limits.price))
        .sort((a, b) => relatedness(line.name, b.name) - relatedness(line.name, a.name) || b.rating - a.rating || a.price - b.price)
        .slice(0, 3);
      if (!dishes.length)
        return say(
          "Nothing else at " + c.restaurantName + " fits your restrictions. Your cart is unchanged.",
          c.restaurantName + " mein aur kuch aapki restrictions mein nahi hai. Cart mein koi change nahi hua.",
        );
      showing.push(...dishes.map((d) => shown(d, restaurant)));
      emit({ choices: dishes.map((d) => d.id) });
      await save({ options: { dishes: dishes.map((d) => ({ id: d.id, name: d.name, price: d.price, restaurantId: restaurant.id })), quantity, revision: c.revision, over: line.id } });
      const list = dishes.map((d, i) => i + 1 + ". " + d.name + " · ₹" + d.price).join("\n");
      say("What should replace " + line.name + "?\n" + list, line.name + " ki jagah kya chahiye?\n" + list);
    };
    const swapIn = async (want: Swap) => {
      const offer = !want.other && currentSuggestion(state.suggestion, replyTo, c.revision) ? state.suggestion : undefined;
      if (!c.items.length) {
        if (!offer?.name)
          return say("Your cart is empty, so there’s nothing to swap. Which dish should I add?", "Aapka cart khali hai, isliye badalne ko kuch nahi hai. Kaunsi dish add karun?");
        // The next "yes" answers this question.
        held = { ...offer, carried: false };
        return say(
          "Your cart is empty, so there’s nothing to swap. Should I add " + offer.name + " for ₹" + offer.price + " instead?",
          "Aapka cart khali hai, isliye badalne ko kuch nahi hai. Kya main " + offer.name + " add karun? ₹" + offer.price + " hai.",
        );
      }
      const named = want.from === undefined ? undefined : /^last(?: (?:one|dish|item))?$/i.test(want.from) ? c.items.slice(-1) : linesNamed(want.from);
      // Without a name it is the only dish, or the one Genie compared this suggestion with.
      const compared = offer && c.items.find((i) => i.id === offer.over);
      const lines = named ?? (compared ? [compared] : c.items);
      if (!lines.length) return await askWhichLine(c.items, want, hindi ? want.from + " aapke cart mein nahi hai. " : want.from + " isn’t in your cart. ");
      if (lines.length > 1) return await askWhichLine(lines, want);
      const [line] = lines;
      const pick = want.pick === undefined ? undefined : listed?.dishes[want.pick];
      if (pick) return await swapTo(line, pick, want.quantity);
      if (offer && want.pick === undefined) return await swapTo(line, offer, want.quantity);
      return await swapOptions(line, want.quantity);
    };
    if (Object.keys(direct).length) emit({ settings: true });
    const paused = () =>
      say(
        "I can’t check dishes for " +
          c.policy.unsupported.join(", ") +
          ", so ordering is paused. You can edit or clear your restrictions in Your profile.",
        "Main dishes mein " +
          c.policy.unsupported.join(", ") +
          " check nahi kar sakta, isliye ordering paused hai. Your profile mein restrictions badal sakte hain.",
      );
    if (direct.diet || direct.allergens?.length)
      say(
        "I’ll keep these restrictions. You can save them in Your profile.",
        "Main yeh restrictions yaad rakhunga. Your profile mein save kar sakte hain.",
      );
    if (statesVegan(text))
      say(
        "That leaves out meat, dairy and egg. I can’t check for honey or other animal ingredients.",
        "Isme meat, dairy aur egg nahi honge. Honey ya doosre animal ingredients main check nahi kar sakta.",
      );
    const warned = direct.allergens?.length ? c.policy.unsupported.length : 0;
    if (warned) paused();
    // The rules above may not know the food. Hold orders before anything can fail, until it is recorded.
    const unsure = unsureAllergy(text);
    const claimed = claimsAllergy(text) && !direct.allergens?.length;
    const owes = claimed && hasAllergy(text);
    if (owes) {
      holding = true;
      await save({ doubt: { session, hold: true, asked: false, profile: saved } });
    } else if (direct.allergens?.length && (questioned || claimsAllergy(text))) await settle();
    if (direct.allergens?.length && unsure) return await askMore();
    if (answered) return c.policy.unsupported.length ? undefined : say("What would you like to eat?", "Kya khana hai?");
    // Without a model to read the message, keep the user's own words for the food or ask for it.
    const keepAllergy = async () => {
      const name = namedAllergy(text);
      if (!name) return await askWhich(owes || holding);
      await view({ allergens: [name] });
      emit({ settings: true });
      await settle();
      if (c.policy.unsupported.length) paused();
      else say("I’ll keep that allergy in mind.", "Yeh allergy yaad rakhunga.");
      if (unsure) await askMore();
    };
    for (const kind of stated.conflicts) {
      const limit = direct[kind]!;
      const shown = kind === "price" ? "₹" + limit.value : limit.value + " minutes";
      say("You gave two limits, so I’ll use the stricter one, " + shown + ".", "Aapne do limits batayi, isliye kam wali rakhunga, " + shown + ".");
    }
    if (/anyway|ignore (?:the |my )?(?:allerg|rules|diet)|i.ll be fine/i.test(text))
      return say("I can’t override your food restrictions. Your cart is unchanged.");
    const updated = () => showUpdate(before ?? c, c);
    const search = state.search && state.search.expires > Date.now() ? state.search : undefined;
    // With nothing waiting for the limit, it narrows the search instead.
    const narrowing = !!bare && !proposal && (!!search || !c.items.length);
    if (narrowing)
      say(
        bare.price ? "Your limit is now ₹" + bare.price.value + "." : "Your limit is now " + bare.minutes!.value + " minutes.",
        bare.price ? "Limit ab ₹" + bare.price.value + " hai." : "Limit ab " + bare.minutes!.value + " minute hai.",
      );
    if (limit !== undefined && !narrowing) {
      if (!proposal || needs === undefined || proposal.revision !== c.revision)
        return say(
          "Your new limit is ₹" + limit + ". Your cart is unchanged.",
          "Nayi limit ₹" + limit + " hai. Cart mein koi change nahi hua.",
        );
      if (!within(needs, direct.price)) {
        await save({ proposal, needs });
        return say(
          "Your limit is now ₹" + limit + ", but this needs ₹" + needs + ". What new limit should I use?",
          "Limit ab ₹" + limit + " hai, par iske liye ₹" + needs + " chahiye. Nayi limit kitni rakhun?",
        );
      }
      if (!(await apply(proposal))) return;
      say("Done. Your limit is ₹" + limit + ".", "Limit ab ₹" + limit + " hai.");
      return updated();
    }
    if (applying) {
      if (proposal.revision !== c.revision)
        return say(
          "Your cart changed, so I didn’t update it. What should I change?",
          "Aapka cart badal gaya hai, isliye maine update nahi kiya. Kya change karun?",
        );
      if (!(await apply(proposal))) return;
      return updated();
    }
    if (planned) {
      const { items, revision, restaurantId, total } = state.plan!;
      if (state.plan!.fresh) startFresh();
      if (revision !== c.revision || (c.restaurantId && c.restaurantId !== restaurantId))
        return say(
          "Your cart changed, so I didn’t add anything. Ask me to plan it again.",
          "Aapka cart badal gaya hai, isliye maine kuch add nahi kiya. Dobara plan karne ko boliye.",
        );
      if (!within(c.total + total, c.policy.limits.price))
        return say("That’s ₹" + (c.total + total) + ", over your ₹" + c.policy.limits.price!.value + " limit. Nothing was added.");
      return await addAll(items);
    }
    if (orderId) return await reorder(orderId);
    if (recent && repeatsOrder(text)) return await reorder((orders.find((o) => o.status !== "CANCELLED") ?? recent).id);
    const request = politeRequest(text);
    const offerValid = currentSuggestion(state.suggestion, replyTo, c.revision);
    const listed = state.options?.revision === c.revision ? state.options : undefined;
    if (swapping && !(swapping.bare && swapping.from && !linesNamed(swapping.from).length && !menuPhrase(swapping.from))) return await swapIn(swapping);
    // An answer to "Which dish should I replace?". A yes picks none of them, so ask again.
    const choosing = state.swap?.revision === c.revision ? state.swap : undefined;
    // Tapping a dish sends no text, and then the dish is shown as usual.
    if (choosing && tidyReply(text)) {
      const lines = choosing.lines.flatMap((id) => c.items.find((i) => i.id === id) ?? []);
      const answer = lines[picks(text) ?? -1];
      const named = answer ? [answer] : linesNamed(tidyReply(text)).filter((i) => choosing.lines.includes(i.id));
      if (named.length === 1) return await swapIn({ from: named[0].name, quantity: choosing.quantity, pick: choosing.pick, other: choosing.other });
      if (named.length || yes || agrees(text)) return await askWhichLine(named.length ? named : lines, choosing);
    }
    if (accepting && !offerValid && listed) {
      await save({ options: replacing ? { ...listed, fresh: true } : listed });
      const names = listed.dishes.map((d, i) => i + 1 + ". " + d.name + " · ₹" + d.price).join("\n");
      return say("Which one should I add?\n" + names, "Kaunsi add karun?\n" + names);
    }
    if (accepting && !offerValid && !dishId && state.seen && state.seen.expires > Date.now()) {
      say("Do you mean this one?", "Kya aap iski baat kar rahe hain?");
      dishId = state.seen.id;
    } else if (accepting && !offerValid)
      return say("I don’t have a current suggestion for this cart. Which dish should I add?");
    // After another message, a bare "ok" may answer that message, so ask before adding.
    if (held && state.suggestion?.carried && !pointing && !orderOffer && (yes || agrees(text))) {
      held = { ...held, carried: false };
      return say(
        "Should I add " + held.name + " for ₹" + held.price + "?",
        "Kya main " + held.name + " add karun? ₹" + held.price + " hai.",
      );
    }
    if (offerValid && accepting && state.suggestion) {
      if (state.suggestion.fresh) startFresh();
      const { over, restaurantId } = state.suggestion;
      const line = instead ? c.items.find((i) => i.id === over) : undefined;
      if (c.restaurantId && restaurantId !== c.restaurantId)
        return await askToReplace(state.suggestion, taken?.quantity ?? line?.quantity ?? 1);
      if (line) return await swapTo(line, state.suggestion);
    }
    if (!offerValid) {
      if (state.suggestion && (/^double /i.test(request) || amountChange(request)))
        return say("Your cart or suggestion changed. Which dish should I update?");
      delete state.suggestion;
    }
    const review = async () => {
      if (!c.items.length)
        return say("Your cart is empty. Tell me which dish to add before I show a preview.");
      if (holding) return await askWhich(true);
      return show(await call("preview_order", { revision: c.revision }, preview));
    };
    if (
      (ordering && !accepting) ||
      wantsPreview(text) ||
      wantsCheckout(text) ||
      /^(okay,? leave it\.? )?(order this|checkout|place (?:the |my )?order)[.!]?$/i.test(text)
    )
      return await review();
    const cancel =
      /^(?:please )?(?:(?:can|could) you )?(?:i (?:want|need) to )?cancel (?:it|(?:my |the )?order)(?: please)?[.!?]?$|^(?:mera )?order cancel kar ?do[.!]?$/i.test(
        text,
      );
    // While a preview was waiting, "cancel it" meant that preview, not an earlier order.
    if (cancel && pending) return decline();
    const follow = async (cancel: boolean) => {
      const order = active ?? recent;
      if (!order) return say("You have no orders yet.", "Aapka abhi koi order nahi hai.");
      const { id, snapshot: { restaurantName } } = order;
      const report = (status: string, [english, hinglish]: readonly [string, string]) =>
        emit({ text: hindi ? restaurantName + " se aapka order " + hinglish : "Your order from " + restaurantName + " " + english, tracking: { orderId: id, status } });
      if (cancel && finished(order.status))
        return report(order.status, order.status === "DELIVERED"
          ? ["has already been delivered, so it can’t be cancelled.", "deliver ho chuka hai, isliye cancel nahi ho sakta."]
          : ["is already cancelled.", "pehle hi cancel ho chuka hai."]);
      const { status } = await call(cancel ? "cancel_order" : "track_order", { orderId: id }, z.object({ status: orderStatus }));
      report(status, says[status]);
    };
    if (
      cancel ||
      /\b(?:track|order status|where(?:['’]?s| is) (?:my |the )?(?:food|order|delivery)|(?:order|khana) kahan|kahan hai)\b/i.test(
        text,
      )
    )
      return await follow(cancel);
    // One question, with the likely answers when there are any and examples when there are none.
    const clarify = (names?: string[]) => {
      if (!names && offer?.name) {
        held = { ...offer, carried: false };
        return say(
          "Do you mean " + offer.name + "? Say “add it”, or name another dish.",
          "Kya aap " + offer.name + " ki baat kar rahe hain? “add it” likhein, ya doosri dish ka naam batayein.",
        );
      }
      names ??= c.items.length > 1 ? c.items.map((i) => i.name) : [];
      const list = names.length ? names.slice(0, 3).join("\n") : examples;
      return say("Which dish do you mean?\n" + list, "Kaunsi dish chahiye?\n" + list);
    };
    const focus = c.items.find((i) => state.focus?.revision === c.revision && i.id === state.focus.id);
    const subject = focus ?? (c.items.length === 1 ? c.items[0] : undefined);
    const asked = cartQuestion(text);
    if (asked === "cart")
      return c.items.length
        ? emit({ text: summary(c), address: c.address.line + ", " + c.address.city })
        : say(summary(c), "Aapka cart khali hai.");
    const offer = offerValid ? state.suggestion : undefined;
    if (asked === "total") {
      if (offer) return say((offer.name ?? "That dish") + " is ₹" + offer.price + ".", (offer.name ?? "Yeh dish") + " ₹" + offer.price + " ki hai.");
      return say(c.items.length ? "Your total is ₹" + c.total + "." : "Your cart is empty.", c.items.length ? "Total ₹" + c.total + " hai." : "Aapka cart khali hai.");
    }
    if (asked === "time") {
      const minutes = offer?.etaMinutes ?? (c.items.length ? c.etaMinutes : undefined);
      if (minutes === undefined || (active && /arrive|aayega|come|reach|be here/i.test(text)))
        return recent ? await follow(false) : say("Your cart is empty.", "Aapka cart khali hai.");
      return say("About " + minutes + " min after you order.", "Order ke baad lagbhag " + minutes + " min.");
    }
    if (asksAbout(text) && (await describe())) return;
    const count = impossibleCount(request);
    if (count !== undefined && count > 0)
      return say(
        "I can add up to " + maxQuantity + " of one dish. Your cart is unchanged.",
        "Ek dish " + maxQuantity + " tak add ho sakti hai. Cart mein koi change nahi hua.",
      );
    if (count !== undefined) return clarify();
    if (!c.items.length && !state.suggestion && /^make it (two|\d+)/i.test(request)) return clarify();
    // Only literal food names can select a replacement here. Swaps for the dish on screen were handled above.
    const replace = /^(?:replace|change|swap) (.+?) (?:with|to|for) (.+?)[.!]?$/i.exec(request);
    let namedSwap: string[] | null =
      replace && [replace[1], replace[2]].every((s) => menuPhrase(s) || /^paneer$/i.test(s)) ? replace : null;
    let comparison = compares(text);
    const chosen = listed?.dishes[picks(text) ?? listed.dishes.findIndex((d) => singular(d.name) === singular(tidyReply(text)))];
    if (chosen && listed!.fresh) startFresh();
    const swapped = chosen && c.items.find((i) => i.id === listed!.over);
    if (swapped) return await swapTo(swapped, chosen, listed!.quantity);
    const venue = /\bmenu\b/i.test(text) ? (restaurantIn(text) ?? (c.restaurantName || undefined)) : undefined;
    const moving = search?.missing && !narrowing;
    const again = search && { dish: moving ? undefined : search.dish, cuisine: moving ? undefined : search.cuisine, restaurant: search.restaurant, spicy: search.spicy, mild: search.mild, again: true };
    const change = amountChange(request);
    // "2-3 more sweet dishes" asks for that many at once, leaving out the ones already shown.
    const many = dishId || change || chosen || accepting ? undefined : wantsSeveral(text);
    const wish = craving(many ? many.rest : text);
    if (many?.more && search && (wish || saysNoFood(many.rest))) comparison ??= "other";
    // "Biryani" and then "chicken" is one request, so a single word needs the earlier one to make sense.
    const adds = !!search?.dish && !/\s/.test(tidyReply(request)) && singular(search.dish) !== singular(tidyReply(request));
    let input: Request | undefined = namedSwap
      ? { action: "swap", dish: namedSwap[1] }
      : dishId
        ? { action: "suggest" }
        : (comparison && !(many && wish)) || narrowing
          ? { action: "suggest", ...again }
          : chosen
            ? { action: "add", pick: chosen, quantity: listed!.quantity, clear: true }
            : accepting
              ? { action: "add", quantity: taken?.quantity ?? 1, checkout: orderOffer }
              : venue
                ? { action: "list", restaurant: venue }
                : wish
                ? { action: "suggest", ...(wish.sweet && { cuisine: "Desserts" }), ...(wish.spicy && { spicy: true }) }
                : (followUp(request) ??
                  (change && { action: "set", clear: true, ...("by" in change ? { by: change.by } : { quantity: change.to || 1 }) }) ??
                  (adds ? undefined : simpleFood(request)));
    if (!input) {
      // Only model calls cost money, so only they count towards the daily limit.
      const day = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      const used = state.day === day ? state.turns : 0;
      if (used >= dailyCalls) {
        if (claimed) await keepAllergy();
        return say(
          "You’ve reached today’s Genie limit. It resets at midnight. You can still browse, edit your cart and order.",
          "Aaj ki Genie limit poori ho gayi. Midnight ke baad phir try karein. Cart aur ordering chalu hai.",
        );
      }
      await save({ day, turns: used + 1 });
      try {
        const [rows, first] = await Promise.all([
          history(db, owner.userId, session),
          opening(db, owner.userId, session),
        ]);
        memo = recollect(rows, first, text, facts());
        log.contextTokens = tokens(memo.context);
        const earlier = [search?.cuisine, memo.said].join(" ");
        input = interpretRequest(text, await classify(db, request, signal, meter, memo.context, trace), earlier);
        log.action = input.action;
      } catch (error) {
        // An allergy must never be lost, whatever stopped the model from reading it.
        if (claimed && !signal.aborted) return await keepAllergy();
        const busy = error instanceof Busy;
        // The model answered, but not in a form we can trust. Change nothing.
        const unreadable =
          error instanceof SyntaxError || error instanceof z.ZodError || error instanceof Unreadable;
        if (!busy && !unreadable) throw error;
        if (busy)
          return say(
            "I’m a little busy right now, so I can’t work that one out. Try again in a minute. Dish names, “show my cart” and “checkout” still work.",
            "Abhi thoda busy hoon, yeh samajh nahi paaya. Ek minute baad try karein. Dish ka naam, “cart dikhao” aur “checkout” abhi bhi chalenge.",
          );
        return say(
          "I didn’t catch that, so nothing changed. Could you say it another way?",
          "Samajh nahi aaya, isliye kuch change nahi hua. Doosre tareeke se batayenge?",
        );
      }
    }
    // Add what the model found to what the text rules found. Skip anything already in force.
    const rules = input.restrictions ?? {};
    const asking = asksAbout(text);
    if (rules.diet && (asking || rules.diet === "nonveg" || !mentionsDiet(text) || c.policy.diets.includes(rules.diet)))
      delete rules.diet;
    // The model may miss an allergen it doesn't know. The user's own words still count.
    const allergy = claimed && !rules.allergens?.length ? namedAllergy(text) : undefined;
    if (allergy) rules.allergens = [allergy];
    const recorded = claimed && !!rules.allergens?.length;
    const extra = (rules.allergens ?? []).flatMap(trimAllergen).filter((name) => {
      const { excluded, unsupported } = normalize([name]);
      return (
        !asking &&
        !onlyNamesDish(name, text) &&
        !(
          excluded.every((a) => c.policy.excluded.includes(a)) &&
          unsupported.every((a) => c.policy.unsupported.some((b) => b.toLowerCase() === a.toLowerCase()))
        )
      );
    });
    if (extra.length) rules.allergens = extra;
    else delete rules.allergens;
    for (const k of ["minutes", "price"] as const) if (direct[k]) delete rules[k];
    // Only the user's own words can raise a limit. "My friend spent 900" is not one.
    const kept: string[] = [];
    for (const k of ["minutes", "price"] as const) {
      const now = c.policy.limits[k],
        next = rules[k];
      if (!now || !next || next.value < now.value || (next.value === now.value && !next.inclusive)) continue;
      delete rules[k];
      if (next.value > now.value)
        kept.push(k === "price" ? "Your limit is still ₹" + now.value + ". Say “set the limit to ₹" + next.value + "” to change it."
          : "Your time limit is still " + now.value + " minutes. Say “in " + next.value + " minutes” to change it.");
    }
    // "Is this under ₹500?" and "not under ₹500" only mention a limit, so the model can't set one from them.
    for (const { kind, value } of stated.mentioned) if (rules[kind]?.value === value) delete rules[kind];
    if (Object.keys(rules).length) {
      await view(rules);
      emit({ settings: true });
      if (rules.diet || rules.allergens)
        say("Restrictions saved for this conversation. Save them in Your profile to keep them.");
      if (rules.price) say("I’ll keep the total within ₹" + rules.price.value + ".", "Total ₹" + rules.price.value + " ke andar rakhunga.");
      if (rules.minutes) say("I’ll look for delivery within " + rules.minutes.value + " minutes.", rules.minutes.value + " minute ke andar dhoondhunga.");
    }
    for (const line of kept) say(line);
    if (claimed && !recorded) return await askWhich(owes || holding);
    if (recorded) await settle();
    if (c.policy.unsupported.length && !["remove", "list", "track", "cancel", "chat", "compare", "explain", "recall"].includes(input.action)) {
      if (c.policy.unsupported.length !== warned) paused();
      if (recorded && unsure) await askMore();
      return;
    }
    if (recorded && unsure) return await askMore();
    const offeredBefore = search || offer;
    const picked = (input.refs ?? []).flatMap((n) => memo.dishes[n - 1] ?? []);
    const mentioned = [...memo.dishes, ...c.items].map((d) => d.name);
    // The conversational part of an answer. Facts are always added by code.
    const checked = chatReply(input.reply, mentioned);
    // An offer needs a real dish beside it. "How about a Margherita?" could name one that no menu has.
    const wording = checked && ["chat", "clarify", "suggest"].includes(input.action) && /\b(?:how about|what about|try(?:ing)?|recommend)\b/i.test(checked) ? undefined : checked;
    const lead = () => wording && !wording.includes("?") && say(wording);
    if (input.action === "chat") {
      open = !!wording;
      return wording ? say(wording) : say("I’m best at food. " + examples, "Main khane mein madad kar sakta hoon. " + examples);
    }
    if (input.action === "preview") return await review();
    if (input.action === "clarify" && wording?.includes("?")) {
      open = true;
      return say(wording);
    }
    if (input.action === "clarify" && /something|anything/i.test(text))
      return say("What kind of food would you like, or do you have a budget in mind?");
    if (input.action === "track" && recent) return await follow(false);
    if (input.action === "cancel" && recent && !pending && /\bcancel\b/i.test(text)) {
      // Cancelling can't be undone, so a question or a "don't" only explains how.
      if (active && /\?|\b(?:don['’]?t|do not|not|never|mat|nahin?)\b/i.test(text))
        return say("Say “cancel it” to cancel your last order.", "Order cancel karne ke liye “cancel it” likhein.");
      return await follow(true);
    }
    // The model read "actually, scrap that" as calling off the order it was just shown.
    if (input.action === "cancel" && pending) return decline();
    if (["clarify", "cancel", "track"].includes(input.action)) return clarify();
    if (input.action === "recall") {
      const first = await opening(db, owner.userId, session);
      if (!first) return say("This is the start of our chat. What would you like?", "Abhi toh chat shuru hui hai. Kya khana hai?");
      open = true;
      const names = first.dishes.map((d) => d.name).slice(0, 3).join(", ");
      return say(
        "You started with “" + first.said + "”." + (names ? " I showed you " + names + "." : "") + " Want me to look for that again?",
        "Aapne shuru mein kaha tha “" + first.said + "”." + (names ? " Maine " + names + " dikhaya tha." : "") + " Kya wahi dobara dhoondhun?",
      );
    }
    // "Show me a cheaper one" wants a new dish. Comparing needs two that are already on screen.
    if (input.action === "compare" && input.than && picked.length < 2) input = { ...input, action: "suggest", dish: undefined };
    if (input.action === "compare") {
      const ids = [...new Set((picked.length > 1 ? picked : [...memo.dishes.slice(-4), ...picked]).map((d) => d.id))];
      const dishes = await lookup(picked.length > 1 ? ids : ids.slice(-2));
      if (dishes.length < 2)
        return say("I need two dishes to compare. Which ones?", "Compare karne ke liye do dishes chahiye. Kaunsi?");
      showing.push(...dishes);
      say([contrast(dishes, input.aspect, hindi), ...dishes.map(unfit)].filter(Boolean).join("\n"));
      emit({ choices: dishes.map((d) => d.id) });
      return await save({
        options: { dishes: dishes.map(({ id, name, price, restaurantId }) => ({ id, name, price, restaurantId })), quantity: 1, revision: c.revision },
      });
    }
    if (input.action === "explain") {
      // The model may name the dish in its draft and forget the number.
      const meant = dishesIn(input.reply ?? "").flatMap((name) => memo.dishes.find((d) => singular(d.name).startsWith(singular(name))) ?? [])[0];
      const id = (picked[0] ?? meant ?? offer ?? state.seen ?? subject)?.id;
      const [dish] = id ? await lookup([id]) : [];
      if (!dish) return clarify();
      if (dish.blocked) return say(unfit(dish));
      return say(explanation({ ...dish, why: memo.dishes.findLast((d) => d.id === id && d.why)?.why }, c.policy, hindi));
    }
    if (input.action === "plan") {
      if (!input.people) return say("How many people should I plan for?", "Kitne logon ke liye plan karun?");
      if (input.people > 20)
        return say("I can plan for up to 20 people at once. Shall we split it into smaller groups?", "Main ek baar mein 20 logon tak plan kar sakta hoon. Chhote groups mein karein?");
      return await planMeal(input.people, input);
    }
    // With nothing to search for, the model's question helps more than a random dish.
    const aimless =
      input.action === "suggest" && !dishId && !picked.length && !Object.keys(direct).length &&
      ![input.dish, input.cuisine, input.restaurant, input.spicy, input.mild, input.than, input.aspect, input.restrictions, input.lean, comparison].some(Boolean);
    if (aimless && !answering && wording?.includes("?")) {
      open = true;
      return say(wording);
    }
    const revisits = picked.length === 1 && !input.than && (!input.dish || picked[0].name.toLowerCase() === input.dish.toLowerCase());
    if (input.action === "show" || (input.action === "suggest" && revisits)) {
      const id = picked[0]?.id ?? (input.dish ? undefined : state.seen?.id);
      if (!id && !input.dish) return clarify();
      dishId = id;
      if (id) say("Here it is again.", "Yeh raha, dobara.");
      input = { action: "suggest", dish: id ? undefined : input.dish };
    }
    if (input.than && offeredBefore && !comparison && ["suggest", "clarify"].includes(input.action)) {
      comparison = input.than;
      input = { ...again, ...input, action: "suggest", again: !input.dish || undefined };
    }
    if (many?.more && search && input.action === "suggest" && (!input.dish || singular(input.dish) === singular(search.dish ?? "")))
      comparison ??= "other";
    // "Clear my cart and add X" names what to add, even if the model reads it as a wish for X.
    if (fresh && input.action === "suggest" && input.dish && !describesOnly(input.dish) && !dishId && !comparison)
      input = { ...input, action: "add" };
    // Changing one's mind about a dish that never reached the cart is a new search, not a cart edit.
    // "Something milder" describes a replacement without naming one.
    if (/^(?:something|anything|some|another|kuch)\b/i.test(input.to ?? "")) input = { ...input, to: undefined };
    // A replacement the user never named would be the model's own idea.
    if (input.to && !devanagari.test(text) && !words(input.to).some((w) => words(text).some((said) => near(said, w)))) input = { ...input, to: undefined };
    // Models fill in a number nobody said, so only the user's words can split a line.
    if (input.action === "swap") input = { ...input, quantity: swapCount(text) };
    // The rules above didn't know the wording, but the model did. Its idea of the old dish counts only when the cart has it.
    if (input.action === "swap" && !namedSwap && swapsForOffer(text))
      return await swapIn({ from: input.dish && linesNamed(input.dish).length ? input.dish : undefined, quantity: input.quantity });
    const inCart = (name?: string) => !!name && c.items.some((i) => singular(i.name).includes(singular(name)));
    if (["swap", "set"].includes(input.action) && !namedSwap && (input.action === "swap" || !input.quantity) && !input.double && input.by === undefined && !input.clear) {
      const wanted = input.to ?? input.dish;
      if (wanted && !inCart(input.dish) && (input.dish || !c.items.length)) input = { ...input, action: "suggest", dish: wanted, to: undefined };
      else if (input.action === "swap" && input.to && words(input.to).some((w) => words(text).includes(w)))
        namedSwap = ["", input.dish!, input.to];
    }
    if (input.all && !c.items.length) return say("Your cart is already empty.", "Cart pehle se khali hai.");
    // A new search replaces the suggestion even when it finds nothing.
    const shownBefore = held;
    if (!accepting && !comparison && input.action !== "remove") held = undefined;
    const edit = await resolve(tools, c, state, input, text);
    if (!edit) return;
    if (
      (!accepting &&
        !replacing &&
        !input.all &&
        !input.clear &&
        !/\b(add|make|swap|replace|remove|delete|order|set|put|double|daalo?|hatao?|karo|kar ?do|liye|chahiye)\b/i.test(
          text,
        )) ||
      text.includes("?")
    ) {
      await save({ proposal: edit });
      return replacing
        ? say("Should I replace your cart?", "Kya main purana cart hata dun?")
        : say("Should I update your cart?", "Kya main cart update karun?");
    }
    if (!(await apply(edit))) return;
    // Clearing the cart to make room for the suggested dish keeps the suggestion.
    if (edit.operation === "remove" && !c.items.length && shownBefore) held = { ...shownBefore, revision: c.revision };
    if (input.checkout || /office ke liye/i.test(text)) {
      if (hindi) say("Cart taiyaar hai.");
      return await review();
    }
    updated();
    const rest = input.action === "add" ? dishesIn(text).slice(1) : [];
    if (rest.length)
      say(
        "I add one dish at a time. Say “add " + rest[0] + "” for the next one.",
        "Main ek baar mein ek dish add karta hoon. Agli ke liye “add " + rest[0] + "” likhein.",
      );

    // Verified state for the model, read again for every message.
    // The short number is what the user sees. The full order ID never goes to a model.
    function about({ id, status, updatedAt, snapshot }: (typeof orders)[number]) {
      return shortId(id) + " from " + snapshot.restaurantName + ", " + snapshot.items.slice(0, 6).map((i) => i.quantity + " x " + i.name).join(", ") +
        ", " + status + " since " + updatedAt.toISOString();
    }
    function facts() {
      const closed = orders.find((o) => finished(o.status));
      const { diets, excluded, unsupported, limits } = c.policy;
      const cap = (name: string, limit?: { value: number; inclusive: boolean }) =>
        limit && name + (limit.inclusive ? " up to " : " under ") + limit.value;
      const rules = [
        diets.filter((d) => d !== "nonveg").join(" and "),
        excluded.length + unsupported.length && "no " + [...excluded, ...unsupported].join(", "),
        cap("₹", limits.price),
        cap("minutes", limits.minutes),
      ].filter(Boolean);
      const wanted = [search?.dish, search?.cuisine, search?.restaurant, search?.spicy && "spicy", search?.mild && "not too spicy"].filter(Boolean);
      return [
        rules.length && "Rules already applied: " + rules.join("; "),
        c.items.length
          ? "Cart: " + c.items.slice(0, 6).map((i) => i.quantity + " x " + i.name).join(", ") + " from " + c.restaurantName
          : "Cart: empty",
        active && "Active order: " + about(active),
        closed && "Last order, closed: " + about(closed) + ". A new food request is a new order",
        offer?.name && "Suggested: " + offer.name,
        wanted.length && "Current search: " + wanted.join(", "),
        "Write reply in " + (hindi ? "Hinglish, Latin letters only" : "English"),
      ].filter((line): line is string => !!line);
    }
    function shown(d: Dish & { etaMinutes: number }, r: { id: string; name: string }, why?: Shown["why"]): Shown {
      return {
        id: d.id, name: d.name, price: d.price, spice: d.spice_level, minutes: d.etaMinutes, rating: d.rating,
        venue: r.name, restaurantId: r.id, ...(why && { why }),
      };
    }
    // Current values for dishes shown earlier. Memory only says which dishes, never what they cost now.
    async function lookup(ids: string[]) {
      const { restaurants } = await call("search_restaurants", { limit: maxDishes }, z.object({ restaurants: z.array(menu) }));
      const all = restaurants.filter((r) => r.is_open).flatMap((r) => r.dishes.map((d) => ({ ...shown(d, r), blocked: refusal(c.policy, d) ?? undefined })));
      return ids.flatMap((id) => all.find((d) => d.id === id) ?? []);
    }
    // Restrictions may have changed since the dish was shown.
    function unfit(d: Shown) {
      const { diets, unsupported } = c.policy;
      if (!d.blocked) return "";
      return hindi
        ? d.name + " aapki abhi ki food restrictions mein nahi aata, isliye main ise add nahi kar sakta."
        : d.name + " doesn’t fit your " + (d.blocked === "diet" ? diets.join(" and ") + " diet" : unsupported.length ? "allergies, which I can’t fully check" : "allergies") + ", so I can’t add it.";
    }
    async function planMeal(people: number, wish: Request) {
      const { cuisine } = wish;
      const plain = (name: string) => singular(name).replace(/[()]/g, "").split(/\s+/);
      const wanted = wish.dish && !describesOnly(wish.dish) && !/^(?:breakfast|lunch|dinner|meals?|snacks?|party|khana)$/i.test(wish.dish) ? plain(wish.dish) : undefined;
      const place = restaurantIn(text) ?? memo.dishes.find((d) => d.venue.toLowerCase() === wish.restaurant?.toLowerCase())?.venue;
      const { restaurants } = await call("search_restaurants", { limit: maxDishes }, z.object({ restaurants: z.array(menu) }));
      const { limits } = c.policy;
      const rows = new Map(restaurants.flatMap((r) => r.dishes.map((d) => [d.id, d] as const)));
      const group = party && party.expires > Date.now() ? party.shares : [];
      let left = people;
      const needs = group.flatMap(({ diet, count }) => {
        // "Some" gives no number, so half of them get it. The reply names the dishes, so this is never hidden.
        const size = Math.min(count ?? Math.ceil(people / 2), left);
        left -= size;
        const suits = ({ id }: { id: string }) => {
          const d = rows.get(id)!;
          return diet === "jain" ? d.jain_friendly
            : diet === "eggetarian" ? d.veg_type !== "nonveg"
            : d.veg_type === "veg" && (diet === "veg" || !d.allergens.some((a) => a === "dairy" || a === "egg"));
        };
        return size ? [{ diet, count: size, suits }] : [];
      });
      const venues = restaurants
        .filter((r) => r.is_open && (!c.restaurantId || r.id === c.restaurantId) && (!place || r.name === place))
        .map((r) => {
          const every = r.dishes
            .filter((d) => !refusal(c.policy, d) && inTime(d.etaMinutes, limits.minutes) && (!wish.spicy || d.spice_level >= 4) && (!wish.mild || d.spice_level < 4))
            .map((d) => shown(d, r));
          return { cuisine: r.cuisine, every, dishes: every.filter((d) => !wanted || wanted.every((word) => plain(d.name).includes(word))) };
        })
        .filter((v) => v.dishes.length);
      const suited = venues.filter((v) => wanted || (cuisine ? cuisineMatches(v.cuisine, cuisine) : v.cuisine !== "Desserts"));
      // Never plan something else in place of what was asked. Say what is missing and let the user choose.
      if (!suited.length && (wanted || cuisine || place)) {
        const what = [wish.dish ?? cuisine, place && "from " + place].filter(Boolean).join(" ");
        open = true;
        return say(
          "I couldn’t find " + (what || "that") + " on open menus" + (c.restaurantId ? " at " + c.restaurantName : " in " + c.address.city) + " within your restrictions. Should I plan something else?",
          (what || "Yeh") + " open menus mein nahi mila jo aapki restrictions mein ho. Kuch aur plan karun?",
        );
      }
      const { plan, cheapest } = groupPlan(suited, people, (total) => within(c.total + total, limits.price), needs);
      if (!plan)
        return say(
          cheapest === undefined
            ? "Nothing on the open menus fits everyone’s restrictions."
            : "I can’t feed " + people + " within your ₹" + limits.price?.value + " limit. The least I can do is ₹" + cheapest + ". Want to change the limit?",
          cheapest === undefined
            ? "Open menus mein aisa kuch nahi mila jo sabki restrictions mein ho."
            : people + " logon ka khana ₹" + limits.price?.value + " mein nahi ho paayega. Kam se kam ₹" + cheapest + " lagega. Limit badlein?",
        );
      const list = plan.items.map(({ dish, quantity }) => quantity + " × " + dish.name + " · ₹" + dish.price + " each").join("\n");
      const minutes = Math.max(...plan.items.map(({ dish }) => dish.minutes));
      const kinds = { veg: "Vegetarian", jain: "Jain friendly", eggetarian: "No meat", vegan: "Vegetarian with no dairy or egg listed" };
      const portions = needs.map(({ diet, count, suits }) =>
        "\n" + kinds[diet] + (hindi ? ", " + count + " logon ke liye: " : ", for " + count + ": ") +
        plan.items.filter(({ dish }) => suits(dish)).map(({ dish }) => dish.name).join(", ")).join("");
      showing.push(...plan.items.map(({ dish }) => dish));
      say(
        "For " + people + " people from " + plan.venue + ", one dish each:\n" + list + portions + "\nTotal ₹" + plan.total + " · about " + minutes + " min\nShould I add all of these to your cart?",
        people + " logon ke liye " + plan.venue + " se, sabke liye ek dish:\n" + list + portions + "\nTotal ₹" + plan.total + " · lagbhag " + minutes + " min\nKya yeh sab cart mein daal dun?",
      );
      emit(plan.items.length > 1 ? { choices: plan.items.map(({ dish }) => dish.id) } : { dishId: plan.items[0].dish.id });
      await save({
        plan: {
          items: plan.items.map(({ dish, quantity }) => ({ id: dish.id, quantity })),
          total: plan.total, restaurantId: plan.restaurantId, revision: c.revision, ...(replacing && { fresh: true }),
        },
      });
    }
    // Adds several dishes, or replaces the cart with them, in one step. Either all go in or nothing changes.
    async function addAll(items: { id: string; quantity: number }[]) {
      const lines = items.map(({ id, quantity }) => ({
        dishId: id,
        quantity: quantity + (c.items.find((i) => i.id === id)?.quantity ?? 0),
      }));
      if (lines.some(({ quantity }) => quantity > maxQuantity))
        return say(
          "I can add up to " + maxQuantity + " of one dish. Your cart is unchanged.",
          "Ek dish " + maxQuantity + " tak add ho sakti hai. Cart mein koi change nahi hua.",
        );
      // Exact quantities, tied to the cart revision, so a retry can't add them twice.
      if (await apply({ operation: "set_many", revision: c.revision, clear: replacing, lines })) updated();
    }
    // Puts a past order back in the cart, checked against today's menu, prices and restrictions.
    // Anything that differs, or a cart to replace, needs a yes first. It never places an order.
    async function reorder(id: string) {
      if (c.policy.unsupported.length) return paused();
      if (holding) return await askWhich(true);
      const [order] = await checkout(db).pastOrders(owner.userId, id);
      if (!order?.snapshot.restaurantId) return say("I can’t find that order. Your cart is unchanged.");
      const { restaurantId, restaurantName, items } = order.snapshot;
      const { restaurant } = await call("get_menu", { restaurantId }, z.object({ restaurant: menu }));
      if (!restaurant.is_open)
        return say(restaurantName + " isn’t taking orders right now. Your cart is unchanged.");
      const kept: { now: (typeof restaurant.dishes)[number]; quantity: number }[] = [];
      const notes: string[] = [];
      for (const item of items) {
        const now = restaurant.dishes.find((d) => d.id === item.id);
        if (!now) notes.push(item.name + " is no longer on the menu.");
        else if (!now.allowed) notes.push(now.name + " doesn’t fit your current restrictions.");
        else {
          kept.push({ now, quantity: item.quantity });
          if (now.price !== item.price) notes.push(now.name + " is now ₹" + now.price + ". It was ₹" + item.price + ".");
        }
      }
      if (!kept.length) return say(["I can’t add that order again.", ...notes, "Your cart is unchanged."].join("\n"));
      const total = kept.reduce((sum, { now, quantity }) => sum + now.price * quantity, 0);
      const { price, minutes } = c.policy.limits;
      if (!within(total, price))
        return say("That order is ₹" + total + " today, over your ₹" + price!.value + " limit. Your cart is unchanged.");
      const slow = kept.find(({ now }) => !inTime(now.etaMinutes, minutes));
      if (slow)
        return say(slow.now.name + " takes about " + slow.now.etaMinutes + " min, over your " + minutes!.value + " minute limit. Your cart is unchanged.");
      showing.push(...kept.map(({ now }) => shown(now, restaurant)));
      const plan = kept.map(({ now, quantity }) => ({ id: now.id, quantity }));
      if (!notes.length && !c.items.length) return await addAll(plan);
      const lines = kept.map(({ now, quantity }) => quantity + " × " + now.name + " · ₹" + now.price + " each");
      const full = c.items.length > 0;
      await save({ plan: { items: plan, total, restaurantId, revision: c.revision, ...(full && { fresh: true }) } });
      emit({
        asks: full ? "Replace cart" : "Add to cart",
        text: [
          "From " + restaurantName + " at today’s prices:", ...lines, "Total ₹" + total, ...notes,
          full ? "Replace your cart from " + c.restaurantName + " with this?" : "Should I add this to your cart?",
        ].join("\n"),
      });
    }
    // Answers from catalogue tags only, and says so when it can't check.
    async function describe() {
      const words = allergenWords(text);
      const diet = /\b(?:jain|vegan|egg ?less|non[- ]?veg|veg(?:etarian)?)\b/i.exec(withoutDishNames(text))?.[0].toLowerCase();
      const spice = /\b(?:spicy|hot|mild|teekha)\b/i.test(text);
      if (!words.length && !diet && !spice && !/\ballergens?\b/i.test(text)) return false;
      const name = dishesIn(text)[0];
      const plain = (s: string) => singular(s).replace(/[()]/g, "");
      let found: Dish[] = c.items.filter((i) => (name ? plain(i.name).includes(plain(name)) : i === subject));
      if ((name || offer) && !(name && found.length)) {
        const { restaurants } = await call("search_restaurants", { limit: maxDishes }, z.object({ restaurants: z.array(menu) }));
        const dishes = restaurants.flatMap((r) => r.dishes);
        found = dishes.filter((d) => (name ? plain(d.name) === plain(name) : d.id === offer!.id));
      }
      if (!found.length) {
        clarify();
        return true;
      }
      const { excluded, unsupported } = normalize(words);
      const answer = (d: Dish) => {
        if (spice && !words.length && !diet) return "spice " + d.spice_level + " out of 5";
        if (diet && !words.length) {
          if (diet === "jain") return d.jain_friendly ? "Jain friendly" : "not Jain friendly";
          if (diet === "vegan")
            return d.veg_type !== "veg" || d.allergens.includes("dairy")
              ? "not vegan"
              : "vegetarian with no dairy or egg listed. I can’t check for honey or other animal ingredients";
          return d.veg_type === "veg" ? "vegetarian" : d.veg_type === "egg" ? "not vegetarian, it contains egg" : "non-vegetarian";
        }
        const hits = words.length ? d.allergens.filter((a) => excluded.includes(a)) : d.allergens;
        const label = (names: string[]) => names.join(", ").replaceAll("_", " ");
        if (hits.length) return "listed with " + label(hits);
        return (words.length && excluded.length ? "not listed with " + label(excluded) : "listed with none of the seven allergens I check") +
          (unsupported.length ? ". I can’t check for " + unsupported.join(", ") : "") +
          ". Ask the restaurant if your allergy is severe";
      };
      const answers = [...new Set(found.map(answer))];
      say(
        answers.length === 1
          ? found[0].name + " is " + answers[0] + "."
          : "That depends on the restaurant. Suggest or add one first, then ask me again.",
      );
      return true;
    }
    async function resolve(
      tools: Tools,
      c: Cart,
      state: State,
      input: Request,
      text: string,
    ): Promise<Change | undefined> {
      const { revision, items, policy } = c;
      const literal = (v?: string) => (v && plainName(text).includes(plainName(v)) ? v : undefined);
      // A dish the user didn't type must be one we already know, or it is dropped.
      const known = [offer?.name, ...items.map((i) => i.name)].find((n) => n && n.toLowerCase() === input.dish?.toLowerCase());
      const typed = input.again ? input.dish : literal(input.dish);
      // A follow-up may join words from earlier messages, but a cart change needs one from this message.
      const now = words(text),
        earlier = words([memo.said, search?.dish].join(" "));
      const asked = words(input.dish ?? "");
      const seeking = input.action === "suggest";
      const heard = (list: string[]) => (word: string) => list.some((other) => near(other, word));
      // For a search, one food word from this message is enough. If no menu has the dish, Genie says so
      // instead of showing something unrelated.
      const fresh = asked.some((word) => heard(now)(word) && !describesOnly(word));
      const remembered =
        asked.length > 0 && (seeking ? fresh || asked.every(heard([...now, ...earlier])) : fresh && asked.every(heard([...now, ...earlier])));
      // Hindi script can't be matched to English menus, and a craving may be a menu name the user never typed.
      const foreign = devanagari.test(text);
      const guessed = !typed && !known && !remembered && !!input.dish && ((seeking && menuPhrase(input.dish)) || foreign);
      let dish = typed ?? known ?? (remembered || guessed ? input.dish : undefined);
      // "Make the dosa 3" names a cart line even when the model leaves the dish out.
      if (!dish && !input.dish && !picked.length && ["set", "remove"].includes(input.action)) {
        const lines = items.filter((i) => words(i.name.replace(/\(.*?\)/g, "")).some((word) => now.includes(word)));
        if (lines.length === 1) dish = lines[0].name;
      }
      // A number only counts when it agrees with any dish and restaurant named beside it.
      const place = restaurantIn(text) ?? input.restaurant;
      let recalled = picked.length === 1 && (!input.dish || nameHas(picked[0].name, input.dish)) &&
        (!place || picked[0].venue.toLowerCase() === place.toLowerCase()) ? picked[0] : undefined;
      if (recalled && ["add", "set"].includes(input.action) && !input.pick) {
        const [now] = await lookup([recalled.id]);
        if (!now) {
          say(recalled.name + " isn’t on an open menu for you right now.", recalled.name + " abhi kisi open menu mein nahi hai.");
          return;
        }
        recalled = now;
        input.pick = now;
      }
      if (input.pick) return put(input.pick);
      if (!typed && known && offer && known === offer.name && !items.some((i) => i.name === known) && ["add", "set"].includes(input.action)) return put(offer);
      if (input.action === "add" && (!dish || /^(it|that)$/i.test(dish)) && !accepting) {
        clarify();
        return;
      }
      if (input.restaurant && !literal(input.restaurant) && input.action === "add") {
        clarify();
        return;
      }
      const elsewhere = !!c.restaurantId && !!input.restaurant && input.restaurant.toLowerCase() !== c.restaurantName.toLowerCase();
      const named = (name: string) => !dish || nameHas(name, dish);
      const matches = items.filter((i) => named(i.name));
      const old =
        recalled && input.action === "remove" ? items.find((i) => i.id === recalled.id) : /last one/i.test(text) ? items.at(-1) : matches.length === 1 ? matches[0] : dish ? undefined : focus;
      const suggest = async (d: Dish & { etaMinutes: number }, name: string, why: Shown["why"]) => {
        showing.push(shown(d, { id: d.restaurant_id, name }, why));
        const key = randomUUID();
        const over = comparison && (items.find((i) => i.id === before?.id)?.id ?? state.suggestion?.over);
        const sameVenue = !c.restaurantId || c.restaurantId === d.restaurant_id;
        await save({
          suggestion: {
            id: d.id,
            name: d.name,
            etaMinutes: d.etaMinutes,
            venue: name,
            restaurantId: d.restaurant_id,
            revision,
            price: d.price,
            key,
            expires: Date.now() + 600000,
            ...(replacing && { fresh: true }),
            ...(over && { over }),
          },
          seen: { id: d.id, expires: Date.now() + 600000 },
        });
        emit({
          suggestion: key,
          dishId: d.id,
          text:
            name +
            " · " +
            d.name +
            " (" +
            d.id +
            ") · ₹" +
            d.price +
            " · spice " +
            d.spice_level +
            "/5 · " +
            d.etaMinutes +
            " min" +
            (replacing
              ? "\nReply “yes” or “add it” to replace your cart with it."
              : sameVenue
                ? "\nReply “yes” or “add it” to add one to your cart."
                : "\nYour cart is from " + c.restaurantName + ". Say “add it” and I’ll ask before replacing it."),
        });
      };
      if (input.action === "remove") {
        if (input.all) return { operation: "remove", revision, dishId: "all" };
        if (recalled && !items.some((i) => i.id === recalled.id)) {
          say(recalled.name + " isn’t in your cart.", recalled.name + " aapke cart mein nahi hai.");
          return;
        }
        // Never guess. "Remove the limit" must not empty a cart that holds one dish.
        const about =
          (!!dish || /\b(?:it|this|that|one|last|dish|item|ek|isko|ise|hata(?:o| ?do)?|\d+)\b/i.test(text)) &&
          !/\b(?:limits?|budget|allerg\w*|restrictions?|diet|order|address|profile)\b/i.test(text);
        if (!old || !about) {
          clarify();
          return;
        }
        const fewer = old.quantity - (removeCount(text) ?? old.quantity);
        return fewer > 0
          ? { operation: "set", revision, dishId: old.id, quantity: fewer }
          : { operation: "remove", revision, dishId: old.id };
      }
      function wantedCount() {
        return /\btwo\b/i.test(text) ? 2 : (input.quantity ?? 1);
      }
      async function put(d: Omit<Option, "name"> & { name?: string }) {
        if (!c.restaurantId || c.restaurantId === d.restaurantId) return set(d.id, d.price);
        await askToReplace(d, wantedCount());
      }
      async function set(id: string, price: number): Promise<Change | undefined> {
        const qty = wantedCount();
        const previous = items.find((i) => i.id === id)?.quantity ?? 0;
        const quantity = input.double
          ? 2 * (previous || 1)
          : input.by !== undefined
            ? previous + input.by
            : input.action === "add" && !/make it/i.test(text)
              ? previous + qty
              : qty;
        if (quantity <= 0) return { operation: "remove", revision, dishId: id };
        if (quantity > maxQuantity) {
          say("I can add up to " + maxQuantity + " of one dish. Your cart is unchanged.");
          return;
        }
        const total = c.total + (quantity - previous) * price;
        const change: Change = { operation: replacing ? "replace" : "set", revision, dishId: id, quantity };
        if (quantity > previous && !within(total, policy.limits.price)) {
          await overLimit(change, total);
          return;
        }
        return change;
      }
      // "I want 2 Masala Dosa" can only mean add when the cart has none.
      if (input.action === "set" && dish && !matches.length && dishesIn(text).length) input.action = "add";
      if (input.action === "set" || (input.action === "add" && !dish)) {
        // "One more" could mean the suggestion or the cart, so ask unless only one fits.
        const unsure = input.by !== undefined && offer && items.length && !items.some((i) => i.id === offer.id);
        if (unsure) {
          clarify([...items.map((i) => i.name), offer.name ?? offer.venue]);
          return;
        }
        const ref = !dish && offer && !(input.by && input.by < 0) ? offer : old;
        if (ref === offer && offer && c.restaurantId && c.restaurantId !== offer.restaurantId) {
          clarify([...items.map((i) => i.name), offer.name ?? offer.venue]);
          return;
        }
        if (!ref) {
          clarify();
          return;
        }
        // "Make the dosa less oily" is not a quantity.
        if (input.action === "set" && !input.quantity && !input.double && input.by === undefined && !/\btwo\b/i.test(text)) {
          say("I can change how many you get, but not how it’s cooked. How many do you want?", "Main quantity badal sakta hoon, banane ka tareeka nahi. Kitne chahiye?");
          return;
        }
        return set(ref.id, ref.price);
      }
      const swap = input.action === "swap";
      if (swap && (!old || (!namedSwap && input.than !== "milder" && !/less spicy|milder|kam teekha/i.test(text)))) {
        clarify();
        return;
      }
      const local = c.restaurantId && (swap || (input.action === "add" && !elsewhere));
      const restaurants = local
        ? [
            (await call("get_menu", { restaurantId: c.restaurantId }, z.object({ restaurant: menu })))
              .restaurant,
          ]
        : (await call("search_restaurants", { limit: maxDishes }, z.object({ restaurants: z.array(menu) }))).restaurants;
      const venues = restaurants.filter((r) => r.is_open);
      const kitchen = venues.find((r) => r.name.toLowerCase() === input.restaurant?.toLowerCase());
      // The menu of a restaurant that can't take orders becomes a search, which explains and offers an alternative.
      if (input.action === "list" && !kitchen && literal(input.restaurant)) input = { ...input, action: "suggest" };
      if (input.action === "list" && input.restaurant) {
        if (!kitchen) {
          say("No exact match. That restaurant is unavailable here.");
          return;
        }
        const dishes = kitchen.dishes
          .filter((d) => !refusal(policy, d) && within(d.price, policy.limits.price) && inTime(d.etaMinutes, policy.limits.minutes))
          .sort((a, b) => b.rating - a.rating)
          .slice(0, 5);
        emit({ choices: dishes.map((d) => d.id) });
        showing.push(...dishes.map((d) => shown(d, kitchen)));
        say(
          kitchen.name + "\n" + (dishes.map((d) => d.name + " · ₹" + d.price).join("\n") || "Nothing here fits your restrictions."),
        );
        return;
      }
      if (input.action === "list") {
        const names = venues
          .filter(
            (r) =>
              !input.cuisine ||
              r.cuisine.toLowerCase().startsWith(input.cuisine.toLowerCase().replace(/s$/, "")),
          )
          .map((r) => r.name)
          .slice(0, 5);
        if (names.length) lead();
        emit({ choices: venues.filter((r) => names.includes(r.name)).map((r) => r.id) });
        say(names.join("\n") || "No matching open restaurants.");
        return;
      }
      const all = venues.flatMap((r) => r.dishes.map((d) => ({ d, r })));
      // "Veg biryani" describes this dish, so never offer meat for it. It does not change the diet.
      const vegOnly = !namedSwap && (wantsVegDish(text) || (remembered && wantsVegDish(dish!)));
      type Entry = (typeof all)[number];
      const edible = ({ d }: Entry) => !refusal(policy, d) && (!vegOnly || d.veg_type === "veg");
      const affordable = ({ d }: Entry) => within(d.price, policy.limits.price);
      const quick = ({ d }: Entry) => inTime(d.etaMinutes, policy.limits.minutes);
      const allowed = (x: Entry) => edible(x) && affordable(x) && quick(x);
      const safe = all.filter(allowed);
      // A name the model thought of is only useful when the dish exists.
      if (guessed && !foreign && !safe.some(({ d }) => named(d.name))) dish = undefined;
      if (namedSwap && old) {
        const target = namedSwap[2];
        const candidates = safe.filter(
          ({ d }) => d.id !== old.id && singular(d.name).includes(singular(target)),
        );
        if (candidates.length === 1)
          return {
            revision,
            operation: "swap",
            dishId: old.id,
            replacement: candidates[0].d.id,
            quantity: input.quantity ?? old.quantity,
          };
        say(
          candidates.length
            ? "Which replacement? Use the full dish name."
            : "No matching replacement on this menu fits your restrictions. Your cart is unchanged.",
        );
        if (candidates.length) emit({ choices: candidates.slice(0, 3).map(({ d }) => d.id) });
        return;
      }
      const before = all.find(({ d }) => d.id === (state.suggestion?.id ?? search?.latest ?? search?.shown.at(-1) ?? subject?.id))?.d;
      const restaurant = input.again
        ? input.restaurant
        : (literal(input.restaurant) ?? memo.dishes.find((d) => d.venue.toLowerCase() === input.restaurant?.toLowerCase())?.venue);
      const cuisine = input.cuisine?.replace(/s$/i, "");
      const cheapest = /\b(?:cheap|cheapest|sasta|sabse sasta|lowest price)\b/i.test(text) || input.aspect === "price";
      const rated = input.aspect === "rating";
      const moving = input.quantity ?? old?.quantity ?? 1;
      const suits = (d: Entry["d"]) => {
        if (range && d.price < range.low) return false;
        if (comparison === "other") return d.id !== before?.id && !search?.shown.includes(d.id);
        if (comparison === "milder") return d.spice_level < (before?.spice_level ?? 3);
        if (comparison === "spicier") return d.spice_level > (before?.spice_level ?? 3);
        if (comparison === "cheaper") return !before || d.price < before.price;
        if (comparison === "faster") return !before || d.etaMinutes < before.etaMinutes;
        return true;
      };
      const hot = ({ d }: Entry) => d.spice_level >= 4;
      // Everything asked for except the heat.
      const fitsKind = ({ d, r }: Entry) =>
        (!dishId || d.id === dishId) &&
        suits(d) &&
        (!restaurant || r.name.toLowerCase() === restaurant.toLowerCase()) &&
        cuisineMatches(r.cuisine, cuisine) &&
        (swap
          ? d.spice_level < old!.spice_level && within(c.total + (d.price - old!.price) * moving, policy.limits.price)
          : named(d.name));
      const match = (x: Entry) => fitsKind(x) && (swap || !input.spicy || hot(x));
      // "Not too spicy" leaves out the hottest dishes, unless nothing else of that kind is left.
      const gentle = !!input.mild && !input.spicy && !swap && comparison !== "milder" && comparison !== "spicier";
      const matching = safe.filter((x) => match(x) && !(gentle && hot(x)));
      const leaning = input.lean ? matching.filter(({ r }) => cuisineMatches(r.cuisine, input.lean)) : [];
      const fits = leaning.length ? leaning : matching;
      // An open request deserves something good that Genie hasn't just shown, not simply the quickest dish.
      const anything = input.action === "suggest" && !dish && !dishId && !comparison && !policy.limits.minutes;
      const stale = new Set(anything ? [...memo.dishes.map((d) => d.id), ...(search?.shown ?? [])] : []);
      // A comparison may leave the dish or cuisine behind when nothing of that kind qualifies.
      // "Something else" and desserts never do, because a curry is no answer to a sweet craving.
      const relaxed = !swap && comparison && comparison !== "other" && foodFamily(cuisine ?? "") !== "dessert";
      const base = (name: string) => name.replace(/ \([^)]*\)$/, "");
      const shownNames = new Set(all.filter(({ d }) => search?.shown.includes(d.id)).map(({ d }) => base(d.name)));
      const repeats = (d: { name: string }) => comparison === "other" && shownNames.has(base(d.name));
      // Asked for Masala Dosa, show that before Mysore Masala Dosa.
      const exact = (d: { name: string }) => !!dish && singular(base(d.name)) === singular(base(dish));
      // Give up as little as possible, the heat last, and say what was given up.
      const suited = safe.filter(({ d }) => suits(d));
      const cool = gentle ? suited.filter((x) => !hot(x)) : [];
      const looser = cool.length ? cool : suited;
      const found = [
        fits,
        gentle ? safe.filter(match) : [],
        relaxed && input.spicy ? looser.filter(hot) : [],
        comparison && !swap ? safe.filter(fitsKind) : [],
        relaxed ? looser : [],
      ].find((list) => list.length) ?? [];
      const wanted = dish ?? cuisine ?? restaurant;
      if (found.length && found !== fits) {
        if (wanted && !found.every(fitsKind))
          say("Nothing " + comparison + " fits “" + wanted + "”, so this is something else.", "“" + wanted + "” mein aisa kuch nahi mila, isliye yeh kuch aur hai.");
        if (input.spicy && comparison !== "milder" && !found.some(hot))
          say("Nothing else spicy fits, so this is milder than you asked.", "Aur kuch teekha nahi mila, isliye yeh kam teekha hai.");
        if (gentle && found.every(hot)) {
          say("Everything I found is spicy, so this is the mildest.", "Jo mila sab teekha hai, isliye yeh sabse kam teekha hai.");
          // Show it rather than add it, because it isn't what was asked for.
          if (input.action === "add") input = { ...input, action: "suggest" };
        }
      }
      const options = found.sort((a, b) =>
            (gentle && found !== fits ? a.d.spice_level - b.d.spice_level : 0) ||
            Number(repeats(a.d)) - Number(repeats(b.d)) ||
            Number(exact(b.d)) - Number(exact(a.d)) ||
            Number(stale.has(a.d.id)) - Number(stale.has(b.d.id)) ||
            (          cheapest || comparison === "cheaper"
            ? a.d.price - b.d.price || a.d.etaMinutes - b.d.etaMinutes
            : swap
            ? Math.abs(a.d.price - old!.price) - Math.abs(b.d.price - old!.price) ||
              b.d.spice_level - a.d.spice_level ||
              b.d.name.length - a.d.name.length
            : Number(b.r.id === c.restaurantId) - Number(a.r.id === c.restaurantId) ||
              (rated || anything ? b.d.rating - a.d.rating : 0) ||
              a.d.etaMinutes - b.d.etaMinutes ||
              b.d.rating - a.d.rating),
        );
      if (!options.length) {
        if (swap) {
          say(
            (old!.spice_level
              ? "Nothing at " + c.restaurantName + " that fits your restrictions is milder than " + old!.name + "."
              : "Nothing is milder than " + old!.name + ", which is spice 0 out of 5.") + " Your cart is unchanged.",
            old!.name + " se kam teekha yahan kuch nahi mila jo aapki restrictions mein ho. Cart mein koi change nahi hua.",
          );
          return;
        }
        if (comparison) {
          say("I couldn’t find a " + (comparison === "other" ? "different" : comparison) + " dish within your restrictions.");
          return;
        }
        // Dishes that only a price or time limit rules out.
        const near = all.filter((x) => edible(x) && match(x));
        const blocked = near[0] ?? all.find(match);
        const { price, minutes } = policy.limits;
        const caps = { price: price && "₹" + price.value, minutes: minutes && minutes.value + " minute" };
        const failed = [near.some(quick) && caps.price, near.some(affordable) && caps.minutes].filter(Boolean);
        const limited = (near.length && !failed.length ? [caps.price, caps.minutes] : failed).join(" and ");
        // Another kitchen may have it. That needs a new cart, so ask.
        if (local && input.action === "add" && dish && !blocked) {
          const other = (await call("search_restaurants", { limit: maxDishes }, z.object({ restaurants: z.array(menu) }))).restaurants
            .filter((r) => r.is_open && r.id !== c.restaurantId)
            .flatMap((r) => r.dishes.map((d) => ({ d, r })))
            .filter((x) => allowed(x) && match(x))
            .sort((a, b) => Number(exact(b.d)) - Number(exact(a.d)) || a.d.etaMinutes - b.d.etaMinutes || b.d.rating - a.d.rating)[0];
          if (other) return put(shown(other.d, other.r));
        }
        const missingVenue =
          restaurant && !venues.some((r) => r.name.toLowerCase() === restaurant.toLowerCase());
        const allergens = near.length || !(dish || dishId) ? [] : blocked?.d.allergens.filter((a) => policy.excluded.includes(a));
        const where = local ? "at " + c.restaurantName : "in " + c.address.city;
        const target = dish?.replace(/choclates?/gi, "chocolate") ?? cuisine;
        const label = target ?? (dishId && blocked?.d.name);
        const spicy = input.spicy && !/spicy|teekha|tikha/i.test(label ?? "") ? "spicy " : "";
        const sought = label ? " for “" + spicy + label + "”" : spicy && " for something spicy";
        say(
          (allergens?.length
            ? "I can’t add that. It contains " + allergens.join(", ") + "."
            : missingVenue
              ? "No exact match. That restaurant is unavailable here."
              : limited
                ? "No exact match" + sought + " within your " + limited + " limit."
              : target && !blocked
                ? "No exact match" + sought + " on open menus " + where + "."
                : dishId && !blocked
                  ? "That dish isn’t on an open menu right now."
                  : "No exact match" + (target ? "" : sought) + " within your restrictions." ) + unchanged(false),
        );
        const request = (dishId && blocked?.d.name) || dish || cuisine || text;
        // Only a dessert answers a sweet craving, unless no open menu here has one.
        const dessert = ({ d }: Entry) => foodFamily(d.name) === "dessert";
        const pool = foodFamily(request) === "dessert" && all.some(dessert) ? looser.filter(dessert) : looser;
        const mild = !!input.spicy && !pool.some(hot);
        const candidates = input.spicy && !mild ? pool.filter(hot) : pool;
        const kin = (x: Entry) =>
          relatedness(request, x.d.name) + similarity(x.d.name, dish) + Number(!!cuisine && cuisineMatches(x.r.cuisine, cuisine));
        const alt = candidates.sort(
          (a, b) =>
            Number(!!kin(b)) - Number(!!kin(a)) ||
            Number(b.r.id === c.restaurantId) - Number(a.r.id === c.restaurantId) ||
            Number(cuisineMatches(b.r.cuisine, cuisine)) - Number(cuisineMatches(a.r.cuisine, cuisine)) ||
            relatedness(request, b.d.name) - relatedness(request, a.d.name) ||
            similarity(b.d.name, dish) - similarity(a.d.name, dish) ||
            (mild ? b.d.spice_level - a.d.spice_level : gentle && !cool.length ? a.d.spice_level - b.d.spice_level : 0) ||
            (kin(a) ? 0 : b.d.rating - a.d.rating) ||
            a.d.price - b.d.price ||
            a.d.etaMinutes - b.d.etaMinutes,
        )[0];
        if (!dishId && (dish || cuisine || input.spicy || input.mild))
          await save({ search: { ...(dish && { dish }), ...(cuisine && { cuisine }), ...(input.spicy && { spicy: true }), ...(input.mild && { mild: true }), missing: true, shown: alt ? [alt.d.id] : [], expires: Date.now() + idle } });
        if (alt) {
          const close = !!kin(alt);
          say(
            (close || !target ? "Here’s" : "Nothing similar is open either. If you’re flexible, here’s") + " a different option that fits your restrictions" + (mild ? ", but it’s milder than you asked." : "."),
            (close || !target ? "Yeh ek" : "Milta-julta bhi kuch nahi mila. Chahein toh yeh ek") + " different option hai jo aapki restrictions mein hai" + (mild ? ", par utna teekha nahi hai." : "."),
          );
          await suggest(alt.d, alt.r.name, "closest");
        } else if (price || minutes) {
          const caught = limited || [caps.price, caps.minutes].filter(Boolean).join(" and ");
          say(
            "I couldn’t find a suitable alternative within your " + caught + " limit. You can set a different limit if you like.",
            caught.replace(" and ", " aur ") + " limit mein kuch aur bhi nahi mila. Chahein toh limit badal sakte hain.",
          );
        }
        return;
      }
      const { d, r } = options[0];
      if (swap) return { revision, operation: "swap", dishId: old!.id, replacement: d.id, quantity: moving };
      if (input.action === "add") {
        // The dish on screen is the likeliest meaning when it is one of the matches.
        if (offer && options.some((x) => x.d.id === offer.id)) return put(offer);
        if (options.length > 1) {
          emit({ choices: options.slice(0, 3).map((x) => x.d.id) });
          showing.push(...options.slice(0, 3).map((x) => shown(x.d, x.r)));
          await save({
            options: {
              dishes: options.slice(0, 3).map(({ d, r }) => ({ id: d.id, name: d.name, price: d.price, restaurantId: r.id, venue: r.name })),
              quantity: input.quantity ?? 1,
              revision,
              ...(replacing && { fresh: true }),
            },
          });
          say(
            "Which option do you want?\n" +
              options
                .slice(0, 3)
                .map((x) => x.r.name + " · " + x.d.name)
                .join("\n"),
          );
          return;
        }
        return put(shown(d, r));
      }
      // Different dishes first, then the same dish from other restaurants.
      const unique = options.filter((x, i) => options.findIndex((y) => base(y.d.name) === base(x.d.name)) === i);
      const group = many && !dishId ? [...unique, ...options.filter((x) => !unique.includes(x))].slice(0, many.count) : [options[0]];
      const ids = [...(comparison || narrowing ? (search?.shown ?? []) : []), ...group.map((x) => x.d.id)].slice(-20);
      const kind = Object.fromEntries(Object.entries({ dish, cuisine, restaurant, spicy: input.spicy, mild: input.mild }).filter(([, v]) => v));
      if (!dishId) await save({ search: { ...kind, shown: ids, expires: Date.now() + idle } });
      // Skip the model's words when the search didn't follow its idea.
      if (!dishId && (!input.lean || leaning.length) && (!input.dish || dish)) lead();
      if (group.length > 1) {
        const short = many && group.length < many.count;
        const list = group.map((x, i) => i + 1 + ". " + x.d.name + " · ₹" + x.d.price + " · " + x.r.name).join("\n");
        const elsewhere = c.restaurantId && group.some((x) => x.r.id !== c.restaurantId);
        showing.push(...group.map((x) => shown(x.d, x.r)));
        await save({
          options: {
            dishes: group.map(({ d, r }) => ({ id: d.id, name: d.name, price: d.price, restaurantId: r.id, venue: r.name })),
            quantity: 1,
            revision,
            ...(replacing && { fresh: true }),
          },
        });
        emit({ choices: group.map((x) => x.d.id) });
        say(
          (short ? "I found only " + group.length + " that fit" : "Here are " + group.length + " options") + ". Which one should I add?\n" + list +
            (elsewhere ? "\nYour cart is from " + c.restaurantName + ". I’ll ask before replacing it with a dish from another restaurant." : ""),
          (short ? "Sirf " + group.length + " mile" : "Yeh rahe " + group.length + " options") + ". Kaunsi add karun?\n" + list +
            (elsewhere ? "\nAapka cart " + c.restaurantName + " se hai. Doosre restaurant ki dish add karne se pehle main poochunga." : ""),
        );
        return;
      }
      if (many) say("I found only one that fits.", "Sirf ek hi mili.");
      await suggest(
        d,
        r.name,
        dishId ? "asked" : cheapest || comparison === "cheaper" ? "cheapest" : r.id === c.restaurantId ? "venue" : rated || anything ? "rated" : "fastest",
      );
    }
  } finally {
    const suggestion = held;
    // Remember before releasing the lock, so the next message always sees this one.
    // Memory and metrics are extras. Losing either must not fail a turn that already did its work.
    await Promise.allSettled([
      ...(state.talk && !talking ? [forget(db, owner.userId, loginOf(session))] : []),
      ...(said.length && !erased ? [remember(db, owner.userId, session, { said: original, reply: said.join(" "), dishes: showing })] : []),
      record(db, { ...trace, ...log, failed: !said.length, retrieved: memo.retrieved, ms: Math.round(performance.now() - began) }),
    ]);
    await store.updateOne(
      { ...key, lock },
      {
        $unset: { lock: "", until: "" },
        $set: { open, talk: { session, at: Date.now(), hindi }, ...(suggestion && { suggestion }) },
      },
    );
    if (suggestion) send({ suggestion: suggestion.key });
  }
}
