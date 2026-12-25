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
import { menuPhrase } from "./catalogue";
import { database } from "./account-http";
import { cart, menu, placed, preview } from "./mcp";
import { classify, type Intent, type Meter } from "./intent";
import { refusal, within, type restriction } from "./policy";
import type { Tools } from "./genie-tools";
import type { edit } from "./cart";

type Cart = z.infer<typeof cart>;
type Preview = z.infer<typeof preview>;
type Change = z.infer<typeof edit>;
type State = {
  _id: ObjectId;
  lock?: string;
  until?: Date;
  turns: number;
  orderId?: string;
  suggestion?: Suggestion;
  pending?: Preview;
  proposal?: Change;
};
type Emit = (event: {
  text?: string;
  suggestion?: string;
  confirmation?: string;
  settings?: boolean;
  review?: Preview;
  dishId?: string;
  choices?: string[];
}) => void;
export const affirmative = /^(yes|haan|han|ji haan|yes please)[.!]?$/i;
export function acceptsPreview(
  text: string,
  confirmation: string | undefined,
  pending: Pick<Preview, "confirmationId" | "expires">,
) {
  return (
    affirmative.test(text) &&
    confirmation === pending.confirmationId &&
    Date.parse(pending.expires) > Date.now()
  );
}
const negative = /^(no|nahi|nahin|rehne do|no,? rehne do)[.!]?$/i;
export function explicitRules(text: string) {
  const rules: z.infer<typeof restriction> = {};
  const diet = /\b(jain|eggetarian|veg(?:etarian)?)\b/i.exec(text)?.[1].toLowerCase();
  if (diet && !/non[- ]?veg/i.test(text))
    rules.diet = diet === "jain" ? "jain" : diet === "eggetarian" ? "eggetarian" : "veg";
  if (/allerg|avoid|without|no |free\b|mat daal/i.test(text)) {
    rules.allergens =
      text
        .toLowerCase()
        .match(/\b(?:peanuts?|tree nuts?|nuts?|soy|soya|gluten|dairy|milk|eggs?|shellfish|prawns?)\b/g) ?? [];
  }
  for (const [, mode, value, time] of text.matchAll(
    /\b(under|below|less than|within|in|up to|max|at most)\s*₹?(\d+(?:\.\d+)?)\s*(min(?:ute)?s?)?\b/gi,
  )) {
    if (!time && mode.toLowerCase() === "in") continue;
    rules[time ? "minutes" : "price"] = { value: Number(value), inclusive: !/under|below|less/i.test(mode) };
  }
  return rules;
}

export function followUp(text: string): Intent | undefined {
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
      $inc: { turns: 1 },
      $unset: { pending: "", proposal: "", suggestion: "" },
    },
    { returnDocument: "before" },
  );
  if (!state) return emit({ text: "Please wait for your previous request." });
  const save = async (data: Partial<State>) => {
    signal.throwIfAborted();
    if (!(await store.updateOne({ ...key, lock }, { $set: data })).matchedCount) throw Error("Expired turn");
  };
  const say = (line: string) => emit({ text: line });
  const show = async (p: Preview) => {
    await save({ pending: p });
    emit({
      text:
        summary(p) +
        "\n" +
        (p.stage === "second"
          ? "Above ₹2,000. Confirm again to place this order?"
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
    if (negative.test(text)) return say("Theek hai. No order placed. Your cart is unchanged.");
    const yes = affirmative.test(text);
    const accepting =
      wantsSuggestion(text) || (yes && !!state.suggestion && !!replyTo && !pending && !confirmation);
    if (yes && !accepting)
      return say("Nothing changed. Say “preview” for a fresh order preview, or tell me what to add.");

    const direct = explicitRules(text);
    let c = await call("view_cart", Object.keys(direct).length ? { restrictions: direct } : {}, cart);
    if (Object.keys(direct).length) emit({ settings: true });
    if (direct.diet || direct.allergens?.length)
      say("I’ll keep these restrictions. You can save them in Your profile.");
    if (/anyway|ignore (?:the |my )?(?:allerg|rules|diet)|i.ll be fine/i.test(text))
      return say("I can’t override your food restrictions. Your cart is unchanged.");
    const raise = /^(?:haan,?\s*|yes,?\s*)?₹?(\d+)\s*(?:tak(?: theek hai)?|rupees maximum)[.!]?$/i.exec(text);
    if (raise) {
      await browser({
        action: "limits",
        version: owner.version,
        limits: { ...c.policy.limits, price: { value: Number(raise[1]), inclusive: true } },
      });
      emit({ settings: true });
      if (!state.proposal || state.proposal.revision !== c.revision || !/^(haan|yes)/i.test(text))
        return say("Nayi limit ₹" + raise[1] + " hai. Cart mein koi change nahi hua.");
      c = await call("add_to_cart", { edit: state.proposal }, cart);
      return say("Ho gaya! Limit ₹" + raise[1] + " hai.\n" + summary(c));
    }
    const offerValid = currentSuggestion(state.suggestion, replyTo, c.revision);
    if (accepting && !offerValid)
      return say("I don’t have a current suggestion for this cart. Which dish should I add?");
    if (
      offerValid &&
      state.suggestion &&
      c.restaurantId &&
      state.suggestion.restaurantId !== c.restaurantId &&
      (accepting || /^make it /i.test(text))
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
      if (state.suggestion && /^make it /i.test(text))
        return say("Your cart or suggestion changed. Which dish should I update?");
      delete state.suggestion;
    }
    const review = async () => {
      if (!c.items.length)
        return say("Your cart is empty. Tell me which dish to add before I show a preview.");
      return show(await call("preview_order", { revision: c.revision }, preview));
    };
    if (
      wantsPreview(text) ||
      /^(okay,? leave it\.? )?(order this|checkout|place (?:the |my )?order)[.!]?$/i.test(text)
    )
      return await review();
    const cancel = /^(?:please )?cancel (?:it|(?:my |the )?order)[.!]?$/i.test(text);
    if (cancel || /\b(track|where is my food|order status|kahan hai)\b/i.test(text)) {
      if (!state.orderId) return say("I have no recent Genie order to check.");
      const result = await call(
        cancel ? "cancel_order" : "track_order",
        { orderId: state.orderId },
        z.object({ status: z.string() }),
      );
      return say(state.orderId + " · " + result.status);
    }
    const clarify = () => say("Which dish do you mean?");
    if (!c.items.length && !state.suggestion && /^make it (two|\d+)/i.test(text)) return clarify();
    if (state.turns >= 60) return say("Chat turn limit reached. Your cart is still available.");
    // Only literal food names can select a replacement. Never infer a swap from a suggestion.
    const replace = /^replace (.+?) with (.+?)[.!]?$/i.exec(text);
    const namedSwap =
      replace && [replace[1], replace[2]].every((s) => menuPhrase(s) || /^paneer$/i.test(s)) ? replace : null;
    const milder = /^(?:suggest )?something (?:less spicy|milder)[.!]?$/i.test(text);
    const input: Intent = namedSwap
      ? { action: "swap", dish: namedSwap[1] }
      : milder
        ? { action: "suggest" }
        : accepting
          ? { action: "add" }
          : (followUp(text) ??
            simpleFood(text) ??
            interpretRequest(text, await classify(db, text, signal, meter)));
    const rules = input.restrictions ?? {};
    if (rules.diet && !/veg|jain|eggetarian|shakahari/i.test(text)) delete rules.diet;
    if (!rules.allergens?.length) delete rules.allergens;
    for (const k of ["minutes", "price"] as const) if (direct[k]) delete rules[k];
    if (direct.diet) delete rules.diet;
    if (direct.allergens?.length) delete rules.allergens;
    if (Object.keys(rules).length) {
      c = await call("view_cart", { restrictions: rules }, cart);
      emit({ settings: true });
      if (rules.diet || rules.allergens)
        say("Restrictions saved for this conversation. Save them in Your profile to keep them.");
    }
    if (/allerg/i.test(text) && !direct.allergens?.length && !rules.allergens?.length)
      return say("Which allergen should I exclude?");
    if (input.action === "preview") return await review();
    if (input.action === "clarify" && /something|anything/i.test(text))
      return say("What kind of food would you like, or do you have a budget in mind?");
    if (["clarify", "cancel", "track"].includes(input.action)) return clarify();
    const change = await resolve(tools, c, state, input, text, say);
    if (!change) return;
    if (
      (!accepting &&
        !/\b(add|make|swap|replace|remove|delete|order|set|daal|hata|karo|liye|chahiye)\b/i.test(text)) ||
      text.includes("?")
    )
      return say("Should I update your cart?");
    c = await call("add_to_cart", { edit: change }, cart);
    if (input.checkout || /office ke liye/i.test(text)) {
      if (input.hinglish) say("Cart taiyaar hai.");
      return await review();
    }
    say(
      (input.hinglish ? "Ho gaya!\n" : "Cart updated\n") +
        summary(c) +
        (c.items.length ? "\nSay “preview” to review your order." : ""),
    );

    async function resolve(
      tools: Tools,
      c: Cart,
      state: State,
      input: Intent,
      text: string,
      say: (s: string) => void,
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
      const matches = items.filter((i) => !dish || i.name.toLowerCase().includes(dish.toLowerCase()));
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
        return { operation: "remove", revision, dishId: old.id };
      }
      const set = async (id: string, price: number) => {
        const previous = items.find((i) => i.id === id)?.quantity ?? 0;
        const quantity = input.action === "add" && !/make it/i.test(text) ? previous + qty : qty;
        const total = c.total + (quantity - previous) * price;
        const change: Change = { operation: "set", revision, dishId: id, quantity };
        if (!within(total, policy.limits.price)) {
          await save({ proposal: change });
          say(
            "₹" +
              total +
              " exceeds your ₹" +
              policy.limits.price?.value +
              " limit. What new limit should I use?",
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
        : (await tools.call("search_restaurants", {}, z.object({ restaurants: z.array(menu) }))).restaurants;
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
      const safe = all.filter(
        ({ d }) =>
          !refusal(policy, d) &&
          within(d.price, policy.limits.price) &&
          within(d.etaMinutes, policy.limits.minutes),
      );
      if (namedSwap && old) {
        const candidates = safe.filter(
          ({ d }) => d.id !== old.id && d.name.toLowerCase().includes(namedSwap[2].toLowerCase()),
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
        (!milder || d.spice_level < previousSpice) &&
        (!restaurant || r.name.toLowerCase() === restaurant.toLowerCase()) &&
        cuisineMatches(r.cuisine, cuisine) &&
        (swap
          ? d.spice_level < old!.spice_level
          : (!dish || d.name.toLowerCase().includes(dish.toLowerCase())) &&
            (!input.spicy || d.spice_level >= 4));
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
                : "No exact match within your restrictions.",
        );
        const request = dish || cuisine || text;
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
