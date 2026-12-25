import "server-only";
import type { z } from "zod";
import { withoutDishNames } from "./catalogue";
import type { restriction } from "./policy";
import { amount, measure, plain } from "./request";

// Deterministic readings of what a user typed. Consent and safety rules must not
// depend on a model, so each helper matches narrowly or fails towards safety.

const yes = "(?:yes|yeah|yep|ji haan|haan ji|haan|han)";
const order = "(?:it|this|(?:(?:the|my|this) )?order)";
export const affirmative = /^(yes|yeah|yep|haan|han|ji haan|haan ji|yes please)[.!]?$/i;
const approval = new RegExp(
  `^(?:${yes}(?:,? please)?|(?:(?:${yes}|ok(?:ay)?|theek hai)[,.!]? )?(?:please )?` +
    `(?:(?:i )?confirm(?:ed)?(?: ${order})?|go ahead(?:(?:,| and) (?:place|confirm) ${order})?|` +
    `place ${order}|order (?:it|this)|(?:order )?(?:place )?kar ?do)(?: please| now)?)[.!]?$`,
  "i",
);
// The whole message must approve. Questions, conditions and additions never do.
export function approves(text: string) {
  return approval.test(text.trim());
}
export const negative =
  /^(no|nope|no,? thanks|no,? thank you|nahi|nahin|rehne do|no,? rehne do|nahi,? rehne do)[.!]?$/i;

export function hinglish(text: string) {
  return /\b(?:haan|nahi|nahin|mujhe|chahiye|karo|kar ?do|daal|daalo|dal do|hata|hatao|liye|kahan|theek|mera|meri|mere|bhai|kya|aur|wala|wali|dikhao|batao|khana|chalega|rehne|tak)\b/i.test(
    text,
  );
}

const lead =
  "(?:(?:yes|yeah|yep|sure|ok(?:ay)?|fine|ji|haan|han|let'?s say|make it|set it to|(?:raise|increase|change) it to|use|up ?to|max(?:imum)?),? +)*";
const money = "(?:₹|rs\\.?|inr)? *(\\d+) *(?:rupees|rs\\.?|inr|/-)?";
const tail =
  "(?:[, ]+(?:is (?:fine|ok(?:ay)?|good)|works|max(?:imum)?|tak|theek hai|kar ?do|chalega|please))*";
const answer = new RegExp("^" + lead + money + tail + "[.!]?$", "i");
const raise = new RegExp(
  "^(?:(?:haan|yes),? *)?" + money + " *(?:tak(?: theek hai)?|max(?:imum)?)[.!]?$",
  "i",
);
// A bare number is a new price limit only as the reply to Genie's own question.
export function newLimit(text: string, asked: boolean) {
  const match = (asked ? answer : raise).exec(plain(text.trim()));
  return match ? Number(match[1]) : undefined;
}

const counts: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  ek: 1,
  teen: 3,
  char: 4,
  paanch: 5,
};
const number = "(" + Object.keys(counts).join("|") + "|[1-9]\\d?)";
const removal = [
  new RegExp("\\b(?:remove|delete|drop|take (?:off|out|away))\\s+(?:just |only )?" + number + "\\b", "i"),
  new RegExp("\\b" + number + "\\b[^.!?]*\\bhata", "i"),
];
export function removeCount(text: string) {
  const found = removal.map((r) => r.exec(text)?.[1].toLowerCase()).find(Boolean);
  return found ? (counts[found] ?? Number(found)) : undefined;
}

// Dish names such as Veg Hakka Noodles are not statements about the user's diet.
function dietary(text: string) {
  return withoutDishNames(text).replace(
    /\bnon[- ]?veg(?:etarian)?\b|\bnot (?:an? )?(?:pure )?(?:jain|eggetarian|veg(?:etarian)?)\b/gi,
    " ",
  );
}
export function mentionsDiet(text: string) {
  return /\b(?:jain|eggetarian|veg(?:etarian|an)?|shakahari)\b/i.test(dietary(text));
}
export function wantsVegDish(text: string) {
  return /\bveg\b/i.test(text.replace(/\bnon[- ]?veg\b/gi, " "));
}

const allergens =
  "(?:peanuts?|tree[ -]nuts?|nuts?|soya|soy|gluten|dairy|milk|eggs?|shellfish|prawns?|shrimps?)";
// Never part of a dish name, so safe to read anywhere in an allergy statement.
const others =
  "(?:groundnuts?|mungfali|cashews?|kaju|almonds?|badam|walnuts?|akhrot|pistachios?|pista|hazelnuts?|pecans?|sesame|mustard|wheat|maida|lactose)";
// Also food names. Read only directly after "allergic to".
const foods = "(?:paneer|cheese|ghee|butter|curd|tofu|soybeans?|fish|seafood|crabs?|lobsters?|mushrooms?)";
const anyAllergen = `(?:${allergens}|${others}|${foods})`;

function listed(rest: string, words: string) {
  const start = `^(?:(?:any|the|added|all|both) )*(${words})\\b`;
  const end =
    "(?=\\s*(?:$|(?:please|pls|in|under|below|for|with|at|from|that|which|max|within|up|today|but|so|either)\\b))";
  const found: string[] = [];
  for (const [i, part] of rest
    .split(/\s*(?:[,;&/]|\b(?:and|or|nor|aur|ya)\b)\s*/i)
    .filter(Boolean)
    .entries()) {
    const match = new RegExp(start + (i ? end : ""), "i").exec(part);
    if (match) found.push(match[1]);
    else if (part.split(/\s+/).length > 2) break;
  }
  return found;
}

// Drops "no allergies" and "not allergic to milk", unless an exception follows.
function allergyText(text: string) {
  return text
    .replace(
      new RegExp(
        `\\b(?:no|any|without)\\s+(?:(?:known|food|other|more)\\s+)*allerg(?:y|ies)\\b(?![^.!?]*\\b(?:except|but|other than|apart from|besides|only)\\b[^.!?]*\\b${anyAllergen}\\b)`,
        "gi",
      ),
      " ",
    )
    .replace(
      /(?:\bnot|n[’']t)\s+allergic\b(?:\s+to\b(?:(?!\b(?:but|and|though|however)\b)[^,.;!?])*)?/gi,
      " ",
    );
}
export function claimsAllergy(text: string) {
  return /allerg|intoleran/i.test(allergyText(text));
}

export function statedAllergens(text: string) {
  const source = allergyText(text);
  const found: string[] = [];
  const all = (words: string, from = source) =>
    found.push(...(from.match(new RegExp(`\\b${words}\\b`, "gi")) ?? []));
  if (claimsAllergy(text)) {
    all(`(?:${allergens}|${others})`);
    for (const [, rest] of source.matchAll(/\ballergic\s+to\s+(?=([^.!?]*))/gi))
      found.push(...listed(rest, anyAllergen));
    for (const [match] of source.matchAll(new RegExp(`\\b${anyAllergen}\\s+(?:allerg|intoleran)`, "gi")))
      all(anyAllergen, match);
  } else if (/\bavoid|\bmat (?:daal|dal)/i.test(source)) all(allergens);
  for (const [, rest] of source.matchAll(
    /\b(?:no|without|bina|skip|free (?:of|from)|(?:can['’]?t|cannot|don['’]?t) (?:eat|have))\s+(?=([^.!?]*))/gi,
  ))
    found.push(...listed(rest, allergens));
  for (const [match] of source.matchAll(
    new RegExp(`\\b${allergens}(?:\\s*(?:,|&|/|\\band\\b|\\bor\\b)\\s*${allergens})*[\\s-]*free\\b`, "gi"),
  ))
    all(allergens, match);
  return [...new Set(found.map((name) => name.toLowerCase()))];
}

// A model may read "egg" out of "Egg Biryani". Keep it if the user made any claim about it.
export function onlyNamesDish(allergen: string, text: string) {
  if (claimsAllergy(text) || /\bavoid|\bmat (?:daal|dal)|(?:can['’]?t|cannot|don['’]?t|never) /i.test(text))
    return false;
  const word = new RegExp("\\b" + allergen.replace(/s$/i, "").replace(/[^a-z]+/gi, ".") + "s?\\b", "i");
  return word.test(text) && !word.test(withoutDishNames(text));
}

const cap = new RegExp("\\b(under|below|less than|within|in|up ?to|max(?:imum)?|at most)\\s*" + amount, "gi");
export function explicitRules(text: string) {
  const rules: z.infer<typeof restriction> = {};
  const diets = dietary(text);
  // Several diets together mean the strictest one.
  if (/\bjain\b/i.test(diets)) rules.diet = "jain";
  else if (/\bveg(?:etarian)?\b/i.test(diets)) rules.diet = "veg";
  else if (/\beggetarian\b/i.test(diets)) rules.diet = "eggetarian";
  const excluded = statedAllergens(text);
  if (excluded.length) rules.allergens = excluded;
  for (const [, mode, prefix, value, suffix] of plain(text).matchAll(cap)) {
    const limit = measure(prefix, value, suffix);
    if (limit.unit === "other" || (limit.unit === "none" && /^(?:in|within)$/i.test(mode))) continue;
    rules[limit.unit === "minutes" ? "minutes" : "price"] = {
      value: limit.value,
      inclusive: !/under|below|less/i.test(mode),
    };
  }
  return rules;
}
