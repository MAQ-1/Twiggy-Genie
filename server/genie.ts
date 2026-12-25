import "server-only";
import { z } from "zod";
import type { ObjectId } from "mongodb";
import { interpretRequest, cuisineMatches, similarity } from "./request";
import {
  currentSuggestion,
  foodFamily,
  relatedness,
  simpleFood,
  wantsPreview,
  wantsSuggestion,
  type Suggestion,
} from "./conversation";
import { randomUUID } from "node:crypto";
import { menuPhrase, singular } from "./catalogue";
import { database } from "./account-http";
import { cart, maxDishes, menu, placed, preview } from "./mcp";
import { classify, type Intent, type Meter } from "./intent";
import { normalize, refusal, within } from "./policy";
import type { Tools } from "./genie-tools";
import { maxQuantity, type edit } from "./cart";
import {
  affirmative,
  approves,
  claimsAllergy,
  explicitRules,
  hinglish,
  mentionsDiet,
  negative,
  newLimit,
  onlyNamesDish,
  removeCount,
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
};
const dailyCalls = 60;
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

export function followUp(text: string): (Intent & { double?: boolean }) | undefined {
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
  emit: Emit,
  signal: AbortSignal,
  meter?: Meter,
  replyTo?: string | null,
  dishId?: string,
) {
  const db = database(),
    store = db.collection<State>("genie");
  const { owner, call, browser } = tools;
  const key = { _id: owner.userId };
  const lock = randomUUID();
  await store.updateOne(key, { $setOnInsert: { turns: 0 } }, { upsert: true });
  const state = await store.findOneAndUpdate(
    { ...key, $or: [{ until: { $exists: false } }, { until: { $lt: new Date() } }] },
    {
      $set: { lock, until: new Date(Date.now() + 60000) },
      $unset: { pending: "", proposal: "", needs: "", suggestion: "" },
    },
    { returnDocument: "before" },
  );
  if (!state) return emit({ text: "Please wait for your previous request." });
  const save = async (data: Partial<State>) => {
    signal.throwIfAborted();
    if (!(await store.updateOne({ ...key, lock }, { $set: data })).matchedCount) throw Error("Expired turn");
  };
  let hindi = hinglish(text);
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
    if (negative.test(text))
      return say(
        "Okay. No order placed. Your cart is unchanged.",
        "Theek hai. Order place nahi hua. Cart mein koi change nahi hua.",
      );
    // An approval that names an order only ever leads to a preview when none is waiting.
    const ordering = approves(text) && /\b(?:order|place)\b/i.test(text);
    const yes = affirmative.test(text) || (approves(text) && !ordering);
    const { proposal, needs } = state;
    const limit = needs === undefined ? newLimit(text, false) : newLimit(text, true);
    if (yes && proposal && needs !== undefined) {
      await save({ proposal, needs });
      return say("What new limit should I use?", "Nayi limit kitni rakhun?");
    }
    const applying =
      !!proposal &&
      needs === undefined &&
      !pending &&
      (yes || wantsSuggestion(text) || /^(?:ok(?:ay)?|sure|please do)[.!]?$/i.test(text));
    const accepting =
      !applying &&
      (wantsSuggestion(text) || (yes && !!state.suggestion && !!replyTo && !pending && !confirmation));
    if (yes && !accepting && !applying)
      return say(
        "Nothing changed. Say “preview” for a fresh order preview, or tell me what to add.",
        "Kuch change nahi hua. Order dekhne ke liye “preview” likhein, ya batayein kya add karna hai.",
      );

    const direct = explicitRules(text);
    if (limit !== undefined) direct.price = { value: limit, inclusive: true };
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
    const warned = direct.allergens?.length ? c.policy.unsupported.length : 0;
    if (warned) paused();
    if (/anyway|ignore (?:the |my )?(?:allerg|rules|diet)|i.ll be fine/i.test(text))
      return say("I can’t override your food restrictions. Your cart is unchanged.");
    const updated = () =>
      say(
        "Cart updated\n" + summary(c) + (c.items.length ? "\nSay “preview” to review your order." : ""),
        "Ho gaya!\n" + summary(c) + (c.items.length ? "\nOrder dekhne ke liye “preview” likhein." : ""),
      );
    if (limit !== undefined) {
      if (!proposal || needs === undefined || proposal.revision !== c.revision)
        return say(
          "Your new limit is ₹" + limit + ". Your cart is unchanged.",
          "Nayi limit ₹" + limit + " hai. Cart mein koi change nahi hua.",
        );
      if (limit < needs) {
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
    if (accepting && !offerValid)
      return say("I don’t have a current suggestion for this cart. Which dish should I add?");
    if (
      offerValid &&
      state.suggestion &&
      c.restaurantId &&
      state.suggestion.restaurantId !== c.restaurantId &&
      (accepting || /^(?:make it|double) /i.test(request))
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
      ordering ||
      wantsPreview(text) ||
      /^(okay,? leave it\.? )?(order this|checkout|place (?:the |my )?order)[.!]?$/i.test(text)
    )
      return await review();
    const cancel = /^(?:please )?cancel (?:it|(?:my |the )?order)[.!]?$/i.test(text);
    if (
      cancel ||
      /\b(?:track|order status|where(?:['’]?s| is) (?:my |the )?(?:food|order|delivery)|(?:order|khana) kahan|kahan hai)\b/i.test(
        text,
      )
    ) {
      if (!state.orderId) return say("I have no recent Genie order to check.");
      const result = await call(
        cancel ? "cancel_order" : "track_order",
        { orderId: state.orderId },
        z.object({ status: z.string() }),
      );
      return say(state.orderId + " · " + result.status);
    }
    const clarify = () => say("Which dish do you mean?", "Kaunsi dish chahiye?");
    if (!c.items.length && !state.suggestion && /^make it (two|\d+)/i.test(request)) return clarify();
    // Only literal food names can select a replacement. Never infer a swap from a suggestion.
    const replace = /^replace (.+?) with (.+?)[.!]?$/i.exec(request);
    const namedSwap =
      replace && [replace[1], replace[2]].every((s) => menuPhrase(s) || /^paneer$/i.test(s)) ? replace : null;
    const milder = /^(?:suggest )?something (?:less spicy|milder)[.!]?$/i.test(text);
    let input: (Intent & { double?: boolean }) | undefined = namedSwap
      ? { action: "swap", dish: namedSwap[1] }
      : milder || dishId
        ? { action: "suggest" }
        : accepting
          ? { action: "add" }
          : (followUp(request) ?? simpleFood(request));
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
      input = interpretRequest(text, await classify(db, request, signal, meter));
      hindi ||= !!input.hinglish;
    }
    // Add what the model found to what the text rules found. Skip anything already in force.
    const rules = input.restrictions ?? {};
    if (rules.diet && (rules.diet === "nonveg" || !mentionsDiet(text) || c.policy.diets.includes(rules.diet)))
      delete rules.diet;
    const extra = (rules.allergens ?? []).filter((name) => {
      const { excluded, unsupported } = normalize([name]);
      return (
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
    if (c.policy.unsupported.length && !["remove", "list", "track", "cancel"].includes(input.action)) {
      if (c.policy.unsupported.length !== warned) paused();
      return;
    }
    if (input.action === "preview") return await review();
    if (input.action === "clarify" && /something|anything/i.test(text))
      return say("What kind of food would you like, or do you have a budget in mind?");
    if (["clarify", "cancel", "track"].includes(input.action)) return clarify();
    const change = await resolve(tools, c, state, input, text);
    if (!change) return;
    if (
      (!accepting &&
        !/\b(add|make|swap|replace|remove|delete|order|set|put|double|daalo?|hatao?|karo|kar ?do|liye|chahiye)\b/i.test(
          text,
        )) ||
      text.includes("?")
    ) {
      await save({ proposal: change });
      return say("Should I update your cart?", "Kya main cart update karun?");
    }
    c = await call("add_to_cart", { edit: change }, cart);
    if (input.checkout || /office ke liye/i.test(text)) {
      if (hindi) say("Cart taiyaar hai.");
      return await review();
    }
    updated();

    async function resolve(
      tools: Tools,
      c: Cart,
      state: State,
      input: Intent & { double?: boolean },
      text: string,
    ): Promise<Change | undefined> {
      const { revision, items, policy } = c;
      const literal = (v?: string) => (v && text.toLowerCase().includes(v.toLowerCase()) ? v : undefined);
      const dish = literal(input.dish);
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
      const named = (name: string) => !dish || singular(name).includes(singular(dish));
      const matches = items.filter((i) => named(i.name));
      const old = /last one/i.test(text) ? items.at(-1) : matches.length === 1 ? matches[0] : undefined;
      const qty = /\btwo\b/i.test(text) ? 2 : (input.quantity ?? 1);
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
            venue: name,
            restaurantId: d.restaurant_id,
            revision,
            price: d.price,
            key,
            expires: Date.now() + 600000,
          },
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
        if (!old) {
          clarify();
          return;
        }
        const fewer = old.quantity - (removeCount(text) ?? old.quantity);
        return fewer > 0
          ? { operation: "set", revision, dishId: old.id, quantity: fewer }
          : { operation: "remove", revision, dishId: old.id };
      }
      const set = async (id: string, price: number) => {
        const previous = items.find((i) => i.id === id)?.quantity ?? 0;
        const quantity = input.double
          ? 2 * (previous || 1)
          : input.action === "add" && !/make it/i.test(text)
            ? previous + qty
            : qty;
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
      };
      if (input.action === "set" || (input.action === "add" && !dish)) {
        const ref = !dish && state.suggestion?.revision === revision ? state.suggestion : old;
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
      const previousSpice =
        all.find(({ d }) => d.id === state.suggestion?.id)?.d.spice_level ?? old?.spice_level ?? 3;
      const restaurant = literal(input.restaurant);
      const cuisine = literal(input.cuisine?.replace(/s$/i, ""));
      const match = ({ d, r }: (typeof all)[number]) =>
        (!dishId || d.id === dishId) &&
        (!milder || d.spice_level < previousSpice) &&
        (!restaurant || r.name.toLowerCase() === restaurant.toLowerCase()) &&
        cuisineMatches(r.cuisine, cuisine) &&
        (swap ? d.spice_level < old!.spice_level : named(d.name) && (!input.spicy || d.spice_level >= 4));
      const options = safe
        .filter(match)
        .sort((a, b) =>
          swap
            ? Math.abs(a.d.price - old!.price) - Math.abs(b.d.price - old!.price) ||
              b.d.spice_level - a.d.spice_level ||
              b.d.name.length - a.d.name.length
            : Number(b.r.id === c.restaurantId) - Number(a.r.id === c.restaurantId) ||
              a.d.etaMinutes - b.d.etaMinutes ||
              b.d.rating - a.d.rating,
        );
      if (!options.length) {
        if (milder) {
          say("I couldn’t find a milder dish within your restrictions.");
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
          family === "dessert" && /choco?lates?|brownie/i.test(request)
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
      if (swap) return { revision, operation: "swap", dishId: old!.id, replacement: d.id, quantity: qty };
      if (input.action === "add") {
        if (options.length > 1) {
          emit({ choices: options.slice(0, 3).map((x) => x.d.id) });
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
      await suggest(d, r.name);
    }
  } finally {
    await store.updateOne({ ...key, lock }, { $unset: { lock: "", until: "" } });
  }
}
