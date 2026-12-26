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
  /^(?:(?:actually|hmm+|u[hm]+|oh|wait|sorry|ok(?:ay)?)[,. ]+)*(?:no|nope|nah|no,? thanks|no,? thank you|nahi|nahin|rehne do|no,? rehne do|nahi,? rehne do)(?:[, ]+(?:actually|sorry))?[.!]?$/i;
// Ways to turn down a waiting preview without saying no. Elsewhere they are too vague to act on.
const backsOut = new RegExp(
  "^(?:(?:actually|hmm+|u[hm]+|oh|wait|sorry|ok(?:ay)?|no|nope|nah|nahin?)[,. ]+)*(?:never ?mind|nvm|not (?:now|yet|today)|maybe later|leave it|forget (?:it|about it)|stop|cancel(?: (?:it|this|that))?|" +
    `(?:please )?(?:don['’]?t|do not) (?:(?:place|confirm|order)(?: ${order})?|do (?:it|that))|(?:i(?:['’]ve)? )?changed my mind|(?:order )?mat kar(?:o|na)?)(?: please| now)?[.!]?$`,
  "i",
);
export function declines(text: string) {
  return negative.test(text.trim()) || backsOut.test(text.trim());
}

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

// "Swap one" moves one. Without a number, a swap moves every portion.
const swapped = new RegExp("\\b(?:swap|replace|change)\\s+(?:just |only )?" + number + "\\b", "i");
export function swapCount(text: string) {
  const found = swapped.exec(text)?.[1].toLowerCase();
  return found ? (counts[found] ?? Number(found)) : undefined;
}

// Dish names such as Veg Hakka Noodles are not statements about the user's diet.
function dietary(text: string) {
  return withoutDishNames(text).replace(
    /\bnon[- ]?veg(?:etarian)?s?\b|\bnot (?:an? )?(?:pure )?(?:jain|eggetarian|vegan|veg(?:etarian)?)\b/gi,
    " ",
  );
}
export function statesVegan(text: string) {
  return !asksAbout(text) && /\bvegans?\b/i.test(dietary(partialDiets(text).rest));
}

export type Share = { diet: "jain" | "vegan" | "veg" | "eggetarian"; count?: number };
const amongst = "(\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|some|a few|few|half|a couple)";
const among = "(\\d{1,2}|ek|do|teen|char|chaar|paanch|kuch)";
const heads = "(?:people|persons?|guests?|friends?|adults?|kids|children|pax|logo?n?)";
// "The two of us" and "all six" are everyone, not a part.
const notAll = "(?<!\\b(?:the|all|both|we|us|hum|sab)\\s+)\\b";
const follows = "(?:(?:strict(?:ly)?|pure|only)\\s+)?(jain|vegan|eggetarian|veg(?:etarian)?|shakahari)s?\\b";
// "2 vegetarian dishes" counts food, so nothing but the end of the phrase may follow.
const ends =
  "(?=\\s*(?:$|[,.;:!?&)+]|(?:and|aur|but|so|rest|others?|the|under|below|up ?to|max|budget|in|within|with|no|for|please|keep|everything|baaki|n)\\b))";
const shares = [
  new RegExp(`${notAll}${amongst}(?:\\s+of\\s+(?:us|them|my\\s+\\w+|the\\s+\\w+)|\\s+${heads})*\\s+(?:are|is|r|eats?)\\s+${follows}${ends}`, "gi"),
  new RegExp(`${notAll}${among}(?:\\s+${heads})?\\s+${follows}\\s+(?:hain?|he|khate|khaate)\\b`, "gi"),
  new RegExp(`${notAll}${amongst}(?:\\s+of\\s+(?:us|them))?(?:\\s+${heads})?\\s+${follows}(?:\\s+${heads})?${ends}`, "gi"),
  new RegExp(`${notAll}${amongst}(?:\\s+of\\s+(?:us|them)|\\s+${heads})*\\s+(?:do(?:es)?(?:\\s+not|n['’]?t)|never)\\s+eat\\s+(?:any\\s+)?(?:meat|non[- ]?veg(?:etarian)?)\\b`, "gi"),
];
const party = [
  new RegExp(`\\b${amongst}\\s+(?:of\\s+us|${heads})\\b`, "i"),
  new RegExp(`\\b${among}\\s+(?:logo?n?|dost)\\b`, "i"),
  /\b(?:feed|serve|party of|we are|we['’]re|hum)\s+(\d{1,2})\b(?!\s*(?:₹|rs|rupees?|min))/i,
];
// "Feed 6 people, 2 are vegetarian" gives two of them a diet, not the person typing.
// Without a sign that others are eating too, it stays a diet for everyone, which is the safe reading.
export function partialDiets(text: string): { shares: Share[]; rest: string } {
  const found: Share[] = [];
  let bare = false;
  const size = (word: string) => counts[word.toLowerCase()] ?? (word.toLowerCase() === "do" ? 2 : /^\d+$/.test(word) ? Number(word) : undefined);
  let rest = text;
  shares.forEach((rule, i) => {
    rest = rest.replace(rule, (whole: string, count: string, named: unknown) => {
      // The meat rule names no diet, so `named` is then the position of the match.
      const diet = (["jain", "vegan", "eggetarian"] as const).find((name) => name === String(named).toLowerCase()) ?? "veg";
      found.push({ diet, count: size(count) });
      // "2 vegetarians" or "4 people are vegetarian" may be the whole party.
      if (size(count) !== undefined && !/\bof\s+(?:us|them)\b/i.test(whole) && (i === 2 || new RegExp(`\\b${heads}\\b`, "i").test(whole))) bare = true;
      return " ";
    });
  });
  if (!found.length) return { shares: [], rest: text };
  const total = party.map((rule) => rule.exec(rest)?.[1]).filter(Boolean).map((n) => size(n!)).find((n) => n);
  const others = /\b(?:non[- ]?veg(?:etarian)?s?|(?:the )?(?:others?|rest)|baaki|everyone else)\b/i.test(rest);
  const sum = found.reduce((n, share) => n + (share.count ?? 1), 0);
  const everyone = total !== undefined ? sum >= total && new Set(found.map((f) => f.diet)).size === 1 : bare && !others && found.length === 1;
  return everyone || sum === 0 ? { shares: [], rest: text } : { shares: found, rest };
}
const noMeat =
  /\b(?:no|nothing|avoid|without|(?:don['’]?t|do not|can['’]?t|cannot|never) (?:eat|have|want))\s+(?:any )?(?:meat|non[- ]?veg(?:etarian)?)\b|\b(?:meat|non[- ]?veg) (?:nahin?|mat)\b/i;

// "Is this vegetarian?" asks about a dish. It is not a statement about the user, unless they make one too.
export function asksAbout(text: string) {
  const said = text.trim().replace(/^(?:(?:ok(?:ay)?|so|and|wait|but|hey|hi)[, ]+)+/i, "");
  if (/\b(?:i|i['’]?m|mujhe|main|we|no|without|avoid|bina)\b/i.test(said) || claimsAllergy(said)) return false;
  return (
    /^(?:is|are|was|does|do|did|has|will)(?:n['’]?t)? (?:this|that|it|these|those|the|my)\b/i.test(said) ||
    /^(?:kya )?(?:isme(?:in)?|is me|yeh|ye)\b/i.test(said) ||
    (/^(?:is|are|does|do|has)\b/i.test(said) && withoutDishNames(said) !== said)
  );
}
export function mentionsDiet(text: string) {
  text = partialDiets(latin(text)).rest;
  return /\b(?:jain|eggetarian|veg(?:etarian|an)?|shakahari)s?\b/i.test(dietary(text));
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
// What an avoidance phrase can name. "No paneer" is a preference, so foods stay out.
const avoidable = `(?:${allergens}|${others})`;

// Reactions said without the word allergy: "peanuts make me swell up", "doodh se dikkat hai".
const some = "(?:(?:the|any|all|some|raw|fresh|even|cow['’]?s?|plain)\\s+)*";
const oneFood = `${some}\\b${anyAllergen}\\b(?:\\s+(?:products?|items?|based food|oil|stuff)\\b)?`;
const foodList = `${oneFood}(?:(?:\\s*[,&/]\\s*(?:(?:and|or)\\s+)?|\\s+(?:and|or|aur|ya)\\s+)${oneFood})*`;
const eating = "(?:(?:eat(?:ing)?|ate|have|having|had|drink(?:ing)?|drank|consum(?:e|ing)|touch(?:ing)?|smell(?:ing)?)\\s+)";
const adverbs =
  "(?:\\s+(?:always|usually|often|sometimes|really|also|just|literally|can|could|will|would|might|may|probably|definitely|nearly|almost|is|are|have|has|seems? to|tends? to))*";
// These only describe a body reacting. The milder ones need a known food beside them.
const strong = "(?:swell(?:s|ing)?|hives|rash(?:es)?|itch(?:y|es|ing)?|anaphyla\\w+|(?:allergic )?reactions?|break(?:ing)? out)";
const mild =
  "(?:sick|ill|unwell|vomit(?:ing)?|throw(?:ing)? up|nause\\w+|bloat(?:ed|ing)?|(?:stomach ?|tummy ?)?(?:aches?|cramps)|diarrh?oea|migraines?|choke|faint|wheez\\w+)";
const trouble = "(?:trouble|problems?|issues?)";
const throat = "throat\\s+(?:clos(?:es?|ing)|swells?|itch(?:es)?|tightens?)";
const makes = (effect: string) =>
  `(?:ma(?:kes?|king|de)\\s+(?:me|my \\w+)(?:\\s+(?:feel|get|really|very|so|a bit|quite))*\\s+${effect}|` +
  `(?:g[ia]ves?|giving|caus(?:es?|ed|ing)|trigger(?:s|ed)?)\\s+me\\s+(?:(?:an?|some|bad|severe|mild|nasty|horrible|terrible|serious|really|skin)\\s+)*${effect})\\b`;
const harms =
  "(?:kill(?:s|ed)?\\s+me|(?:do|does)(?:\\s+not|n['’]?t)\\s+(?:agree|sit(?:\\s+well)?)\\s+with\\s+me|" +
  "(?:is|are)\\s+(?:an?\\s+)?(?:(?:big|real|serious|very|really)\\s+)*(?:problem|dangerous|poison(?:ous)?|deadly)\\s+(?:for|to)\\s+me|" +
  "(?:upsets?|irritates?)\\s+my\\s+\\w+|(?:sends?|sent|puts?)\\s+me\\s+(?:to|in)\\s+(?:the\\s+)?hospital)\\b";
const denied = "(?<!(?:n['’]?t|\\b(?:not|never|no|dont))\\s+(?:\\w+\\s+){0,2})";
const badly = "(?:(?:very|really|so|quite|badly|poorly|severely|strongly|terribly|bad)\\s+)*";
const reacts = `\\b${denied}(?:react(?:s|ed)?|reactions?)\\s+${badly}(?:to|from|with|after)\\s+`;
const reactions = [
  `${foodList}(?:\\s+(?:curry|biryani|rolls?|rice|masala|fry|sauce|dish(?:es)?))?${adverbs}\\s+(?:${makes(`(?:${strong}|${mild}|${trouble}|close)`)}|${harms})`,
  `${reacts}${eating}?${foodList}`,
  `(?:\\b(?:can|could|do|does)\\s*not|\\b(?:ca|could|do|does)n['’]?t|unable to|not able to|\\bnever)\\s+(?:(?:really|even|properly|seem to)\\s+)*(?:tolerate|digest|handle|process)\\s+${foodList}`,
  `\\bsensitiv(?:e|ity)\\s+to\\s+${foodList}`,
  `${foodList}\\s+sensitiv(?:e|ity)\\b`,
  `\\b${denied}(?:${strong}|${mild}|${throat})(?:\\s+\\w+){0,3}?\\s+(?:from|after|when|whenever|if|because of|due to)\\s+(?:(?:i|he|she|we|there (?:is|are))\\s+)?(?:(?:ever|even|accidentally|just)\\s+)?${eating}?${foodList}`,
  `\\b(?:when|whenever|if|after|every time)\\s+(?:(?:i|we|he|she|my \\w+)\\s+)?${eating}${foodList}[^.!?]{0,40}?\\b${denied}(?:${strong}|${mild}|${throat})\\b`,
  `${foodList}(?:\\s+(?:khane|khaane|peene))?\\s+(?:se|ke karan|ki wajah se)\\s+(?:(?:mujhe|mujhko|mereko|hume|thod[ia]|bahut|bohot|badi|kaafi|pet|skin|mein|me)\\s+)*` +
    "(?:problem|dikkat|takleef|taklif|pareshani|reaction|khujli|rash(?:es)?|ulti|sujan|soojan|dard)\\b(?!\\s+(?:nahin?|na|mat)\\b)",
  `${foodList}\\s+(?:(?:mujhe|mereko)\\s+)?(?:(?:suit|digest|hazam|hajam)\\s+nahin?|nahin?\\s+(?:suit|digest|hazam|hajam|pach\\w*)|pacht[aie]\\s+nahin?)\\b`,
].map((source) => new RegExp(source, "gi"));
// A complaint about an order also says "I have a problem with the egg fried rice", so this reads no dish names.
const troubled = new RegExp(
  `\\b(?:i|i['’]?ve|my \\w+|he|she)\\s+(?:have|has|had|got|gets?)\\s+(?:(?:an?|some|big|bad|serious|real)\\s+)*(?:${trouble}|difficulty)\\s+(?:with|digesting|tolerating|eating)\\s+${some}\\b${avoidable}\\b(?:\\s*(?:,|\\band\\b|\\bor\\b)\\s*${avoidable}\\b)*(?!\\s+(?!and\\b|or\\b|but\\b|so\\b|products?\\b)\\w)`,
  "gi",
);
const celiac = new RegExp(`${denied}\\bco?eliac\\b`, "i");
// A strong reaction to anything else, such as "kiwi gives me hives". The name may be a dish or only "it".
const unknown = new RegExp(`([\\p{L}]{2,}(?:\\s+[\\p{L}]{2,})?)${adverbs}\\s+${makes(strong)}`, "iu");
const nameless =
  /^(?:it|its|this|that|they|these|those|them|he|she|you|which|what|something|anything|everything|nothing|some|any|one|food|foods|things?|a|an|my|your|few|a few|many|several|certain|kuch|kis|kya|spicy|spice|oily|fried|heavy|not|dont|never)\b/i;

function sentences(text: string) {
  return text.split(/(?<=[!?]|(?<!\brs)\.)\s+/i);
}
// "Can eggs make me sick?" is a question, not something the user said about themselves.
function reacting(text: string) {
  return sentences(text.replace(/\b(peanut|almond|cashew|soya?)\s+(?:butter|milk|sauce)\b/gi, "$1")).filter(
    (s) => !(/^\W*(?:can|could|do|does|did|will|would|kya)\b[^]*\?/i.test(s) && !/\bi\b/i.test(s)),
  );
}
function reactionFoods(text: string) {
  const found = reacting(text).flatMap((said) => {
    const matches = [
      ...reactions.flatMap((rule) => said.match(rule) ?? []),
      ...(withoutDishNames(said).match(troubled) ?? []),
    ].flatMap((match) => match.match(new RegExp(`\\b${anyAllergen}\\b`, "gi")) ?? []);
    return celiac.test(said) ? [...matches, "gluten"] : matches;
  });
  // "Prawn curry gives me hives" names a dish, and the food is inside it.
  return found.length ? found : (strongReaction(text)?.match(new RegExp(`\\b${anyAllergen}\\b`, "gi")) ?? []);
}
// What a strong reaction was to, in the user's words. Empty when they only said "it".
function strongReaction(text: string) {
  for (const said of reacting(text)) {
    const subject = unknown.exec(said)?.[1];
    if (subject === undefined) continue;
    if (/\b(?:not|never|dont|doesnt)$/i.test(subject)) continue;
    const name = subject.replace(/^(?:(?:eating|drinking|having|the|and|but|because|since|when|as|even|raw|fresh|ki|ke)\s+)+/i, "");
    return nameless.test(name) || /\s(?:it|this|that|they|which)$/i.test(name) ? "" : name;
  }
}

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
        `(?:\\b(?:no|any|without)|(?:\\bnot|n['’]?t) have (?:an?|the)(?: ${anyAllergen})?)\\s+(?:(?:known|food|other|more)\\s+)*allerg(?:y|ies)\\b(?![^.!?]*\\b(?:except|but|other than|apart from|besides|only)\\b[^.!?]*\\b${anyAllergen}\\b)`,
        "gi",
      ),
      " ",
    )
    .replace(
      /(?:\bnot|n[’']t)\s+allergic\b(?:\s+to\b(?:(?!\b(?:but|and|though|however)\b)[^,.;!?])*)?/gi,
      " ",
    )
    .replace(new RegExp(`\\bnot\\s+(?:${anyAllergen}\\s+)?intoleran(?:t|ce)\\b`, "gi"), " ")
    .replace(/\ballergy\s+nahin?(?=\s+h(?:ai|e)\b|\s*(?:[.,!]|$))/gi, " ");
}
const saysAllergy = /allerg|intoleran/i;
export function claimsAllergy(text: string) {
  text = latin(text);
  return saysAllergy.test(allergyText(text)) || strongReaction(text) !== undefined || reactionFoods(text).length > 0 ||
    new RegExp(reacts + "[\\p{L}]", "iu").test(text);
}
// "What allergens do you check?" speaks of allergies without claiming one, so it must not hold up an order.
export function hasAllergy(text: string) {
  text = latin(text);
  return claimsAllergy(text) &&
    (!text.includes("?") || /\b(?:i|i['’]?m|i['’]?ve|my|me|we|our|mujhe|mujhko|mereko|main|hume|mer[aie])\b/i.test(text)) &&
    !/^\W*(?:what|which|do you|can you|show|list)\b[^.!?]*\ballergens?\b/i.test(text);
}
// "I might be allergic to nuts". Twiggy leaves the food out all the same, and asks.
const hedge =
  /\b(?:might|may ?be|may|perhaps|possibly|probably|could be|not (?:\w+ )?(?:sure|certain)|(?:not|don['’]?t|do not) (?:\w+ )?know|unsure|i (?:think|guess|suspect)|shayad|lagta hai|pata nahin?|ho sakta)\b/i;
const onlyHedge = /^(?:but )?(?:maybe|perhaps|possibly|probably|shayad|i (?:think|guess|suspect)|(?:i['’]?m )?not (?:\w+ )?(?:sure|certain))(?: though)?$/i;
export function unsureAllergy(text: string) {
  return sentences(latin(text)).some((said) => {
    const parts = said.split(/[,;.!?]|\bbut\b/).map((part) => part.trim()).filter(Boolean);
    const claimed = parts.filter(claimsAllergy);
    return claimed.some((part) => hedge.test(part)) || (claimed.length > 0 && parts.some((part) => onlyHedge.test(part)));
  });
}
// Takes back an allergy as a whole. "Not allergic to milk" says nothing about other foods.
export function deniesAllergy(text: string) {
  text = latin(text).trim();
  if (/\?/.test(text) || claimsAllergy(text)) return false;
  return (
    /(?:\b(?:no|without)|(?:\bnot|n['’]?t) have (?:an?|any))\s+(?:(?:known|food|other|more)\s+)*allerg(?:y|ies)\b(?!\s+to\b)/i.test(text) ||
    /(?:\bnot|n['’]t)\s+allergic\b(?:\s+to\s+any(?:thing|\s+food)\b|(?!\s+to\b))/i.test(text) ||
    /\bkoi allergy nahin?\b|^(?:mujhe )?allergy nahin?\b/i.test(text) ||
    /^(?:it was a |just a )?false alarm[.!]?$/i.test(text)
  );
}
// A short reply to "Which food?" and nothing else. "Paneer dish dikhao" is a search.
const answers = new RegExp(
  "^(?:(?:i think|i guess|it['’]?s|yes|yeah|haan|maybe|probably|possibly|mostly|shayad|just|only|also|and|to|like)[, ]+)*" +
    `(${foodList})(?:[, ]+(?:i think|i guess|maybe|probably|shayad|too|also|only|mostly|please|se|hai))*[.!]?$`,
  "i",
);
export function allergyAnswer(text: string): string[] | undefined {
  const match = answers.exec(latin(text).trim());
  return match ? match[1].match(new RegExp(`\\b${anyAllergen}\\b`, "gi"))!.map((name) => name.toLowerCase()) : undefined;
}

// Whatever follows "allergic to", known or not, for when the model misses it or can't be reached.
export function namedAllergy(text: string) {
  text = latin(text);
  const match =
    /\ballerg(?:ic|y|ies)\s+to\s+(?:the |any |all )?([\p{L}][\p{L} -]{1,40}?)(?=\s*(?:[,.!?]|$|\b(?:and|but|so|please|or|what|show|add)\b))/iu.exec(allergyText(text)) ??
    /\b([\p{L}]{3,30})\s+(?:se|ki)\s+allerg/iu.exec(allergyText(text)) ??
    new RegExp(reacts + "([\\p{L}][\\p{L} -]{1,40}?)(?=\\s*(?:[,.!?]|$|\\b(?:and|but|so|please|or|what|show|add)\\b))", "iu").exec(text);
  const name = match?.[1].trim() || strongReaction(text);
  return name && !nameless.test(name) ? name : undefined;
}

export function statedAllergens(text: string) {
  text = latin(text);
  const source = allergyText(text);
  const found: string[] = [];
  found.push(...reactionFoods(text));
  const all = (words: string, from = source) =>
    found.push(...(from.match(new RegExp(`\\b${words}\\b`, "gi")) ?? []));
  if (saysAllergy.test(source)) {
    all(avoidable);
    for (const [, rest] of source.matchAll(/\ballergic\s+to\s+(?=([^.!?]*))/gi))
      found.push(...listed(rest, anyAllergen));
    for (const [match] of source.matchAll(new RegExp(`\\b${anyAllergen}\\s+(?:allerg|intoleran)`, "gi")))
      all(anyAllergen, match);
  } else if (/\bavoid|\bmat (?:daal|dal)/i.test(source)) all(avoidable);
  for (const [, rest] of source.matchAll(
    /\b(?:no|without|bina|skip|free (?:of|from)|(?:can['’]?t|cannot|can not|don['’]?t|do not|never) (?:eat|have|drink))\s+(?=([^.!?]*))/gi,
  ))
    found.push(...listed(rest, avoidable));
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
    new RegExp(`\\b${avoidable}(?:\\s*(?:,|&|/|\\band\\b|\\bor\\b)\\s*${avoidable})*[\\s-]*free\\b`, "gi"),
  ))
    all(avoidable, match);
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
// "Don't go over 300", "300 se zyada nahi" and "300 including delivery" all mean up to 300. Delivery is free.
const over = new RegExp(
  "(?:\\b(?:not|never|no|nothing|cannot|without|dont|cant)|n['’]t)\\s+(?:[a-z]+\\s+){0,4}?(?:more than|over|above|beyond|exceed(?:ing)?|cross(?:ing)?)\\s*(?=" + amount + ")",
  "gi",
);
const sum = "((?:₹|\\brs\\.?|\\binr)?\\s*\\d+(?:\\.\\d+)?(?:\\s*(?:k|₹|/-|rs|inr|rupees?|rupaye|bucks|m(?:in(?:ute)?s?)?|hours?))?)";
const noMore = new RegExp(sum + "\\s+se\\s+(?:zyada|jyada|zyaada|upar)\\s+(?:k[aie]\\s+)?(?:nahin?|mat|na)\\b", "gi");
const allIn = new RegExp(
  "(?<!\\b(?:under|below|less than|within|up ?to|max(?:imum)?|at most)\\s*)(?<![\\d.₹]|\\brs\\.?\\s?)" + sum +
    ",?\\s+(?:(?:total|max|only)\\s+)?(?=all[ -]?in(?:clusive|cluded)?\\b(?!\\s*\\d)|(?:incl(?:uding|usive of|\\.)?|with)\\s+(?:the\\s+)?(?:free\\s+)?(?:delivery|tax(?:es)?|gst|everything)\\b|(?:delivery|tax(?:es)?|everything)\\s+included\\b)",
  "gi",
);
const fillers = "(?:(?:my|the|it|that|this|price|spending|time|delivery|limit|budget|cap|to|as|at|be|stay|go|only|from\\s+(?:under|below|up to|within)?\\s*₹?\\d+)\\s+)*";
const refusing = new RegExp(
  "(?:\\b(?:not|never|no longer|rather than|instead of|dont)|n['’]t)\\s+(?:(?:change|raise|increase|set|move|reset|update|bump|keep|make|switch|use|want|need|say|said|mean)\\s+)?" + fillers + "(?:from\\s+)?$",
  "i",
);
const refusedAfter = /^\s*(?:₹|\/-|rs\b\.?|inr\b|rupees?\b|rupaye\b|m(?:in(?:ute)?s?)?\b|hours?\b)?\s*(?:(?:nahin?|mat)\b|is (?:too|not)\b)/i;
const past = /\b(?:earlier|previously|last time|used to)\b/i;
const someoneElse =
  /\b(?:(?:my|his|her|their) \w+|he|she|they|someone|somebody)(?:['’]s)?\s+(?:budget|limit|cap|spent|spends|paid|pays|ordered)\b/i;
const asksLimit = /^(?:can|could|would|should) (?:this|that|it|these|those|they)\b(?!.*\bi\b)/i;

type Kind = "price" | "minutes";
// The limits a message sets, the ones it only mentions, and where it named two.
// "Under 300, not under 500" sets 300. "Is this under 500?" sets nothing. Of two limits the stricter one holds.
export function statedLimits(text: string) {
  const limits: Pick<z.infer<typeof restriction>, Kind> = {};
  const mentioned: { kind: Kind; value: number }[] = [];
  const conflicts = new Set<Kind>();
  const said = plain(withoutRestaurants(latin(text)))
    .replace(over, (match, prefix, value, suffix) => {
      const { unit } = measure(prefix, value, suffix);
      // "Can't eat more than 2 rotis" counts food, and "don't mind going over 300" is the opposite.
      return /\b(?:mind|care|problem)\b/i.test(match) || (unit === "none" && Number(value) < 50) ? match : " up to ";
    })
    .replace(noMore, " up to $1 ")
    .replace(allIn, " up to $1 ");
  for (const sentence of sentences(said)) {
    const asking = asksAbout(sentence) || asksLimit.test(sentence.trim());
    for (const match of sentence.matchAll(cap)) {
      const [whole, mode, prefix, value, suffix] = match;
      const limit = measure(prefix, value, suffix);
      if (!limit.value || limit.unit === "other" || (limit.unit === "none" && /^(?:in|within)$/i.test(mode))) continue;
      const kind = limit.unit === "minutes" ? "minutes" : "price";
      const before = sentence.slice(0, match.index),
        after = sentence.slice(match.index + whole.length);
      const clause = before.split(/[,;]|\b(?:but|now|so|and|or|lekin|par|ab)\b/i).at(-1)!;
      const quoted = (before.match(/["“”]/g)?.length ?? 0) % 2 === 1 && /[\p{L}]/u.test(before);
      if (asking || quoted || refusing.test(before) || refusedAfter.test(after) || past.test(clause) || someoneElse.test(clause)) {
        mentioned.push({ kind, value: limit.value });
        continue;
      }
      const next = { value: limit.value, inclusive: !/under|below|less/i.test(mode) };
      const now = limits[kind];
      if (now && (now.value !== next.value || now.inclusive !== next.inclusive)) conflicts.add(kind);
      if (!now || next.value < now.value || (next.value === now.value && !next.inclusive)) limits[kind] = next;
    }
  }
  return { limits, mentioned, conflicts: [...conflicts] };
}
export function explicitRules(text: string) {
  const rules: z.infer<typeof restriction> = {};
  text = withoutRestaurants(latin(text));
  const asking = asksAbout(text);
  const vegan = statesVegan(text);
  // What only some of a group eat is planned for, not kept as a rule. Allergies still count for everyone.
  const own = partialDiets(text).rest;
  const diets = asking ? "" : dietary(own);
  // Several diets together mean the strictest one.
  if (/\bjains?\b/i.test(diets)) rules.diet = "jain";
  else if (vegan || (!asking && noMeat.test(own)) || /\b(?:veg(?:etarian)?|shakahari)s?\b/i.test(diets)) rules.diet = "veg";
  else if (/\beggetarians?\b/i.test(diets)) rules.diet = "eggetarian";
  const excluded = asking ? [] : statedAllergens(text);
  // The closest the catalogue can check. Genie says what it can't.
  if (vegan) excluded.push(...["dairy", "egg"].filter((name) => !excluded.includes(name)));
  if (excluded.length) rules.allergens = excluded;
  return { ...rules, ...statedLimits(text).limits };
}
