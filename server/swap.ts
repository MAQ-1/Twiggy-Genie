import "server-only";
import { newCart } from "./new-cart";
import { picks, tidyReply } from "./replies";
import { swapCount } from "./statements";

// "Replace it with this" puts the dish on screen in place of one in the cart.
export type Swap = {
  // The cart dish in the user's words. Missing when they only said "it" or "my item".
  from?: string;
  quantity?: number;
  // The place of the new dish in the list Genie just showed.
  pick?: number;
  // They want something new, whatever is on screen.
  other?: boolean;
  // No new dish was mentioned, as in "swap it". The caller must know the cart dish before acting.
  bare?: boolean;
};

const noun = "(?:one|dish|item|option|suggestion|recommendation)";
const hinted = "(?:suggested|recommended|proposed|new|other)";
const offered =
  `(?:(?:this|that)(?: ${hinted})?(?: ${noun})?|it|(?:the|your) (?:${hinted} )?(?:suggestion|recommendation)|(?:the|your) ${hinted}(?: ${noun})?|suggested ${noun}|` +
  `(?:the )?(?:${noun}|what|dish) (?:that )?(?:you|u|genie)(?:['’]ve| have)? (?:just )?(?:suggested|recommended|showed|shown)(?: me)?)`;
const placed = `(?:the )?(?:first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th)(?: ${noun})?|option [1-5]`;
const another = `(?:something|anything) (?:else|different|new)|(?:another|a different) ${noun}`;
const verb = "(?:swap|replace|change|switch|exchange)";
const yeh = "(?:(?:yeh?|is|isko|ise|this|that)(?: wal[aei])?|(?:naya|nayi|suggested) ?(?:wal[aei]|dish|item)?)";
const karo = "(?:(?:add|swap|change|replace|badal|daal|dal|rakh|laga|kar)(?: ?(?:karo|kar ?do|do|dijiye|dena))?|daalo|badlo|rakho|karo)";

const exact = (source: string) => new RegExp(`^(?:${source})$`, "i");
const rules = [
  exact(`${verb} (?<from>.+?) (?:with|for|to|by) (?<to>${offered}|${placed}|${another})(?: instead)?`),
  exact(`(?:add|put|use|take|get|give me|i want|i['’]?ll (?:have|take)) (?<to>${offered}|${placed}) (?:instead of|in place of) (?<from>.+)`),
  exact(`(?<from>.+?) ?(?:ki|ke) (?:jagah|jageh|badle)(?: (?:pe|par|mein|me))? (?<to>${yeh}) ${karo}`),
  exact(`(?<from>.+?) ?ko (?<to>${yeh}) se ${karo}`),
  exact(`${verb} (?<from>.+)`),
];
const lead =
  /^(?:(?:hey|hi|genie|bhai|yaar|ok(?:ay)?|no|actually|please|pls|now|so|and|then|just|yes|yeah|sure|haan|(?:can|could|will|would) (?:you|we|i)|i (?:want|need) (?:you )?to|i['’]?d like (?:you )?to|let['’]?s)\b[\s,]*)+(?=\S)/i;
const refuses = /\b(?:don['’]?t|do not|not|never|mat|nahi[n]?|should i|if i|what if|kya main)\b/i;
// Things other than a dish that people also ask to change.
const settings = /\b(?:address|limits?|budget|diet|allerg\w*|restrictions?|profile|password|name|city|quantity|size|time|location|order|cart|basket|chat|theme|language)\b/i;
const generic = exact(
  `(?:(?:it|this|that|them|these|those|is|isko|iski|iske|us|usko|uski)|(?:(?:the|my|this|that|mera|meri|mere) )?(?:(?:current|existing|old|previous|only|added) )*(?:cart )?(?:item|dish|one|food|thing)s?)` +
    "(?: (?:i have|(?:that(?:['’]?s| is) )?(?:already )?(?:in|from) (?:my |the )?(?:cart|basket)))?",
);
const inCart = / (?:(?:that(?:['’]?s| is) )?(?:already )?(?:in|from) (?:my |the )?(?:cart|basket))$/i;
const counted = /^(?:just |only )?(?:\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten)\b(?: (?:x|of|portions? of|plates? of))?(?: |$)/i;

/** What a message asks to swap for the dish on screen. Nothing when it asks for anything more. */
export function swapRequest(text: string): Swap | undefined {
  const said = tidyReply(text).replace(/[?\s]+$/, "").replace(lead, "");
  // "Should I" and "don't" are not requests. The lead can hide them, so look at the whole message.
  if (refuses.test(text)) return;
  for (const [i, rule] of rules.entries()) {
    const found = rule.exec(said)?.groups;
    if (!found) continue;
    const bare = i === rules.length - 1;
    const named = found.from.replace(inCart, "").trim();
    // "Swap it for something milder" and "change it to 2" have their own rules.
    if (bare && (/\b(?:with|for|to|by|and|then)\b/i.test(named) || /^change (?:it|this|that|them)$/i.test(said))) return;
    if (settings.test(generic.test(found.from) ? "" : named)) return;
    // "Replace my old items with this" is about the whole cart. "My old item" is one dish.
    if (newCart(text) && !/\b(?:item|dish|one)\b/i.test(found.from)) return;
    const quantity = swapCount(said);
    const rest = quantity ? named.replace(counted, "").trim() : named;
    const from = !rest || generic.test(found.from) || generic.test(rest) ? undefined : rest.replace(/^(?:the|my|this|that) /i, "");
    const pick = found.to && picks(found.to);
    return {
      ...(from && { from }), ...(quantity && { quantity }), ...(typeof pick === "number" && { pick }),
      ...(found.to && exact(another).test(found.to) && { other: true }), ...(bare && { bare }),
    };
  }
}

const pointing = new RegExp(`\\b(?:with|for|to|by) (?:${offered})(?: instead)?$`, "i");
/** For a message the model read as a swap: true when its new dish is the one on screen. */
export function swapsForOffer(text: string) {
  return !text.includes("?") && !refuses.test(text) && pointing.test(tidyReply(text));
}
