import "server-only";
import { tidyReply } from "./replies";

// "Remove the previous order and add this one" is one request: swap the unplaced cart for a new dish.
// Placed orders are never touched, whatever the user calls them.
const age = "(?:previous|prev|old|older|earlier|existing|current|last|other)";
const own = "(?:(?:all|of|my|the|these|those|this|that|whole|entire|full) )*";
const cart = "(?:cart|basket)";
const many = "(?:items|dishes|things|stuff|food|ones)";
// One dish needs a word such as "old", because "remove the dosa and add idli" is an edit, not a new cart.
const things =
  `(?:everything(?: else)?|all|the rest|what(?:['’]?s| is) (?:already )?(?:there|in (?:my |the )?${cart})|` +
  `${own}(?:${age} )?${cart}(?:['’]?s)?(?: ${many})?|${own}(?:${age} (?:${cart} |order )?)?${many}|` +
  `${own}(?:previous|prev|old|older|earlier|existing|current) (?:order|item|dish|one)s?(?: ${many})?|${own}last orders?)` +
  `(?: (?:from|in|out of|on) ${own}(?:${cart}|order))?`;
const clear =
  "(?:remove|delete|clear(?: out)?|empty|discard|drop|ditch|scrap|dump|cancel|forget|get rid of|throw (?:out|away)|take out)";
const join = "(?:[\\s,.;&+]|\\b(?:and|then|also|plus|aur|or|phir|fir)\\b)+";
const adding = "(?:(?:please|just|now|instead) )*(?:add|put|get|order|give|bring|take|i want|i need|i['’]?d like|i['’]?ll (?:have|take))\\b";

const purana =
  "(?:(?:mera|meri|mere|jo|wo|woh|vo) )*(?:(?:purana|purani|purane|pehle|pahle|pichh?l[aei]|old|previous)(?:[ -]?wal[aei])?(?: (?:order|cart|basket|samaa?n|items?|khana|dish(?:es)?|sab(?: ?kuch)?))*|" +
  "(?:sab(?: ?kuch)?|saar[aei]|sar[aei]|poora|pura)(?: (?:cart|order|items?|samaa?n|khana))?|cart|basket)(?: (?:ko|se|ka|ke|mein se|me se|sab(?: ?kuch)?))*";
const hata =
  "(?:hata(?:o|a)?|hatake|hatakar|nika+l(?:o|ke|kar)?|khaa?li|saaf|clear|empty|remove|delete|cancel|replace)(?: ?(?:karke|kar|karo|ke|do|de|dijiye|dena|dein))*";
const daalo = "(?:add|da+l(?:o|na|do|dijiye)?|rakh(?:o|na)?|order|manga(?:o|wao)?|mangwa(?:o|do)?|lao|la|de ?do|chahiye|kar ?do|karo)";

const start = "(?:^|.*[,.;!] ?|.*\\b(?:so|and|but|aur) )";
const same = (rest: string) => rest;
const add = (rest: string) => "add " + rest;
const rules = ([
  [`(?:replace|swap|change|switch) ${things} (?:with|for|to|by) (.+)`, add],
  [`${clear} ${things}${join}(?:replace (?:it|them) with|start(?: again| over| fresh)? with) (.+)`, add],
  [`${clear} ${things}${join}(${adding} .+)`, same],
  [`(?:start (?:over|again|fresh)|(?:start |make )?(?:a )?(?:new|fresh) ${cart}) with (.+)`, add],
  [`(${adding} .+?)${join}${clear} ${things}`, same],
  [`(${adding} .+?) instead of ${things}`, same],
  [`${purana} ${hata}${join}(.+\\b${daalo}(?: (?:do|karo|kar ?do|dijiye|dena))*)`, same],
  [`${purana} ${hata}${join}(${adding} .+)`, same],
  [`(.+\\b${daalo}(?: (?:do|karo|kar ?do))*)${join}${purana} ${hata}`, same],
] as [string, typeof same][]).map(([source, rewrite]) => ({ rule: new RegExp(`^(${start}?)${source}$`, "i"), rewrite }));

const refuses = /\b(?:don['’]?t|do not|not|never|mat|nahi[n]?|should i|if i|what if|kya main)\b/i;
const polite = /^(?:[\s,.!]|\b(?:hey|hi|hello|genie|bhai|yaar|ok(?:ay)?|no|actually|please|pls|now|so|and|then|just|yes|haan|acha|achha|(?:can|could|will|would) you|i (?:want|need) (?:you )?to|i['’]?d like (?:you )?to|let['’]?s)\b)*$/i;

/** What to add once the cart is cleared, in the user's words. Nothing when they didn't ask for both. */
export function newCart(text: string): string | undefined {
  const said = tidyReply(text)
    .replace(/\?+$/, "")
    .replace(/^(?:(?:hey|hi|hello|genie|bhai|yaar|ok(?:ay)?|no|actually|please|pls|now|so|and|just|yes|haan|(?:can|could|will|would) you|i (?:want|need) (?:you )?to|i['’]?d like (?:you )?to|let['’]?s)\b[\s,]*)+(?=\S)/i, "")
    .trim();
  for (const { rule, rewrite } of rules) {
    const match = rule.exec(said);
    if (!match) continue;
    // "Not spicy" may describe the new dish, but "don't clear" or a question changes nothing.
    if (refuses.test(said.replace(match[2], " ")) || /\b(?:don['’]?t|do not|never|mat)$/i.test(match[2])) return;
    const before = match[1] && !polite.test(match[1]) ? match[1] : "";
    return before + pointing(rewrite(match[2].trim()));
  }
}

// "This new one" and "naya wala" mean the dish on screen, which the usual rules call "this" and "yeh".
function pointing(rest: string) {
  return rest
    .replace(/[\s,]*\b(?:instead|please|now)$/i, "")
    .replace(/^((?:please |just |now |instead )*)/i, "")
    .replace(/\b(?:(?:this|that|the) (?:new|other) |(?:this|that) )(?:one|dish|item|order|food)\b|\b(?:this|that) new\b/i, "this")
    .replace(/^(?:(?:yeh?|yahi|is) )?(?:naya|nayi|naye|new)(?: ?wal[aei])?(?: (?:order|item|dish|one))?(?= )/i, "yeh")
    .replace(/^(yeh?) (?:wal[aei] )?(?:order|item|dish)(?= )/i, "$1")
    .trim();
}
