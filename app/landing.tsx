import Image from "next/image";
import { useState } from "react";
import { ArrowRight, Search, Sparkles } from "lucide-react";
import { cuisines, Kitchen, Meal, type Actions, type Venues } from "./discovery";
import { moods } from "./moods";
import { SectionHead } from "./ui";
import type { Filters } from "./use-view";

export const prompts = [
  ["Spicy under ₹300", "Suggest spicy food under ₹300"],
  ["Jain dinner", "Suggest a Jain dinner"],
  ["Something sweet", "Suggest something sweet"],
  ["In 30 minutes", "Suggest a meal within 30 minutes"],
];

type Browse = (filters?: Filters) => void;
export function Hero({
  city,
  menus,
  browse,
  ask,
  featured,
}: {
  city?: string;
  menus?: Venues;
  browse: Browse;
  ask: (text: string) => void;
  featured?: () => void;
}) {
  const [q, search] = useState("");
  const open = menus?.filter((r) => r.is_open);
  return (
    <section className="wrap hero">
      <div className="pitch">
        <span className="badge lilac">
          <Sparkles />
          Genie food assistant{city && " • " + city}
        </span>
        <h1>Good food. Less thinking.</h1>
        <p>
          Discover local kitchens, clear allergen labels and meals that fit your mood, time and budget. Browse, or
          just ask Genie.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            browse({ q: q.trim() });
          }}
        >
          <label className="searchBox">
            <Search />
            <input
              type="search"
              aria-label="Search dishes and kitchens"
              placeholder="Search masala dosa, biryani or kitchens…"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <button>Explore kitchens</button>
        </form>
        <div className="chips">
          <span>Try asking Genie:</span>
          {prompts.map(([label, text]) => (
            <button key={label} onClick={() => ask(text)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="card plate">
        <Image src="/food/feast.webp" alt="" width={1100} height={734} sizes="(max-width: 1023px) 92vw, 460px" preload />
        <div className="row">
          <div>
            <h2>{city ? "Cooking now in " + city : "Local kitchens"}</h2>
            {open && (
              <p>
                {open.length} of {menus!.length} kitchens open now
              </p>
            )}
          </div>
          {featured && (
            <button className="link" onClick={featured}>
              Top-rated menu <ArrowRight />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

export function Moods({ browse }: { browse: Browse }) {
  return (
    <section className="wrap">
      <SectionHead title="What’s your mood today?" hint="Pick a flavour direction, or let Genie narrow it down.">
        <button className="link" onClick={() => browse()}>
          All kitchens
        </button>
      </SectionHead>
      <div className="moods">
        {moods.map(({ id, name, hint, icon: Icon }) => (
          <button key={id} onClick={() => browse({ mood: id })}>
            <span>
              <Icon />
            </span>
            <span>
              <strong>{name}</strong>
              <small>{hint}</small>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function Picks({
  menus,
  actions,
  budget,
  city,
  browse,
}: {
  menus: Venues;
  actions: Actions;
  budget?: number;
  city?: string;
  browse: Browse;
}) {
  const open = menus
    .filter((r) => r.is_open)
    .map((r) => ({ ...r, dishes: r.dishes.filter((d) => !d.warning) }))
    .filter((r) => r.dishes.length)
    .sort((a, b) => b.rating - a.rating);
  const picks = open.map((r) => ({ r, d: [...r.dishes].sort((a, b) => b.rating - a.rating)[0] }));
  const fast = open
    .flatMap((r) => r.dishes.filter((d) => d.etaMinutes <= 30).map((d) => ({ r, d })))
    .sort((a, b) => a.d.etaMinutes - b.d.etaMinutes);
  const limit = budget ?? 300;
  const cheap = open
    .flatMap((r) => r.dishes.filter((d) => d.price <= limit).map((d) => ({ r, d })))
    .sort((a, b) => a.d.price - b.d.price);
  // Prefer different dishes from different kitchens, then fill up with any other dish.
  function pick(list: typeof picks, size: number) {
    const unique = list.filter(({ d }, i) => list.findIndex((x) => x.d.name === d.name) === i);
    const spread = unique.filter(({ r }, i) => unique.findIndex((x) => x.r.id === r.id) === i);
    return [...spread, ...unique.filter((x) => !spread.includes(x))].slice(0, size);
  }
  const none = <p>No dishes match right now.</p>;
  const meals = (list: typeof picks) =>
    list.length ? (
      <div className="grid three">
        {pick(list, 3).map(({ r, d }) => (
          <Meal key={d.id} layout="feature" r={r} d={d} actions={actions} />
        ))}
      </div>
    ) : (
      none
    );
  const [first, ...rest] = pick(cheap, 4);
  const greens = (r: Venues[number]) => r.dishes.filter((d) => d.veg_type === "veg").length;
  const top = open.filter((r, i) => open.findIndex((v) => v.cuisine === r.cuisine) === i).slice(0, 3);
  const green = [...open]
    .filter((r) => !top.includes(r))
    .sort((a, b) => greens(b) - greens(a) || b.rating - a.rating)
    .slice(0, 3);
  return (
    <>
      <section className="wrap">
        <SectionHead
          title={budget === undefined ? "Meals up to ₹" + limit : "Within your ₹" + limit + " budget"}
          hint="Lowest prices first, from kitchens open now."
        >
          <button className="link" onClick={() => browse({ max: String(limit) })}>
            See all up to ₹{limit}
          </button>
        </SectionHead>
        {first ? (
          <div className="spotlight">
            <Meal layout="feature" r={first.r} d={first.d} actions={actions} />
            <div>
              {rest.map(({ r, d }) => (
                <Meal key={d.id} layout="line" r={r} d={d} actions={actions} />
              ))}
            </div>
          </div>
        ) : (
          none
        )}
      </section>
      <section className="wrap">
        <SectionHead title="Delivered in 30 minutes" hint="Estimated from distance and preparation time.">
          <button className="link" onClick={() => browse({ minutes: "30" })}>
            Filter by speed
          </button>
        </SectionHead>
        {meals(fast)}
      </section>
      <section className="wrap">
        <SectionHead
          title={budget === undefined ? "Recommended in your city" : "Recommended for you"}
          hint="The best-rated dish from each top kitchen."
        />
        {meals(picks)}
      </section>
      {open.length > 0 && (
        <section className="wrap showcase">
          <div className="card mint">
            <span className="badge">Vegetarian favourites</span>
            <h2>Most vegetarian choice</h2>
            <p>Open kitchens with the most vegetarian dishes. Every dish shows its listed allergens.</p>
            <div>
              {green.map((r) => (
                <Kitchen key={r.id} r={r} note={greens(r) + " veg dishes"} open={() => actions.menu(r.id)} />
              ))}
            </div>
          </div>
          <div className="card">
            <span className="badge lilac">Local favourites</span>
            <h2>Top rated in {city ?? "your city"}</h2>
            <p>The highest-rated open kitchen for each cuisine.</p>
            <div>
              {top.map((r) => (
                <Kitchen key={r.id} r={r} open={() => actions.menu(r.id)} />
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}

export function Cuisines({ browse }: { browse: Browse }) {
  return (
    <section className="wrap">
      <SectionHead title="Explore by cuisine">
        <button className="link" onClick={() => browse()}>
          Browse all
        </button>
      </SectionHead>
      <div className="cuisines">
        {cuisines.map((cuisine) => (
          <button key={cuisine} onClick={() => browse({ cuisine })}>
            {cuisine}
          </button>
        ))}
      </div>
    </section>
  );
}
