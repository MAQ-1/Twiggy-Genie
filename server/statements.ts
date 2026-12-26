import "server-only";
import type { z } from "zod";
import { withoutDishNames, withoutRestaurants } from "./catalogue";
import type { restriction } from "./policy";
import { amount, measure, plain } from "./request";
import { latin } from "./script";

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
  return /\b(?:haan|nahi|nahin|mujhe|chahiye|karo|kar ?do|daal|daalo|dal do|hata|hatao|liye|kahan|theek|mera|meri|mere|bhai|kya|aur|wala|wali|dikhao|batao|khana|chalega|rehne|tak|hai|hain|hoon|hua|kuch|ek|khali|kam|kitna|kitni|khata|khati|khate|bhook|teekha|meetha|andar|jaldi|sab|isme|isko|yeh|anda|ande|doodh)\b/i.test(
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
const adjust = new RegExp(
  "^(?:please )?(?:raise|increase|change|set) (?:the |my )?(?:price |spending )?(?:limit|budget) (?:to|as) " + money + "[.!]?$",
  "i",
);
// A bare number is a new price limit only as the reply to Genie's own question.
export function newLimit(text: string, asked: boolean) {
  const said = plain(text.trim());
  const match = (asked ? answer : raise).exec(said) ?? adjust.exec(said);
  return match ? Number(match[1]) || undefined : undefined;
}
// Users may lift their own price and time limits in chat. Diets and allergens stay until the profile clears them.
const lift = new RegExp(
  "^(?:please )?(?:(?:remove|clear|forget|drop|delete|lift|reset|cancel) (?:about )?(?:the |my |any )?|no )" +
    "(?:(price|spending|budget|time|delivery) )?(?:limits?|cap|(budget))(?: please)?[.!]?$" +
    "|^(?:(price|budget|time) )?(?:limit|(budget)) (?:hata(?:o| ?do)|nahi chahiye)[.!]?$",
  "i",
);
export function liftsLimit(text: string): "price" | "minutes" | "all" | undefined {
  const match = lift.exec(text.trim());
  if (!match) return;
  const kind = match.slice(1).find(Boolean);
  return !kind ? "all" : /time|delivery/i.test(kind) ? "minutes" : "price";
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
    /\bnon[- ]?veg(?:etarian)?\b|\bnot (?:an? )?(?:pure )?(?:jain|eggetarian|vegan|veg(?:etarian)?)\b/gi,
    " ",
  );
}
export function statesVegan(text: string) {
  return !asksAbout(text) && /\bvegan\b/i.test(dietary(text));
}
const noMeat =
  /\b(?:no|nothing|avoid|without|(?:don['’]?t|do not|can['’]?t|cannot|never) (?:eat|have|want))\s+(?:any )?(?:meat|non[- ]?veg(?:etarian)?)\b|\b(?:meat|non[- ]?veg) (?:nahin?|mat)\b/i;

// "Is this vegetarian?" asks about a dish. It is not a statement about the user, unless they make one too.
export function asksAbout(text: string) {
  const said = text.trim().replace(/^(?:(?:ok(?:ay)?|so|and|wait|but|hey|hi)[, ]+)+/i, "");
  if (/\b(?:i|i['’]?m|mujhe|main|we|no|without|avoid|bina)\b|allerg|intoleran/i.test(said)) return false;
  return (
    /^(?:is|are|was|does|do|did|has|will)(?:n['’]?t)? (?:this|that|it|these|those|the|my)\b/i.test(said) ||
    /^(?:kya )?(?:isme(?:in)?|is me|yeh|ye)\b/i.test(said) ||
    (/^(?:is|are|does|do|has)\b/i.test(said) && withoutDishNames(said) !== said)
  );
}
export function mentionsDiet(text: string) {
  text = latin(text);
  return /\b(?:jain|eggetarian|veg(?:etarian|an)?|shakahari)\b/i.test(dietary(text));
}
export function wantsVegDish(text: string) {
  return /\bveg\b/i.test(text.replace(/\bnon[- ]?veg\b/gi, " "));
}

const allergens =
  "(?:peanuts?|tree[ -]nuts?|nuts?|soya|soy|gluten|dairy|milk|eggs?|shellfish|prawns?|shrimps?|and[ae]|doodh|dahi|m(?:u|oo)ng(?:f|ph)ali|jh(?:i|ee)nga)";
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

// Allergens a question mentions, ignoring dish names. "Does the paneer roll contain nuts?" asks about nuts.
export function allergenWords(text: string) {
  return withoutDishNames(text).match(new RegExp(`\\b${anyAllergen}\\b`, "gi")) ?? [];
}

// A model may return "peanuts fine" or "doodh nahi chalega" as an allergen. Keep only the known word.
// Anything else in the phrase stays, so an allergen Twiggy can't check still pauses ordering.
export function trimAllergen(name: string) {
  const words = allergenWords(name);
  const rest = name
    .replace(new RegExp(`\\b${anyAllergen}\\b`, "gi"), " ")
    .replace(/\b(?:fine|ok|okay|now|no|not|any|and|or|free|allerg(?:y|ies|ic)|products?|items?|aur|se|hai|nahin?|mat|chalega|chahiye|khat[aei]|khana|pasand)\b/gi, " ")
    .trim();
  return words.length && !rest ? words : [name];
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
  return /allerg|intoleran/i.test(allergyText(latin(text)));
}

// Whatever follows "allergic to", known or not, for when the model misses it or can't be reached.
export function namedAllergy(text: string) {
  text = latin(text);
  const match =
    /\ballerg(?:ic|y|ies)\s+to\s+(?:the |any |all )?([\p{L}][\p{L} -]{1,40}?)(?=\s*(?:[,.!?]|$|\b(?:and|but|so|please|or|what|show|add)\b))/iu.exec(allergyText(text)) ??
    /\b([\p{L}]{3,30})\s+(?:se|ki)\s+allerg/iu.exec(allergyText(text));
  const name = match?.[1].trim();
  return name && !/^(?:some|a few|few|many|several|certain|it|this|that|these|those|them|food|things?|kuch|kis|kya)\b/i.test(name) ? name : undefined;
}

export function statedAllergens(text: string) {
  text = latin(text);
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
  // "Main anda nahi khata", "doodh aur kaju nahi chalega".
  for (const [match] of source.matchAll(
    new RegExp(
      `\\b${anyAllergen}(?:\\s*(?:,|&|\\baur\\b|\\bya\\b|\\band\\b|\\bor\\b)\\s*${anyAllergen})*\\s+(?:nahin?|mat|na)\\s+` +
        "(?:kha|pee|pi|chal|chahiye|daal|dal|le)",
      "gi",
    ),
  ))
    all(anyAllergen, match);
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
  text = withoutRestaurants(latin(text));
  const asking = asksAbout(text);
  const vegan = statesVegan(text);
  const diets = asking ? "" : dietary(text);
  // Several diets together mean the strictest one.
  if (/\bjain\b/i.test(diets)) rules.diet = "jain";
  else if (vegan || (!asking && noMeat.test(text)) || /\b(?:veg(?:etarian)?|shakahari)\b/i.test(diets)) rules.diet = "veg";
  else if (/\beggetarian\b/i.test(diets)) rules.diet = "eggetarian";
  const excluded = asking ? [] : statedAllergens(text);
  // The closest the catalogue can check. Genie says what it can't.
  if (vegan) excluded.push(...["dairy", "egg"].filter((name) => !excluded.includes(name)));
  if (excluded.length) rules.allergens = excluded;
  for (const [, mode, prefix, value, suffix] of plain(text).matchAll(cap)) {
    const limit = measure(prefix, value, suffix);
    if (!limit.value || limit.unit === "other" || (limit.unit === "none" && /^(?:in|within)$/i.test(mode))) continue;
    rules[limit.unit === "minutes" ? "minutes" : "price"] = {
      value: limit.value,
      inclusive: !/under|below|less/i.test(mode),
    };
  }
  return rules;
}
