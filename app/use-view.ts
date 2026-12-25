import { useSearchParams } from "next/navigation";

export const views = ["Home", "Explore", "Genie", "Orders"] as const;
export type View = (typeof views)[number];
type Details = { restaurant?: string; cuisine?: string; order?: string };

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
  return { view, show, restaurant: get("restaurant"), cuisine: get("cuisine"), order: get("order") };
}
