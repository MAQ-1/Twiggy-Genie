import { useEffect, useState } from "react";
import { cuisines } from "./discovery";
import { moods } from "./moods";
import { everything, type Search } from "./search";
import { keepQuery, urlQuery, type Filters, type View } from "./use-view";

const start = (view: View, url: Filters): Search => ({
  ...everything,
  ...(view === "Explore" && {
    q: url.q ?? "",
    max: url.max ?? "",
    minutes: url.minutes ?? "",
    cuisine: cuisines.find((c) => c === url.cuisine) ?? "",
    mood: moods.find((m) => m.id === url.mood)?.id ?? "",
  }),
});

// One search for the header and the Explore page. On Explore the URL keeps up with the text.
export function useSearch(view: View, url: Filters) {
  const [search, setSearch] = useState(() => start(view, url));
  // Opening Explore with other filters starts it again. New text alone keeps what was picked on the page.
  const key = JSON.stringify([view === "Explore", url.cuisine, url.mood, url.max, url.minutes]);
  const [seen, setSeen] = useState(key);
  if (seen !== key) {
    setSeen(key);
    setSearch({ ...start(view, url), q: search.q });
  }
  const set = (change: Partial<Search>) => setSearch((now) => ({ ...now, ...change }));

  const { q } = search;
  useEffect(() => {
    if (view !== "Explore") return;
    const timer = setTimeout(() => keepQuery(q.trim()), 300);
    return () => clearTimeout(timer);
  }, [view, q]);

  useEffect(() => {
    const back = () => setSearch((now) => ({ ...now, q: urlQuery() }));
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);

  return { search, set, reset: () => setSearch(everything) };
}
