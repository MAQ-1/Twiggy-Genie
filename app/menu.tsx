import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Search, SlidersHorizontal } from "lucide-react";
import { lowest, Meal, minutes, Photo, type Actions, type Dish, type Venue } from "./discovery";
import { active, anything, DietChips, DishFields, fits, type Choices } from "./filters";
import { Empty } from "./ui";

// "Masala Dosa (Large)" belongs under Masala Dosa. The catalogue has no other menu sections.
const section = (d: Dish) => d.name.replace(/ \((?:Large|Combo|Regular|Special)\)$/, "");
const slug = (name: string) => "menu-" + name.toLowerCase().replace(/[^a-z]+/g, "-");

export function Menu({
  venue,
  actions,
  back,
  basket,
}: {
  venue: Venue;
  actions: Actions;
  back: () => void;
  basket: ReactNode;
}) {
  const [choices, setChoices] = useState<Choices>(anything);
  const [current, setCurrent] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const set = (change: Partial<Choices>) => setChoices({ ...choices, ...change });
  const q = choices.q.toLowerCase().trim();
  const dishes = venue.dishes.filter((d) => d.name.toLowerCase().includes(q) && fits(d, choices));
  const sections = [...new Set(dishes.map(section))];
  const veg = venue.dishes.filter((d) => d.veg_type === "veg").length;
  const jain = venue.dishes.filter((d) => d.jain_friendly).length;
  const names = sections.join();
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setCurrent(e.target.id)),
      { rootMargin: "-130px 0px -65% 0px" },
    );
    list.current?.querySelectorAll("section").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [names]);
  const shown = sections.some((name) => slug(name) === current) ? current : slug(sections[0] ?? "");
  function jump(id: string) {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(id)?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  }
  return (
    <div className="wrap page">
      <button className="back" onClick={back}>
        <ArrowLeft />
        All restaurants
      </button>
      <section className="card banner">
        <Photo cuisine={venue.cuisine} sizes="(max-width: 1023px) 92vw, 500px" eager />
        <div>
          <div>
            <div className="badges">
              <span className="badge">
                {veg} veg of {venue.dishes.length} dishes
              </span>
              {jain > 0 && <span className="badge lilac">{jain} Jain dishes</span>}
              {!venue.is_open && <span className="badge closed">Closed now</span>}
            </div>
            <h1>{venue.name}</h1>
            <p>
              {venue.cuisine} • {venue.city}
            </p>
          </div>
          <dl>
            <div>
              <dt>Rating</dt>
              <dd>{venue.rating} ★</dd>
            </div>
            <div>
              <dt>Delivery</dt>
              <dd>{minutes(venue)}</dd>
            </div>
            <div>
              <dt>Dishes from</dt>
              <dd>₹{lowest(venue)}</dd>
            </div>
          </dl>
        </div>
      </section>
      <div className="split shopping">
        <div className="courses" ref={list}>
          <div className="finder">
            <label className="searchBox">
              <Search />
              <input
                type="search"
                aria-label="Search this menu"
                placeholder="Search this menu…"
                value={choices.q}
                onChange={(e) => set({ q: e.target.value })}
              />
            </label>
            <DietChips choices={choices} set={set} />
          </div>
          <details>
            <summary>
              <SlidersHorizontal /> Price, spice, delivery and allergens
              {active(choices) > 0 && " (" + active(choices) + ")"}
            </summary>
            <div className="card fields wide">
              <DishFields choices={choices} set={set} />
              <button className="outline" onClick={() => setChoices(anything)}>
                Reset filters
              </button>
            </div>
          </details>
          {sections.length ? (
            <div className="pills" role="group" aria-label="Menu sections">
              {sections.map((name) => (
                <button
                  key={name}
                  aria-current={shown === slug(name) || undefined}
                  onClick={() => jump(slug(name))}
                >
                  {name}
                </button>
              ))}
            </div>
          ) : (
            <Empty title="No dishes match">
              <button className="outline" onClick={() => setChoices(anything)}>
                Reset filters
              </button>
            </Empty>
          )}
          {sections.map((name) => (
            <section key={name} id={slug(name)}>
              <h2>{name}</h2>
              {dishes
                .filter((d) => section(d) === name)
                .map((d) => (
                  <Meal key={d.id} layout="menu" r={venue} d={d} actions={actions} />
                ))}
            </section>
          ))}
          <p className="note">Photos illustrate the cuisine, not each dish.</p>
        </div>
        <aside className="card side">{basket}</aside>
      </div>
    </div>
  );
}
