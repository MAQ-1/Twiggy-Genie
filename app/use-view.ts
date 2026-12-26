import { useSearchParams } from "next/navigation";

const views = ["Home", "Explore", "Checkout", "Orders"] as const;
export type View = (typeof views)[number];
// Filters the restaurant list opens with. Everything else a user picks stays on the page.
const filters = ["cuisine", "mood", "q", "max", "minutes"] as const;
export type Filters = Partial<Record<(typeof filters)[number], string>>;
type Details = Filters & { restaurant?: string; order?: string };

/** The search text in the address bar, which is ahead of useSearchParams right after a change. */
export const urlQuery = () => new URLSearchParams(window.location.search).get("q") ?? "";
/** Puts the search text in the URL without adding a step to Back. */
export function keepQuery(q: string) {
  const query = new URLSearchParams(window.location.search);
  if (query.get("view") !== "explore" || (query.get("q") ?? "") === q) return;
  if (q) query.set("q", q);
  else query.delete("q");
  window.history.replaceState(null, "", "/?" + query);
}

// The URL holds the current view, so reload, Back and shared links work.
export function useView() {
  const params = useSearchParams();
  const get = (name: string) => params.get(name) ?? undefined;
  const view = views.find((v) => v.toLowerCase() === get("view")) ?? "Home";
  function show(next: View, details: Details = {}) {
    const query = new URLSearchParams();
    const entries = { city: get("city"), view: next === "Home" ? "" : next.toLowerCase(), ...details };
    for (const [name, value] of Object.entries(entries)) if (value) query.set(name, value);
    const search = query.size ? "?" + query : "";
    if (search !== window.location.search) window.history.pushState(null, "", "/" + search);
  }
  return {
    view,
    show,
    filters: Object.fromEntries(filters.map((name) => [name, get(name)])) as Filters,
    restaurant: get("restaurant"),
    order: get("order"),
    // Genie used to be a page. Links to it open the chat window.
    chat: get("view") === "genie",
  };
}
