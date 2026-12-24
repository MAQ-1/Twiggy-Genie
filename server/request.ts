import "server-only";
import { restaurant } from "./catalogue";
import type { Intent } from "./intent";

const cuisineNames = restaurant.shape.cuisine.options;
const vague =
  /^(?:(?:i want|suggest|recommend|get me|order)\s+)?(?:something|anything)(?:\s+(?:nice|good|tasty|delicious|yummy))?[.!?]*$/i;
const meal = /\b(?:breakfast|lunch|dinner|snack|meal|food|khana)\b/i;
const dietary = /\b(?:jain|veg(?:etarian)?|eggetarian|gluten[ -]free|dairy[ -]free|vegan)\b/i;
const edits = /\b(?:add|remove|swap|replace|delete|set|daal|hata|checkout|liye)\b/i;

export function interpretRequest(text: string, model: Intent): Intent {
  const input = { ...model };

  // Match numeric tokens, so a price like 350 cannot authorize a zero-minute limit.
  if (input.restrictions) {
    input.restrictions = { ...input.restrictions };
    const numbers = [...text.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
    for (const key of ["price", "minutes"] as const) {
      const limit = input.restrictions[key];
      if (limit && !numbers.includes(limit.value)) delete input.restrictions[key];
    }
  }
  if (vague.test(text.trim())) return { ...input, action: "clarify" };
  const cuisine = cuisineNames.find((name) =>
    new RegExp("\\b" + name.replace(/s$/, "") + "s?\\b", "i").test(text),
  );
  if (cuisine) input.cuisine = cuisine;
  if (edits.test(text) || ["track", "cancel", "preview", "remove", "set", "swap"].includes(input.action))
    return input;

  // A meal or a cuisine describes a search. It need not be a literal menu item.
  const browsing = /\b(?:places|restaurants|outlets|cafes)\b/i.test(text);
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
