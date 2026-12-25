import "server-only";
import { menuPhrase } from "./catalogue";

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
