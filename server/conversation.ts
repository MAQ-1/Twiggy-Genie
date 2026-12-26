import "server-only";
import { dishesIn, menuPhrase, restaurantIn, singular } from "./catalogue";

// Restrict mutations to complete, unambiguous replies. A question, negation,
// change of dish or extra condition must not silently accept an offer.
export function wantsSuggestion(text: string) {
  return /^(?:(?:yes|yeah|ok(?:ay)?|haan|please|then|just)[, ]+)*(?:add|put) (?:that|it|this)(?: one)?(?: (?:in|to|into) (?:my |the )?(?:cart|basket))?(?: (?:what(?:'s| is) available(?: here)?|please))?[.!]?$/i.test(
    text.trim(),
  );
}

export function wantsPreview(text: string) {
  return /^(?:please )?(?:(?:give|show|send)(?: me)? |(?:can|could) (?:i (?:get|have)|you (?:give|show) me) |get )?(?:(?:a|the|my) )?(?:fresh |new )?(?:order |cart )?(?:preview|preivew|preveiw)(?: first| please)?[.!?]?$/i.test(
    text.trim(),
  );
}

export type Suggestion = {
  id: string;
  name?: string;
  etaMinutes?: number;
  revision: number;
  price: number;
  venue: string;
  restaurantId: string;
  key: string;
  expires: number;
  // Set once another message has come between, so a bare "ok" may answer that instead.
  carried?: boolean;
  // The user asked to clear the cart for this dish, so accepting it replaces the cart.
  fresh?: boolean;
  // The dish in the cart this was compared with, for "add that one instead".
  over?: string;
};

export function currentSuggestion(
  s: Suggestion | undefined,
  replyTo: string | null | undefined,
  revision: number,
) {
  return (
    !!s &&
    !!s.key &&
    s.expires > Date.now() &&
    s.revision === revision &&
    (replyTo === undefined || replyTo === s.key)
  );
}

const sweets = /\b(?:choco?lates?|brownies?|custard|desserts?|sweets?|rasmalai|gulab jamun|chikki)\b/i;
const chocolate = /\bchoco?lates?\b/i;
export function foodFamily(text: string) {
  if (sweets.test(text)) return "dessert";
  if (/\b(?:biryanis?|rice|pulao|pilaf|khichdi)\b/i.test(text)) return "rice";
  if (/\b(?:rolls?|wraps?)\b/i.test(text)) return "roll";
}

export function relatedness(request: string, candidate: string) {
  const family = foodFamily(request);
  if (!family || family !== foodFamily(candidate)) return 0;
  if (chocolate.test(request) && chocolate.test(candidate)) return 3;
  if (/\bfruits?\b/i.test(request) && /\bfruit\b/i.test(candidate)) return 2;
  return 1;
}

// Things only the server may state: prices, dishes, food safety and what happened to a cart or order.
const claims = [
  // These rules read Latin letters, so a reply in any other script can't be checked.
  /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u,
  /\b(?:all set|arriv\w*|deliver(?:y|ing)|dispatch\w*|costs?|rupees?|rupay[ae]|bucks|percent|minutes?)\b/i,
  /[₹\d*#<>[\]]|https?:|www\./i,
  /\b(?:ordered|placed|added|removed|cancell?ed|confirmed|delivered|dispatched|swapped|updated|booked|refund\w*|discount\w*|coupons?|cashback|free delivery|on (?:its|the|your) way)\b/i,
  /\b(?:i|we)(?:['’]ll| will)(?: (?:just|also|now|gladly|happily|go ahead and))? (?:add|order|place|remove|cancel|swap|put|deliver)\b/i,
  /\b(?:i|we)(?:['’](?:m|re)| am| are)(?: \w+)? (?:adding|ordering|placing|removing|cancell?ing|swapping|putting|delivering)\b/i,
  /\b(?:adding|ordering|placing|removing|cancell?ing|swapping) (?:\w+ ){0,5}(?:to|from|in|for|your|it|that|this)\b/i,
  /\b(?:ho (?:ga(?:ya|yi)|chuk[ai])|(?:kar|daal|dal|hata|laga) ?(?:di(?:ya|yi|ye)|d(?:unga|ungi|eta|eti)))\b/i,
  /\b(?:safe|allerg\w*|contains?|halal|calories?|medicines?)\b/i,
];
const diets = "(?:jain|vegan|vegetarian|veg)";
const without =
  "(?:without|healthy|\\w+-free|(?:no|free (?:of|from)) (?:peanuts?|nuts?|dairy|milk|eggs?|gluten|soya?|shellfish)|(?:nut|dairy|egg|gluten|soy) free)";
const kinds = new RegExp(`\\b(?:${diets}|${without})\\b`, "i");
const wish = /\b(?:(?:do|would|did|are) you|you (?:want|like|prefer|mean)|(?:should|shall) i|chahiye|chahte|chahenge|pasand|prefer)\b/i;
// Words that turn a question into a statement about food, as in "It’s veg, do you want it?"
const states =
  /\b(?:is|are|was|were|has|have|had|comes?|made|found|picked|chose|chosen|serves?|offers?|sells?|guarantee\w*|promis\w*|only|always|here|hai|hain|hota|hoti|mila|mili)\b|['’](?:s|re|ve)\b/i;
const definite = new RegExp(`\\b(?:the|this|that|these|those|our|all|yeh|woh)\\s+(?:\\w+\\s+){0,2}?${kinds.source}`, "i");
// "Do you want it veg, or with no nuts?" asks what the user wants. Anything else that names a diet states a fact.
function asksWhatTheyEat(sentence: string) {
  const asked = wish.exec(sentence);
  if (!sentence.endsWith("?") || !asked || dishesIn(sentence).length) return false;
  if (new RegExp(`\\b${without}\\b`, "i").test(sentence.slice(0, asked.index))) return false;
  const rest = sentence.replace(/\b(?:are you|you are|you have|what is your|pasand hain?)\b|\b(?:you['’](?:re|ve)|i['’]ve|let['’]s|what['’]s your)\b/gi, " ");
  return !states.test(rest) && !definite.test(rest);
}
// The model may write the conversational part. Anything that sounds like a fact or an action is dropped.
// It may name a dish already on screen or in the cart, but nothing else on the menu.
export function chatReply(reply: string | undefined, known: string[] = []) {
  const text = reply?.replace(/\s+/g, " ").trim();
  if (!text || claims.some((rule) => rule.test(text)) || restaurantIn(text)) return;
  if (text.split(/(?<=[.!?])\s+/).some((sentence) => kinds.test(sentence) && !asksWhatTheyEat(sentence))) return;
  const named = dishesIn(text).map((name) => singular(name));
  if (named.some((name) => !known.some((other) => singular(other).startsWith(name)))) return;
  return text;
}

// Recognise simple food phrases, never edits containing extra restrictions.
export function simpleFood(text: string) {
  const phrase = text
    .trim()
    .replace(/[.!]$/, "")
    .replace(/^(?:please )?(?:add |get me |i want )?(?:some |a )?/i, "");
  if (
    chocolate.test(phrase) &&
    phrase.split(/\s+/).every((word) => /^(?:fruits?|nuts?|and|with|&|choco?lates?)$/i.test(word))
  )
    return { action: "suggest" as const, dish: phrase };
  if (menuPhrase(phrase) && (!/\badd\b/i.test(text) || /^biryani$/i.test(phrase)))
    return { action: "suggest" as const, dish: phrase };
}
