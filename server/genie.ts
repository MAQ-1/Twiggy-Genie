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
import { normalize, refusal, within } from "./policy";
import type { Tools } from "./genie-tools";
import {
  agrees,
  amountChange,
  bareLimit,
  cartQuestion,
  compares,
  craving,
  ordersSuggestion,
  picks,
  pointsBack,
  priceRange,
  smallTalk,
  takes,
  tidyReply,
  wantsCheckout,
} from "./replies";
import { maxQuantity, type edit } from "./cart";
import {
  affirmative,
  allergenWords,
  approves,
  asksAbout,
  claimsAllergy,
  explicitRules,
  hinglish,
  liftsLimit,
  mentionsDiet,
  negative,
  newLimit,
  onlyNamesDish,
  removeCount,
  statesVegan,
  trimAllergen,
  wantsVegDish,
} from "./statements";

type Cart = z.infer<typeof cart>;
type Preview = z.infer<typeof preview>;
type Change = z.infer<typeof edit>;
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
  options?: { dishes: Option[]; quantity: number; revision: number };
  // The dish the last chat edit changed, for "one more".
  focus?: { id: string; revision: number };
  // The last search, so "below 300" or "something else" continues it.
  search?: Search;
  // The last dish Genie showed, to offer again when "add that" has nothing current to refer to.
  seen?: { id: string; expires: number };
};
type Option = { id: string; name: string; price: number; restaurantId: string };
type Search = { dish?: string; cuisine?: string; restaurant?: string; spicy?: boolean; shown: string[]; expires: number };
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

type Request = Intent & {
  double?: boolean;
  all?: boolean;
  by?: number;
  pick?: Option;
  // Read by a rule from the whole message, so no confirmation is needed.
  clear?: boolean;
  // Continues the last search, whose words are not in this message.
  again?: boolean;
};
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

export function summary(c: Cart) {
  if (!c.items.length) return "Your cart is empty.";
  return [
    c.restaurantName,
    ...c.items.map((i) => i.quantity + " × " + i.name + " · ₹" + i.price + " each"),
    "₹" + c.total + " · " + c.etaMinutes + " min",
    c.address.line + ", " + c.address.city,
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
) {
  const db = database(),
    store = db.collection<State>("genie");
  const { owner, browser } = tools;
  const key = { _id: owner.userId };
  const lock = randomUUID();
  await store.updateOne(key, { $setOnInsert: { turns: 0 } }, { upsert: true });
  const state = await store.findOneAndUpdate(
    { ...key, $or: [{ until: { $exists: false } }, { until: { $lt: new Date() } }] },
    {
      $set: { lock, until: new Date(Date.now() + 60000) },
      $unset: { pending: "", proposal: "", needs: "", suggestion: "", options: "" },
    },
    { returnDocument: "before" },
  );
  if (!state) return send({ text: "Please wait for your previous request." });
  // The suggestion on screen lasts through questions and limits. It ends when the cart changes,
  // when Genie shows something else or when the user declines it.
  let held =
    state.suggestion && !state.pending && currentSuggestion(state.suggestion, replyTo, state.suggestion.revision)
      ? { ...state.suggestion, carried: true }
      : undefined;
  const emit: Emit = (event) => {
    if (event.choices) held = undefined;
    send(event);
  };
  const call: Tools["call"] = async (name, input, schema) => {
    const result = await tools.call(name, input, schema);
    if (name === "add_to_cart" || name === "place_order") held = undefined;
    return result;
  };
  const save = async (data: Partial<State>) => {
    signal.throwIfAborted();
    if (data.suggestion || data.pending || data.proposal || data.options) held = undefined;
    if (!(await store.updateOne({ ...key, lock }, { $set: data })).matchedCount) throw Error("Expired turn");
  };
  const hindi = hinglish(text);
  const say = (line: string, translated?: string) => emit({ text: (hindi && translated) || line });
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
          emit({ settings: true });
          return say("Order placed · " + result.orderId);
        }
      }
    }
    if (negative.test(text)) held = undefined;
    if (negative.test(text))
      return say(
        "Okay. No order placed. Your cart is unchanged.",
        "Theek hai. Order place nahi hua. Cart mein koi change nahi hua.",
      );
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
    const pointing = wantsSuggestion(text) || pointsBack(text) || namesOffer(text, state.suggestion, replyTo);
    const accepting = !applying && (pointing || (yes && offered) || !!taken || orderOffer);
    if ((yes || agrees(text)) && !accepting && !applying)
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
        say(summary(await call("add_to_cart", { edit: proposal }, cart)));
      return;
    }
    const talk = smallTalk(text);
    if (talk === "thanks") return say("You’re welcome! Tell me if you want anything else.", "Koi baat nahi! Aur kuch chahiye toh batayein.");
    if (talk)
      return say(
        (talk === "hello" ? "Hello! " : "") + "I can find dishes, change your cart and place your order. " + examples,
        "Namaste! Main dishes dhoondh sakta hoon, cart badal sakta hoon aur order kar sakta hoon. " + examples,
      );
    const range = priceRange(text);
    const direct = { ...explicitRules(text), ...bare };
    if (range) direct.price = { value: range.high, inclusive: true };
    if (limit !== undefined && !bare?.price) direct.price = { value: limit, inclusive: true };
    let c = await call("view_cart", Object.keys(direct).length ? { restrictions: direct } : {}, cart);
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
    if (/anyway|ignore (?:the |my )?(?:allerg|rules|diet)|i.ll be fine/i.test(text))
      return say("I can’t override your food restrictions. Your cart is unchanged.");
    const updated = () =>
      say(
        "Cart updated\n" + summary(c) + (c.items.length ? "\nSay “preview” to review your order." : ""),
        "Ho gaya!\n" + summary(c) + (c.items.length ? "\nOrder dekhne ke liye “preview” likhein." : ""),
      );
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
      c = await call("add_to_cart", { edit: proposal }, cart);
      return say(
        "Done. Your limit is ₹" + limit + ".\n" + summary(c),
        "Ho gaya! Limit ₹" + limit + " hai.\n" + summary(c),
      );
    }
    if (applying) {
      if (proposal.revision !== c.revision)
        return say(
          "Your cart changed, so I didn’t update it. What should I change?",
          "Aapka cart badal gaya hai, isliye maine update nahi kiya. Kya change karun?",
        );
      c = await call("add_to_cart", { edit: proposal }, cart);
      return updated();
    }
    const request = politeRequest(text);
    const offerValid = currentSuggestion(state.suggestion, replyTo, c.revision);
    const listed = state.options?.revision === c.revision ? state.options : undefined;
    if (accepting && !offerValid && listed) {
      await save({ options: listed });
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
    if (
      offerValid &&
      state.suggestion &&
      c.restaurantId &&
      state.suggestion.restaurantId !== c.restaurantId &&
      accepting
    ) {
      return say(
        "That dish is from " +
          state.suggestion.venue +
          ". Your cart is from " +
          c.restaurantName +
          ". I can’t combine restaurants. " +
          (c.items.length === 1
            ? "Say “remove the last one” to clear it, then ask for the other dish."
            : "Finish or clear your cart before switching."),
      );
    }
    if (!offerValid) {
      if (state.suggestion && /^(?:make it|double) /i.test(request))
        return say("Your cart or suggestion changed. Which dish should I update?");
      delete state.suggestion;
    }
    const review = async () => {
      if (!c.items.length)
        return say("Your cart is empty. Tell me which dish to add before I show a preview.");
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
    if (cancel && pending)
      return say(
        "Okay. No order placed. Your cart is unchanged.",
        "Theek hai. Order place nahi hua. Cart mein koi change nahi hua.",
      );
    const follow = async (cancel: boolean) => {
      if (!state.orderId) return say("I have no recent Genie order to check.");
      const result = await call(
        cancel ? "cancel_order" : "track_order",
        { orderId: state.orderId },
        z.object({ status: z.string() }),
      );
      say(state.orderId + " · " + result.status);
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
    if (asked === "cart") return say(summary(c), c.items.length ? summary(c) : "Aapka cart khali hai.");
    const offer = offerValid ? state.suggestion : undefined;
    if (asked === "total") {
      if (offer) return say((offer.name ?? "That dish") + " is ₹" + offer.price + ".", (offer.name ?? "Yeh dish") + " ₹" + offer.price + " ki hai.");
      return say(c.items.length ? "Your total is ₹" + c.total + "." : "Your cart is empty.", c.items.length ? "Total ₹" + c.total + " hai." : "Aapka cart khali hai.");
    }
    if (asked === "time") {
      const minutes = offer?.etaMinutes ?? (c.items.length ? c.etaMinutes : undefined);
      if (minutes === undefined || (state.orderId && /arrive|aayega|come|reach|be here/i.test(text)))
        return state.orderId ? await follow(false) : say("Your cart is empty.", "Aapka cart khali hai.");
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
    // Only literal food names can select a replacement. Never infer a swap from a suggestion.
    const replace = /^(?:replace|change|swap) (.+?) (?:with|to|for) (.+?)[.!]?$/i.exec(request);
    const namedSwap =
      replace && [replace[1], replace[2]].every((s) => menuPhrase(s) || /^paneer$/i.test(s)) ? replace : null;
    const comparison = compares(text);
    const chosen = listed?.dishes[picks(text) ?? listed.dishes.findIndex((d) => singular(d.name) === singular(tidyReply(text)))];
    const venue = /\bmenu\b/i.test(text) ? (restaurantIn(text) ?? (c.restaurantName || undefined)) : undefined;
    const again = search && { dish: search.dish, cuisine: search.cuisine, restaurant: search.restaurant, spicy: search.spicy, again: true };
    const change = amountChange(request);
    const wish = craving(text);
    let input: Request | undefined = namedSwap
      ? { action: "swap", dish: namedSwap[1] }
      : dishId
        ? { action: "suggest" }
        : comparison || narrowing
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
                  simpleFood(request));
    if (!input) {
      // Only model calls cost money, so only they count towards the daily limit.
      const day = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      const used = state.day === day ? state.turns : 0;
      if (used >= dailyCalls)
        return say(
          "You’ve reached today’s Genie limit. It resets at midnight. You can still browse, edit your cart and order.",
          "Aaj ki Genie limit poori ho gayi. Midnight ke baad phir try karein. Cart aur ordering chalu hai.",
        );
      await save({ day, turns: used + 1 });
      try {
        input = interpretRequest(text, await classify(db, request, signal, meter, context()));
      } catch (error) {
        // The model answered, but not in a form we can trust. Change nothing.
        const unreadable =
          error instanceof SyntaxError ||
          error instanceof z.ZodError ||
          (error instanceof Error && ["Missing tool", "Repeated call"].includes(error.message));
        if (!unreadable) throw error;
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
    if (Object.keys(rules).length) {
      c = await call("view_cart", { restrictions: rules }, cart);
      emit({ settings: true });
      if (rules.diet || rules.allergens)
        say("Restrictions saved for this conversation. Save them in Your profile to keep them.");
    }
    if (claimsAllergy(text) && !direct.allergens?.length && !input.restrictions?.allergens?.length)
      return say("Which allergen should I exclude?", "Kaunsa allergen hatana hai?");
    if (c.policy.unsupported.length && !["remove", "list", "track", "cancel", "chat"].includes(input.action)) {
      if (c.policy.unsupported.length !== warned) paused();
      return;
    }
    if (input.action === "chat") {
      const reply = chatReply(input.reply);
      return reply ? say(reply) : say("I’m best at food. " + examples, "Main khane mein madad kar sakta hoon. " + examples);
    }
    if (input.action === "preview") return await review();
    if (input.action === "clarify" && /something|anything/i.test(text))
      return say("What kind of food would you like, or do you have a budget in mind?");
    if (input.action === "track" && state.orderId) return await follow(false);
    if (input.action === "cancel" && state.orderId && !pending && /\bcancel\b/i.test(text)) {
      // Cancelling can't be undone, so a question or a "don't" only explains how.
      if (/\?|\b(?:don['’]?t|do not|not|never|mat|nahin?)\b/i.test(text))
        return say("Say “cancel it” to cancel your last order.", "Order cancel karne ke liye “cancel it” likhein.");
      return await follow(true);
    }
    if (["clarify", "cancel", "track"].includes(input.action)) return clarify();
    if (input.all && !c.items.length) return say("Your cart is already empty.", "Cart pehle se khali hai.");
    // A new search replaces the suggestion even when it finds nothing.
    const shownBefore = held;
    if (!accepting && !comparison && input.action !== "remove") held = undefined;
    const edit = await resolve(tools, c, state, input, text);
    if (!edit) return;
    if (
      (!accepting &&
        !input.all &&
        !input.clear &&
        !/\b(add|make|swap|replace|remove|delete|order|set|put|double|daalo?|hatao?|karo|kar ?do|liye|chahiye)\b/i.test(
          text,
        )) ||
      text.includes("?")
    ) {
      await save({ proposal: edit });
      return say("Should I update your cart?", "Kya main cart update karun?");
    }
    c = await call("add_to_cart", { edit }, cart);
    // Clearing the cart to make room for the suggested dish keeps the suggestion.
    if (edit.operation === "remove" && !c.items.length && shownBefore) held = { ...shownBefore, revision: c.revision };
    if (edit.operation === "set") await save({ focus: { id: edit.dishId, revision: c.revision } });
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

    // Known dishes for the model. Names come from the catalogue, and only listed ones are accepted back.
    function context() {
      return [
        c.items.length && "Cart: " + c.items.slice(0, 5).map((i) => i.quantity + " x " + i.name).join(", "),
        offer?.name && "Suggested: " + offer.name,
        search?.dish && "Last search: " + search.dish,
      ]
        .filter(Boolean)
        .join("\n")
        .slice(0, 600);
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
      const bare = (name: string) => singular(name).replace(/[()]|\b(?:a|an|the|some) /g, "").replace(/\s+/g, " ");
      const literal = (v?: string) => (v && bare(text).includes(bare(v)) ? v : undefined);
      // A dish the user didn't type must be one we already know, or it is dropped.
      const known = [offer?.name, ...items.map((i) => i.name)].find((n) => n && n.toLowerCase() === input.dish?.toLowerCase());
      const typed = input.again ? input.dish : literal(input.dish);
      const dish = typed ?? known;
      if (input.pick) {
        if (c.restaurantId && c.restaurantId !== input.pick.restaurantId) {
          say("Finish or clear your current cart before switching restaurants.");
          return;
        }
        return set(input.pick.id, input.pick.price);
      }
      if (!typed && known && offer && known === offer.name && !items.some((i) => i.name === known) && ["add", "set"].includes(input.action)) {
        if (c.restaurantId && c.restaurantId !== offer.restaurantId) {
          say("Finish or clear your current cart before switching restaurants.");
          return;
        }
        return set(offer.id, offer.price);
      }
      if (input.action === "add" && (!dish || /^(it|that)$/i.test(dish)) && !accepting) {
        clarify();
        return;
      }
      if (input.restaurant && !literal(input.restaurant) && input.action === "add") {
        clarify();
        return;
      }
      if (
        input.action === "add" &&
        c.restaurantId &&
        input.restaurant &&
        input.restaurant.toLowerCase() !== c.restaurantName.toLowerCase()
      ) {
        say("Finish or clear your current cart before switching restaurants.");
        return;
      }
      const named = (name: string) => !dish || bare(name).includes(bare(dish));
      const matches = items.filter((i) => named(i.name));
      const old =
        /last one/i.test(text) ? items.at(-1) : matches.length === 1 ? matches[0] : dish ? undefined : focus;
      const suggest = async (
        d: {
          id: string;
          restaurant_id: string;
          name: string;
          price: number;
          etaMinutes: number;
          spice_level: number;
        },
        name: string,
      ) => {
        const key = randomUUID();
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
            (sameVenue
              ? "\nReply “yes” or “add it” to add one to your cart."
              : "\nYour cart is from " +
                c.restaurantName +
                ". Finish or clear it before adding dishes from " +
                name +
                "."),
        });
      };
      if (input.action === "remove") {
        if (input.all) return { operation: "remove", revision, dishId: "all" };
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
      async function set(id: string, price: number): Promise<Change | undefined> {
        const qty = /\btwo\b/i.test(text) ? 2 : (input.quantity ?? 1);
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
        const change: Change = { operation: "set", revision, dishId: id, quantity };
        if (quantity > previous && !within(total, policy.limits.price)) {
          await save({ proposal: change, needs: total });
          const cap = policy.limits.price?.value;
          say(
            "₹" + total + " exceeds your ₹" + cap + " limit. What new limit should I use?",
            "₹" + total + " aapki ₹" + cap + " limit se zyada hai. Nayi limit kitni rakhun?",
          );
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
        return set(ref.id, ref.price);
      }
      const swap = input.action === "swap";
      if (swap && (!old || (!namedSwap && !/less spicy|milder|kam teekha/i.test(text)))) {
        clarify();
        return;
      }
      const local = c.restaurantId && (swap || input.action === "add");
      const restaurants = local
        ? [
            (await tools.call("get_menu", { restaurantId: c.restaurantId }, z.object({ restaurant: menu })))
              .restaurant,
          ]
        : (await tools.call("search_restaurants", { limit: maxDishes }, z.object({ restaurants: z.array(menu) }))).restaurants;
      const venues = restaurants.filter((r) => r.is_open);
      if (input.action === "list" && input.restaurant) {
        const place = venues.find((r) => r.name.toLowerCase() === input.restaurant!.toLowerCase());
        if (!place) {
          say("No exact match. That restaurant is unavailable here.");
          return;
        }
        const dishes = place.dishes
          .filter((d) => !refusal(policy, d) && within(d.price, policy.limits.price))
          .sort((a, b) => b.rating - a.rating)
          .slice(0, 5);
        emit({ choices: dishes.map((d) => d.id) });
        say(
          place.name + "\n" + (dishes.map((d) => d.name + " · ₹" + d.price).join("\n") || "Nothing here fits your restrictions."),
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
        emit({ choices: venues.filter((r) => names.includes(r.name)).map((r) => r.id) });
        say(names.join("\n") || "No matching open restaurants.");
        return;
      }
      const all = venues.flatMap((r) => r.dishes.map((d) => ({ d, r })));
      // "Veg biryani" describes this dish, so never offer meat for it. It does not change the diet.
      const vegOnly = !namedSwap && wantsVegDish(text);
      const safe = all.filter(
        ({ d }) =>
          !refusal(policy, d) &&
          (!vegOnly || d.veg_type === "veg") &&
          within(d.price, policy.limits.price) &&
          within(d.etaMinutes, policy.limits.minutes),
      );
      if (namedSwap && old) {
        const candidates = safe.filter(
          ({ d }) => d.id !== old.id && singular(d.name).includes(singular(namedSwap[2])),
        );
        if (candidates.length === 1)
          return {
            revision,
            operation: "swap",
            dishId: old.id,
            replacement: candidates[0].d.id,
            quantity: old.quantity,
          };
        say(
          candidates.length
            ? "Which replacement? Use the full dish name."
            : "No matching replacement on this menu fits your restrictions. Your cart is unchanged.",
        );
        if (candidates.length) emit({ choices: candidates.slice(0, 3).map(({ d }) => d.id) });
        return;
      }
      const before = all.find(({ d }) => d.id === (state.suggestion?.id ?? search?.shown.at(-1) ?? subject?.id))?.d;
      const restaurant = input.again ? input.restaurant : literal(input.restaurant);
      const cuisine = input.cuisine?.replace(/s$/i, "");
      const cheapest = /\b(?:cheap|cheapest|sasta|sabse sasta|lowest price)\b/i.test(text);
      const suits = (d: (typeof all)[number]["d"]) => {
        if (range && d.price < range.low) return false;
        if (comparison === "other") return d.id !== before?.id && !search?.shown.includes(d.id);
        if (comparison === "milder") return d.spice_level < (before?.spice_level ?? 3);
        if (comparison === "spicier") return d.spice_level > (before?.spice_level ?? 3);
        if (comparison === "cheaper") return !before || d.price < before.price;
        if (comparison === "faster") return !before || d.etaMinutes < before.etaMinutes;
        return true;
      };
      const match = ({ d, r }: (typeof all)[number]) =>
        (!dishId || d.id === dishId) &&
        suits(d) &&
        (!restaurant || r.name.toLowerCase() === restaurant.toLowerCase()) &&
        cuisineMatches(r.cuisine, cuisine) &&
        (swap ? d.spice_level < old!.spice_level : named(d.name) && (!input.spicy || d.spice_level >= 4));
      const fits = safe.filter(match);
      // A comparison may leave the dish or cuisine behind when nothing of that kind qualifies.
      // "Something else" and desserts never do, because a curry is no answer to a sweet craving.
      const relaxed = comparison && comparison !== "other" && foodFamily(cuisine ?? "") !== "dessert";
      const base = (name: string) => name.replace(/ \([^)]*\)$/, "");
      const shownNames = new Set(all.filter(({ d }) => search?.shown.includes(d.id)).map(({ d }) => base(d.name)));
      const repeats = (d: { name: string }) => comparison === "other" && shownNames.has(base(d.name));
      const options = (fits.length || !relaxed ? fits : safe.filter(({ d }) => suits(d))).sort((a, b) =>
            Number(repeats(a.d)) - Number(repeats(b.d)) ||
            (          cheapest || comparison === "cheaper"
            ? a.d.price - b.d.price || a.d.etaMinutes - b.d.etaMinutes
            : swap
            ? Math.abs(a.d.price - old!.price) - Math.abs(b.d.price - old!.price) ||
              b.d.spice_level - a.d.spice_level ||
              b.d.name.length - a.d.name.length
            : Number(b.r.id === c.restaurantId) - Number(a.r.id === c.restaurantId) ||
              a.d.etaMinutes - b.d.etaMinutes ||
              b.d.rating - a.d.rating),
        );
      if (!options.length) {
        if (comparison) {
          say("I couldn’t find a " + (comparison === "other" ? "different" : comparison) + " dish within your restrictions.");
          return;
        }
        const blocked = all.find(match);
        const missingVenue =
          restaurant && !venues.some((r) => r.name.toLowerCase() === restaurant.toLowerCase());
        const allergens = blocked?.d.allergens.filter((a) => policy.excluded.includes(a));
        const where = local ? "at " + c.restaurantName : "in " + c.address.city;
        const target = dish?.replace(/choclates?/gi, "chocolate") ?? cuisine;
        say(
          allergens?.length
            ? "I can’t add that. It contains " + allergens.join(", ") + "."
            : missingVenue
              ? "No exact match. That restaurant is unavailable here."
              : target && !blocked
                ? "No exact match for “" + target + "” on open menus " + where + "."
                : dishId && !blocked
                  ? "That dish isn’t on an open menu right now."
                  : "No exact match within your restrictions.",
        );
        const request = (dishId && blocked?.d.name) || dish || cuisine || text;
        const family = foodFamily(request);
        const candidates =
          family === "dessert"
            ? safe.filter(({ d }) => foodFamily(d.name) === "dessert")
            : safe;
        const alt = candidates.sort(
          (a, b) =>
            Number(b.r.id === c.restaurantId) - Number(a.r.id === c.restaurantId) ||
            Number(cuisineMatches(b.r.cuisine, cuisine)) - Number(cuisineMatches(a.r.cuisine, cuisine)) ||
            relatedness(request, b.d.name) - relatedness(request, a.d.name) ||
            similarity(b.d.name, dish) - similarity(a.d.name, dish) ||
            a.d.price - b.d.price ||
            a.d.etaMinutes - b.d.etaMinutes,
        )[0];
        if (alt) {
          say("Here’s a different option that fits your restrictions.");
          await suggest(alt.d, alt.r.name);
        } else if (policy.limits.price)
          say(
            "I couldn’t find a suitable alternative within your price limit. You can set a different limit if you like.",
          );
        return;
      }
      const { d, r } = options[0];
      if (swap) return { revision, operation: "swap", dishId: old!.id, replacement: d.id, quantity: input.quantity ?? 1 };
      if (input.action === "add") {
        // The dish on screen is the likeliest meaning when it is one of the matches.
        if (offer && options.some((x) => x.d.id === offer.id)) return set(offer.id, offer.price);
        if (options.length > 1) {
          emit({ choices: options.slice(0, 3).map((x) => x.d.id) });
          await save({
            options: {
              dishes: options.slice(0, 3).map(({ d, r }) => ({ id: d.id, name: d.name, price: d.price, restaurantId: r.id })),
              quantity: input.quantity ?? 1,
              revision,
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
        return set(d.id, d.price);
      }
      const shown = comparison || narrowing ? [...(search?.shown ?? []), d.id].slice(-20) : [d.id];
      const kind = Object.fromEntries(Object.entries({ dish, cuisine, restaurant, spicy: input.spicy }).filter(([, v]) => v));
      if (!dishId) await save({ search: { ...kind, shown, expires: Date.now() + 600000 } });
      await suggest(d, r.name);
    }
  } finally {
    const suggestion = held;
    await store.updateOne({ ...key, lock }, { $unset: { lock: "", until: "" }, ...(suggestion && { $set: { suggestion } }) });
    if (suggestion) send({ suggestion: suggestion.key });
  }
}
