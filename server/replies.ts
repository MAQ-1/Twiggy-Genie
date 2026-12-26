import "server-only";

// Short replies that need no model. Each reading matches the whole message or returns nothing,
// so a question, a condition or extra words always falls through. None of these approve an order.
const words: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5,
};
const english = "(\\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten)";
// "do" is also an English and a Hindi verb, so these only appear where a count must be.
const hindi = "(\\d{1,3}|ek|do|teen|char|chaar|paanch)";
const count = (text?: string) => (text ? (words[text.toLowerCase()] ?? Number(text)) : undefined);
const give = "(?:add ?(?:karo|kar ?do)|kar ?do|daal ?do|dal ?do|de ?do|daalo)";
const noun = "(?: (?:one|dish|item|thing)s?)?";
const these = `(?: (?:of )?(?:it|this|that|these|those|them)${noun}| plates?| portions?)?`;
// Words that point at a dish already on screen.
const thing = `(?:(?:it|this|that)${noun}|the same${noun}|the (?:dish|item))`;
const wahi = "(?:(?:yeh?|woh?|vo|yahi|wahi|isko|ise|usko|use)(?: wal[aie])?)";

export function tidyReply(text: string) {
  return text
    .replace(/[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]/gu, " ")
    .replace(/’/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\s.!]+$/, "")
    .replace(/^please /i, "")
    .replace(/,? (?:please|pls|plz)$/i, "")
    .trim();
}
const exact = (source: string) => new RegExp("^(?:" + source + ")$", "i");
function first(match: RegExpExecArray | null) {
  return match ? count(match.slice(1).find(Boolean)) : undefined;
}

const agree = "(?:yes|yeah|yep|yup|haan|han|ok|okay|sure|alright|theek hai|thik hai|sounds good|chalega)";
const agreed = exact(agree + "(?:[, ]+" + agree + ")*");
export function agrees(text: string) {
  return agreed.test(tidyReply(text));
}
const pointed = exact(
  `(?:(?:${agree}|please|then|just|now)[, ]+)*(?:(?:add|put) ${thing}(?: (?:to|in|into) (?:my |the )?(?:cart|basket))?|` +
    `i'?ll (?:take|have) ${thing}|i(?: want| need| take|'d like) ${thing}|(?:give|get) me ${thing}|${wahi} (?:cart (?:me|mein) )?(?:${give}|chahiye))(?: now| too)?`,
);
// "Add that dish" names no dish, so it can only mean one Genie showed.
export function pointsBack(text: string) {
  return pointed.test(tidyReply(text));
}
// "Add that one instead" puts the dish on screen in place of the one it was compared with.
const instead = exact(`(?:${agree}[, ]+)*(?:add|take|get me|give me|i'?ll (?:take|have)) ${thing} instead`);
export function takesInstead(text: string) {
  return instead.test(tidyReply(text));
}
const take = exact(
  `(?:${agree}[, ]+)*(?:add(?: (?:to|in|into) (?:my |the )?(?:cart|basket))?|${give}|i'?ll (?:take|have) one|give me one|le ?lo)`,
);
const takeCount = [
  exact(`(?:${agree}[, ]+)*(?:(?:add|give me|i'?ll (?:take|have)|i (?:want|need)) )?${english}${these}`),
  exact(`${hindi} ${give}`),
  exact(`(?:add (?:it|this|that),? (?:and )?)?make (?:it|them) ${english}`),
];
// An answer to a dish Genie just suggested. The caller checks that the suggestion is current.
export function takes(text: string): { quantity: number } | undefined {
  const said = tidyReply(text);
  if (agreed.test(said) || take.test(said) || pointed.test(said)) return { quantity: 1 };
  const quantity = takeCount.map((r) => first(r.exec(said))).find((n) => n !== undefined);
  return quantity ? { quantity } : undefined;
}
export function ordersSuggestion(text: string) {
  return exact(`(?:i'?ll )?order ${thing}`).test(tidyReply(text));
}

const more = [
  exact(`(?:(?:add|give me|i (?:want|need)) )?${english} more${these}`),
  exact(`(?:increase|raise)(?: it| the quantity| quantity)? by ${english}`),
  exact(`(?:${hindi} aur|aur ${hindi})(?: ${give})?`),
];
const another = exact("(?:(?:add|give me|i want) )?another(?: one)?|same again");
// "Order the same again" asks for a past order. It never approves anything.
const past = "(?:(?:my |the )?(?:last|previous|same|usual)(?: (?:order|meal|food|thing|one|dish(?:es)?))?)";
const anew = "(?: (?:again|once more|one more time))";
const repeats = exact(
  "(?:(?:can|could) (?:you|i|we) )?(?:(?:i(?:'d| would) like to|i want to|let'?s) )?" +
    `(?:re-?order(?: ${past}| it| that)?${anew}?|(?:order|get|repeat) (?:me )?${past}${anew}|repeat (?:my |the )?(?:(?:last|previous) )?order${anew}?|` +
    `order (?:it|that|this)${anew}|order again|(?:the )?same (?:order|meal|food)${anew}?|(?:wahi|same|pichhl?a|pichla) order (?:phir se|dobara|fir se)(?: (?:karo|kar ?do))?|(?:phir se|dobara) (?:wahi|same) order (?:karo|kar ?do))\\??`,
);
export function repeatsOrder(text: string) {
  return repeats.test(tidyReply(text));
}
const fewer = [
  exact(`${english} less`),
  exact(`(?:remove|take off|take out) ${english}`),
  exact(`(?:reduce|decrease)(?: it| the quantity| quantity)? by ${english}`),
  exact(`${hindi} (?:kam|hata) ?(?:karo|kar ?do|do|o)`),
];
const exactly = [
  exact(`(?:make|change|set) (?:it|them|this|that|(?:the )?quantity)(?: to)? ${english}`),
  exact(`(?:increase|raise|reduce|decrease)(?: it| (?:the )?quantity)? to ${english}`),
  exact(`(?:only|just|quantity) ${english}`),
  exact(`i (?:only )?(?:want|need) (?:only |just )?${english}${these}`),
  exact(`${hindi} kar ?do`),
];
export type Amount = { by: number } | { to: number };
export function amountChange(text: string): Amount | undefined {
  const said = tidyReply(text);
  const find = (rules: RegExp[]) => rules.map((r) => first(r.exec(said))).find((n) => n !== undefined);
  if (another.test(said)) return { by: 1 };
  const up = find(more);
  if (up) return { by: up };
  const down = find(fewer);
  if (down) return { by: -down };
  const to = find(exactly);
  return to === undefined ? undefined : { to };
}

const cart = exact(
  "(?:(?:show|view|see|check|open)(?: me)? )?(?:my |the )(?:cart|basket)|(?:show|view|see|check|open) (?:cart|basket)|" +
    "what(?:'?s| is) in (?:my |the )?(?:cart|basket)|(?:mera |meri )?cart (?:dikhao|dikha ?do|batao)|(?:mere )?cart (?:me|mein) kya (?:hai|he)",
);
const total = exact(
  "(?:what about |what(?:'?s| is) )?(?:its|the|this|that)? ?(?:price|cost)|how much(?: is (?:it|this|that|my (?:order|cart|total)|the (?:total|order|bill)))?|what(?:'?s| is) (?:the |my )?(?:total|bill|price|cost)|" +
    "(?:my |the )?total|(?:total |bill )?kitna (?:hua|hai|hoga)|kitne ka hai",
);
const time = exact(
  "how (?:long|much time)(?: (?:will it take|does it take|until it (?:arrives|comes)))?|when will (?:it|my (?:food|order)) (?:arrive|come|reach|be here)|" +
    "(?:kitna time|kitni der)(?: (?:lagega|lagegi))?|kab (?:tak )?aayega|eta|delivery time",
);
export function cartQuestion(text: string): "cart" | "total" | "time" | undefined {
  const said = tidyReply(text.replace(/\?/g, " "));
  return cart.test(said) ? "cart" : total.test(said) ? "total" : time.test(said) ? "time" : undefined;
}

const checkingOut = exact(
  `(?:(?:that'?s (?:all|it)|bas|done|${agree})[,. ]+)?(?:(?:proceed|go|take me) to (?:checkout|check out|payment)|` +
    "i(?:'d like| want| need) to (?:order|check ?out)(?: (?:now|this|it))?|place (?:the |my )?order|check ?out|order (?:now|this))(?: now)?",
);
export function wantsCheckout(text: string) {
  return checkingOut.test(tidyReply(text));
}

export type Comparison = "cheaper" | "milder" | "spicier" | "faster" | "other";
const kinds: [Comparison, string][] = [
  ["cheaper", "cheaper|less expensive|sasta|aur sasta"],
  ["milder", "less spicy|milder|kam teekha"],
  ["spicier", "spicier|more spicy|hotter|(?:zyada|aur) teekha"],
  ["faster", "faster|quicker|jaldi wala"],
  ["other", "else|different"],
];
const comparisons = kinds.map(([kind, source]) =>
  [
    kind,
    exact(
      `(?:(?:show|give|suggest|find)(?: me)? )?(?:(?:something|anything|kuch)(?: that'?s)? )?(?:${source})(?: (?:one|option|dish|instead|dikhao))?`,
    ),
  ] as const,
);
const others = exact(
  "(?:no,? )?not (?:this|that)(?: one)?|(?:show me |suggest )?(?:another|other) (?:one|option|dish|options)|next(?: one)?|(?:kuch )?aur dikhao|koi aur",
);
export function compares(text: string): Comparison | undefined {
  const said = tidyReply(text);
  return others.test(said) ? "other" : comparisons.find(([, rule]) => rule.test(said))?.[0];
}

const rupees = "(?:₹|rs\\.? ?|inr ?)?(\\d{2,5})(?: ?(?:rupees|rs|/-|bucks))?";
const minutes = "(\\d{1,3}) ?(?:min|mins|minutes)";
const below = exact(`(?:(?:something|anything|kuch) )?(?:below|under|less than) ${rupees}|${rupees} se kam`);
const atMost = exact(
  `(?:(?:something|anything|kuch) )?(?:not more than|no more than|max(?:imum)?|up ?to|within|at most|(?:my )?budget(?: is)?) ${rupees}|${rupees} (?:max(?:imum)?|tak|ke andar)`,
);
const soon = exact(`(?:in|within|under) ${minutes}|${minutes} (?:mein|me|ke andar)`);
const between = exact(`(?:(?:something|anything|kuch) )?between ${rupees} (?:and|to) ${rupees}`);
type Bound = { value: number; inclusive: boolean };
// A message that is nothing but a limit continues the current search.
export function bareLimit(text: string): { price?: Bound; minutes?: Bound } | undefined {
  const said = tidyReply(text.replace(/(\d),(?=\d{3}\b)/g, "$1"));
  const range = between.test(said) && priceRange(said);
  if (range) return { price: { value: range.high, inclusive: true } };
  const quick = first(soon.exec(said));
  if (quick) return { minutes: { value: quick, inclusive: !/^under/i.test(said) } };
  const under = first(below.exec(said));
  if (under) return { price: { value: under, inclusive: false } };
  const most = first(atMost.exec(said));
  return most ? { price: { value: most, inclusive: true } } : undefined;
}
export function priceRange(text: string) {
  const match = /\bbetween (?:₹|rs\.? ?)?(\d+) (?:and|to|-) (?:₹|rs\.? ?)?(\d+)\b(?! ?(?:m(?:in|\b)|people|dish))/i.exec(text);
  if (!match) return;
  const [low, high] = [Number(match[1]), Number(match[2])];
  return low < high ? { low, high } : undefined;
}

const sweetWord = "(?:sweets?|meetha|meethi|mitha|mithai|desserts?)";
const sweet = new RegExp(`\\b${sweetWord}\\b(?! (?:corn|lime|potato|chilli|chili|lassi|and sour|n sour))`, "i");
const notSweet = new RegExp(
  `\\b(?:not|no|non|less|without|except|avoid|don'?t (?:want|like))\\b(?: \\w+){0,2} ${sweetWord}\\b|${sweetWord} (?:nahin?|mat)\\b`,
  "i",
);
// The caller removes dish and restaurant names first, because "Sweet Corner 85" is not a dessert.
export function wantsSweet(text: string) {
  return sweet.test(text) && !notSweet.test(tidyReply(text));
}
const filler =
  /^(?:suggest|recommend|show|find|search|get|give|order|want|need|like|love|have|eat|try|craving|crave|feel|feeling|for|i|i'm|i'd|im|am|me|us|my|would|can|could|you|a|an|some|something|anything|thing|the|to|of|in|really|very|please|pls|food|foods|dish|dishes|item|items|option|options|meal|snack|now|today|good|nice|tasty|kuch|khana|khane|khaana|ka|ko|hai|he|chahiye|do|de|dikhao|batao|mujhe|mann|man|kar|raha|karo)$/i;
const heat = /^(?:spicy|teekha|tikha|hot)$/i;
const sugar = new RegExp(`^${sweetWord}$`, "i");
// "Suggest me something sweet" is only a craving, so it needs no model.
export function craving(text: string): { sweet: boolean; spicy: boolean } | undefined {
  const all = tidyReply(text.replace(/[?,]/g, " ")).split(" ");
  const rest = all.filter((word) => !filler.test(word));
  if (!rest.length || !rest.every((word) => heat.test(word) || sugar.test(word))) return;
  return { sweet: rest.some((word) => sugar.test(word)), spicy: rest.some((word) => heat.test(word)) };
}
const heatWord = "(?:spice?y|spice|teekh[aie]|tikh[aie])";
const mildRules = [
  `(?<!\\bwhy )\\b(?:not|nt|non|less|no|kam|nahin?|without|zero|low)[ -]+(?:(?:too|to|2|very|so|that|much|really|super|zyada|jyada|bahut) +)*${heatWord}\\b(?! enough)`,
  `\\b${heatWord} +(?:nahin?|mat|na ho|kam)\\b`,
  `\\b(?:don['’]?t|do not|dnt|can['’]?t|cannot) +(?:want|like|make|eat|have|handle|take)(?: +(?:it|them|this|that|anything|something|food|too|very|so|much|really))* +${heatWord}\\b`,
].map((source) => new RegExp(source, "i"));
const denied = new RegExp(
  `(?:\\b(?:not|nt|no|zero|without|kam|dnt|never)|n['’]?t) +(?:(?:[a-z0-9]{1,3}|make|making|keep|much|that|super|overly|extra) +){0,3}${heatWord}\\b(?! enough)`, "i",
);
// "Not too spicy", also as "nt 2 spicy". Models fill in `spicy: false` unasked, so theirs only counts beside a "not".
export function avoidsHeat(text: string, model?: boolean) {
  return mildRules.some((rule) => rule.test(text)) ||
    (model === false && denied.test(text) && !/\bwhy not\b/i.test(text));
}
// "Spicy food" describes dishes. No dish has that name.
export function describesOnly(dish: string) {
  return tidyReply(dish).split(" ").every((word) => filler.test(word) || heat.test(word) || sugar.test(word));
}
// Nor is "Jain food" a dish. The diet is a rule, so searching for it by name finds nothing.
export function namesDiet(name: string) {
  if (/\bnon[- ]?veg/i.test(name)) return false;
  const rest = name.replace(/\b(?:(?:pure|strict(?:ly)?) +)?(?:jain|vegan|eggetarian|veg(?:etarian)?|shakahari)s?\b(?:[- ]friendly\b)?/gi, " ").trim();
  return rest !== name.trim() && (!rest || describesOnly(rest));
}

// "2-3 more sweet dishes", "3 options", "kuch aur desserts". Counts and plurals of dishes to show, never of
// one dish to order: "2 more" and "add 2 more" change a quantity, so they are left alone.
const kindsOf = "(?:options?|choices?|suggestions?|recommendations?|references?|ideas?|dish(?:es)?|desserts?|sweets?|items?|things?)";
const manyOf = "(?:options|choices|suggestions|recommendations|references|ideas|dishes|desserts|sweets|items|things)";
const extra = "(?:more|other|different|new|aur)";
const several = "([2-9]|two|three|four|five|teen|char|chaar|paanch)";
const span = "(?:([2-9]|two|three|four|do|teen|char|chaar) ?(?:-|–|to|or|ya| ) ?([2-9]|three|four|five|teen|char|chaar|paanch))";
const describing = "(?:(?!(?:for|in|under|below|within|people|min|mins|minutes|plates?)\\b)[a-z]+ ){0,3}";
const manyRules = [
  new RegExp(`\\b${span} ${extra}\\b(?! (?:people|persons?|friends|min|mins|minutes|plates?)\\b)`, "i"),
  new RegExp(`\\b${span} ${describing}${kindsOf}\\b`, "i"),
  new RegExp(`\\b${several} ${describing}${kindsOf}\\b`, "i"),
  new RegExp(`\\b(?:some|few|several|multiple|kuch|${extra}) ${describing}${manyOf}\\b`, "i"),
];
const counting = new RegExp(
  `\\b(?:${span}|${several}|${extra}|few|several|multiple|${kindsOf.replace("|desserts?|sweets?", "")}|regarding|about|related|types?|kinds?)\\b`,
  "gi",
);
export const mostShown = 5;
// How many dishes to show, and what the message says besides that.
export function wantsSeveral(text: string): { count: number; more: boolean; rest: string } | undefined {
  const said = tidyReply(text.replace(/[?,]/g, " "));
  if (/\b(?:no|not|don't|do not) (?:\w+ ){0,2}(?:more|other|different)\b/i.test(said)) return;
  const match = manyRules.map((rule) => rule.exec(said)).find(Boolean);
  if (!match) return;
  const asked = Math.max(0, ...match.slice(1).map((n) => count(n) ?? 0));
  return {
    count: Math.min(asked || 3, mostShown),
    more: new RegExp(`\\b(?:${extra}|another)\\b`, "i").test(said),
    rest: said.replace(counting, " ").replace(/\s+/g, " ").trim(),
  };
}
// Nothing but polite words, so the message only makes sense with the search before it.
export function saysNoFood(text: string) {
  return text.split(" ").every((word) => !word || filler.test(word));
}

const places = ["first|1st|1|pehla", "second|2nd|2|doosra|dusra", "third|3rd|3|teesra", "fourth|4th|4|chautha", "fifth|5th|5|paanchva"].map((source) =>
  exact(`(?:add )?(?:the )?(?:option )?(?:${source})(?: (?:one|option|wala))?`),
);
export function picks(text: string) {
  const index = places.findIndex((rule) => rule.test(tidyReply(text)));
  return index < 0 ? undefined : index;
}

export function smallTalk(text: string): "hello" | "thanks" | "help" | undefined {
  const said = tidyReply(text.replace(/\?/g, " "));
  if (exact("(?:hi+|hello|hey|namaste|good (?:morning|afternoon|evening))(?: (?:bhai|genie|there|yaar))?").test(said))
    return "hello";
  if (exact("(?:thanks|thank you|thx|shukriya|dhanyavaad)(?: (?:so much|a lot|bhai|genie))?").test(said)) return "thanks";
  if (exact("help|what can you do|how does this work|who are you|(?:tum |aap )?kya kar sakte (?:ho|hain)").test(said))
    return "help";
}
