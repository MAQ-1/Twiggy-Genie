import "server-only";
import { dishesIn, restaurant, restaurantIn, withoutDishNames, withoutRestaurants } from "./catalogue";
import { maxQuantity } from "./cart";
import type { Intent } from "./intent";
import { latin } from "./script";
import { avoidsHeat, describesOnly, namesDiet, wantsSweet } from "./replies";

const cuisineNames = restaurant.shape.cuisine.options;
const vague =
  /^(?:(?:i want|suggest|recommend|get me|order)\s+)?(?:something|anything)(?:\s+(?:nice|good|tasty|delicious|yummy))?[.!?]*$/i;
const meal = /\b(?:breakfast|lunch|dinner|snack|meal|food|khana)\b/i;
const dietary = /\b(?:jain|veg(?:etarian)?|eggetarian|gluten[ -]free|dairy[ -]free|vegan)\b/i;
const asking =
  /^\s*(?:\d|one\b|two\b|three\b|ek\b|do\b|teen\b)|\b(?:add|order|get|give|want|need|put|take|have|go with|chahiye|liye|bhej|daalo?|dal|de ?do|lo|karo|kar ?do|kar ?dijiye)\b/i;
const edits = /\b(?:add|remove|swap|replace|delete|set|daal|hata|checkout|liye)\b/i;

// Write 1,500 as 1500 and hours as minutes, so one number pattern reads every limit.
export function plain(text: string) {
  return text
    .replace(/(\d),(?=(?:\d{2},)*\d{3}(?!\d))/g, "$1")
    .replace(/\bhalf (?:an )?hour\b/gi, "30 minutes")
    .replace(/\ban hour\b/gi, "60 minutes")
    .replace(
      /(\d+(?:\.\d+)?)\s*(?:h|hrs?|hours?)\s*(?:and\s*)?(\d+)\s*m(?:ins?|inutes?)?\b/gi,
      (_, hours, minutes) => Number(hours) * 60 + Number(minutes) + " minutes",
    );
}
// Look ahead at the unit without consuming it, so "350 in 30 min" still yields both limits.
export const amount = "(₹|\\brs\\.?|\\binr)?\\s*(\\d+(?:\\.\\d+)?)(?=\\s*(₹|/-|[a-z]+)?)";
export function measure(prefix: string | undefined, digits: string, suffix = "") {
  const value = Number(digits);
  if (/^k$/i.test(suffix)) return { unit: "price", value: value * 1000 } as const;
  if (prefix || /^(?:₹|\/-|rs|inr|rupees?|bucks)$/i.test(suffix)) return { unit: "price", value } as const;
  if (/^(?:m|mins?|minutes?)$/i.test(suffix)) return { unit: "minutes", value } as const;
  if (/^(?:h|hrs?|hours?)$/i.test(suffix)) return { unit: "minutes", value: value * 60 } as const;
  if (
    /^(?:kms?|kilomet(?:er|re)s?|met(?:er|re)s?|miles?|people|persons?|guests?|pax|friends|items?|dish(?:es)?|plates?|pieces?|pcs|servings?|portions?|stars?|spice|ratings?|days?|weeks?|am|pm|kgs?|gms?|g|ml)$/i.test(
      suffix,
    )
  )
    return { unit: "other", value } as const;
  return { unit: "none", value } as const;
}

// How many the user asked for, when that is more or fewer than anyone can order.
export function impossibleCount(text: string) {
  const count = /\b(?:add|order|get|make it|want|need)\s+(-?\d+)(?!\s*(?:₹|\/-|rs|inr|rupees?|m(?:in|\b)|%|\d))/i.exec(withoutRestaurants(text));
  const value = count ? Number(count[1]) : 1;
  return value < 0 || value > maxQuantity ? value : undefined;
}

// `earlier` is what the user said before, so a follow-up can keep the cuisine they already chose.
export function interpretRequest(text: string, model: Intent, earlier = ""): Intent & { lean?: string; mild?: boolean } {
  const input: Intent & { lean?: string; mild?: boolean } = { ...model };
  // The text decides which restaurant, how many dishes and which verb. Models drop or invent these.
  input.restaurant = restaurantIn(text) ?? model.restaurant;
  text = withoutRestaurants(text);
  const named = dishesIn(text);
  if (input.action === "add" && named.length > 1) input.dish = named[0];
  const removal = /^(?:cart se )?(?:(?:ek|do|teen|\d+) )?(.+?) hata(?:o| ?do)[.!]?$/i.exec(text.trim());
  if (removal && !/^(?:ek|isko|ise|yeh|ye|last(?: wala)?|limit|budget)$/i.test(removal[1]))
    return { action: "remove", dish: removal[1] };
  if (/^(?:please )?(?:don['’]?t|do not|never) (?:add|remove|delete|clear|cancel|order)\b/i.test(text))
    input.action = "clarify";
  else if (["add", "set"].includes(input.action) && /\b(?:remove|delete|hata(?:o| ?do)?)\b/i.test(text) && !/\badd\b/i.test(text))
    input.action = "remove";
  else if (input.action === "add" && /^(?:please )?make (?:the |my )?(?!it\b)/i.test(text)) input.action = "set";
  // "Add dosa" is an instruction, even if the model reads it as a wish. Several matches still lead to a question.
  else if (input.action === "suggest" && input.dish && !describesOnly(input.dish) && /^(?:please )?add\b(?!.*\?)/i.test(text)) input.action = "add";
  else if (["suggest", "clarify"].includes(input.action) && /^(?:please )?(?:remove|delete)\b(?!.*\?)/i.test(text)) input.action = "remove";
  // Naming a dish without asking for it is a search. "Preview" plus a dish means the dish.
  if (input.action === "add" && !asking.test(text)) input.action = "suggest";
  if (input.action === "preview" && /\b(?:something|anything|kuch)\b/i.test(text)) input.action = "suggest";
  if (input.action === "preview" && input.dish && !/\b(?:preview|check ?out|order|bill)\b/i.test(text)) input.action = "add";
  if (avoidsHeat(text, model.spicy)) {
    delete input.spicy;
    input.mild = true;
  } else if (/\b(?:spicy|teekha|tikha)\b/i.test(text)) input.spicy = true;
  if (input.checkout && !/\b(?:check ?out|order|place|liye)\b/i.test(text)) delete input.checkout;

  // Match numeric tokens, so a price like 350 cannot authorize a zero-minute limit.
  if (input.restrictions) {
    input.restrictions = { ...input.restrictions };
    // A distance or head count is never a limit, whichever field the model chose.
    const numbers = [...plain(latin(text)).matchAll(new RegExp(amount, "gi"))].map((m) => measure(m[1], m[2], m[3]));
    for (const key of ["price", "minutes"] as const) {
      const limit = input.restrictions[key];
      if (limit && (!limit.value || !numbers.some((n) => (n.unit === key || n.unit === "none") && n.value === limit.value)))
        delete input.restrictions[key];
    }
  }
  // The text rules keep the diet itself, so all that is left of "Jain food" is an open request.
  if (["add", "suggest", "list", "clarify", "preview", "plan"].includes(input.action)) {
    if (input.cuisine && namesDiet(input.cuisine)) delete input.cuisine;
    if (input.dish && namesDiet(input.dish)) {
      delete input.dish;
      if (input.action === "add") input.action = "suggest";
    }
  }
  if (vague.test(text.trim())) return { ...input, action: "clarify" };
  // These point at the conversation, not at new food.
  if (["recall", "compare", "explain", "plan"].includes(input.action)) return input;
  if (input.action === "show") return input.refs || !input.dish ? input : { ...input, action: "suggest" };
  // A dish or an edit is never small talk, so ask instead of chatting past it.
  if (input.action === "chat") return named.length || edits.test(text) ? { ...input, action: "clarify" } : input;
  // Biryani is a dish as well as a cuisine. "Forget biryani, I'd like noodles" is about noodles.
  const cuisine = cuisineNames.find(
    (name) =>
      new RegExp("\\b" + name.replace(/s$/, "") + "s?\\b", "i").test(text) &&
      !(name === "Biryani" && input.dish && !/biryani/i.test(input.dish)),
  );
  const sweet = wantsSweet(withoutDishNames(text));
  if (input.dish && describesOnly(input.dish)) delete input.dish;
  if (cuisine || sweet) input.cuisine = cuisine ?? "Desserts";
  else if (!input.cuisine || !(text + " " + earlier).toLowerCase().includes(input.cuisine.toLowerCase().replace(/s$/, ""))) {
    // A cuisine the model chose to suit a mood is only a preference. It must not rule anything out.
    if (input.action === "suggest" && !input.dish) input.lean = cuisineNames.find((name) => name === input.cuisine);
    delete input.cuisine;
  }
  // "Dessert places" asks for restaurants. "Something sweet" asks for a dish.
  const browsing = /\b(?:places?|restaurants?|outlets?|cafes?|where|kahan|kahaan|jagah)\b/i.test(text);
  // A list is of restaurants. A named dish without any mention of places is a search for the dish.
  if (input.action === "list" && input.dish && !browsing) input.action = "suggest";
  if (sweet && !browsing && !input.dish && ["add", "clarify", "list", "preview", "set"].includes(input.action))
    return { ...input, action: "suggest" };
  if (edits.test(text) || ["track", "cancel", "preview", "remove", "set", "swap"].includes(input.action))
    return input;

  // A meal or a cuisine describes a search. It need not be a literal menu item.
  if (browsing && cuisine) return { ...input, action: "list" };
  const specificMeal = meal.test(text) && dietary.test(text);
  if (specificMeal || cuisine) {
    input.action = "suggest";
    if (
      input.dish &&
      (/^(?:a |an )?(?:(?:light|veg|vegetarian|jain|healthy|gluten[ -]free|dairy[ -]free) )*(?:breakfast|lunch|dinner|meal|snack|food|khana)$/i.test(
        input.dish,
      ) ||
        (cuisine &&
          input.dish
            .toLowerCase()
            .replace(/^(a|an) /, "")
            .replace(/ food$/, "")
            .replace(/s$/, "") === cuisine.toLowerCase().replace(/s$/, "")))
    )
      delete input.dish;
  }
  // Keep named varieties distinct even when the classifier returns only the cuisine.
  const variety = /\b(chicken|paneer|egg|mutton|veg(?: dum)?) biryanis?\b/i.exec(text);
  if (variety) {
    input.dish = variety[0].replace(/s$/i, "");
    input.action = "suggest";
  }
  return input;
}

export function cuisineMatches(name: string, requested?: string) {
  return !requested || name.toLowerCase().replace(/s$/, "") === requested.toLowerCase().replace(/s$/, "");
}

export function similarity(name: string, requested?: string) {
  const words = name.toLowerCase().split(/\W+/);
  return (
    requested
      ?.toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 2 && words.includes(w)).length ?? 0
  );
}
