"use client";

import Image from "next/image";
import { useState } from "react";
import { motion, type Variants } from "framer-motion";
import { ArrowRight, Search, Sparkles } from "lucide-react";
import { cuisines, Kitchen, Meal, type Actions, type Venues } from "./discovery";
import { moods } from "./moods";
import { SectionHead, FadeSection } from "./ui";
import type { Filters } from "./use-view";

export const prompts = [
  ["Spicy under ₹300", "Suggest spicy food under ₹300"],
  ["Jain dinner", "Suggest a Jain dinner"],
  ["Something sweet", "Suggest something sweet"],
  ["In 30 minutes", "Suggest a meal within 30 minutes"],
];

type Browse = (filters?: Filters) => void;

/* Staggered container for chip/card lists */
const stagger: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07 } },
};
const staggerItem: Variants = {
  hidden: { opacity: 0, y: 18 },
  show:   { opacity: 1, y: 0, transition: { duration: 0.42, ease: [0.2, 0, 0, 1] as [number, number, number, number] } },
};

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
      {/* Left: pitch */}
      <motion.div
        className="pitch"
        initial={{ opacity: 0, x: -32 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.65, ease: [0.2, 0, 0, 1] }}
      >
        <motion.span
          className="badge lilac"
          initial={{ opacity: 0, scale: 0.88 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.1, duration: 0.4 }}
        >
          <Sparkles />
          Genie food assistant{city && " · " + city}
        </motion.span>

        <motion.h1
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.18, duration: 0.6, ease: [0.2, 0, 0, 1] }}
        >
          Good food.{" "}
          <em>Less&nbsp;thinking.</em>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.28, duration: 0.55 }}
        >
          Discover local kitchens with clear allergen labels — meals that fit your mood,
          time and budget. Browse, or just ask Genie.
        </motion.p>

        <motion.form
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.36, duration: 0.5 }}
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
              placeholder="Search masala dosa, biryani, kitchens…"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <button>Explore kitchens</button>
        </motion.form>

        <motion.div
          className="chips"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.46, duration: 0.5 }}
        >
          <span>Try asking Genie:</span>
          {prompts.map(([label, text]) => (
            <button key={label} onClick={() => ask(text)}>
              {label}
            </button>
          ))}
        </motion.div>
      </motion.div>

      {/* Right: food image */}
      <motion.div
        className="card plate"
        initial={{ opacity: 0, x: 32, scale: 0.97 }}
        animate={{ opacity: 1, x: 0, scale: 1 }}
        transition={{ delay: 0.12, duration: 0.7, ease: [0.2, 0, 0, 1] }}
      >
        <Image
          src="/food/feast.webp"
          alt=""
          width={1100}
          height={734}
          sizes="(max-width: 1023px) 92vw, 460px"
          priority
        />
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
      </motion.div>
    </section>
  );
}

export function Moods({ browse }: { browse: Browse }) {
  return (
    <section className="wrap">
      <SectionHead title="What's your mood today?" hint="Pick a flavour direction, or let Genie narrow it down.">
        <button className="link" onClick={() => browse()}>
          All kitchens
        </button>
      </SectionHead>

      <motion.div
        className="moods"
        variants={stagger}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: "-60px" }}
      >
        {moods.map(({ id, name, hint, icon: Icon }) => (
          <motion.button
            key={id}
            variants={staggerItem}
            onClick={() => browse({ mood: id })}
            whileHover={{ y: -4, boxShadow: "0 8px 24px rgb(61 92 63 / 14%)" }}
            transition={{ type: "spring", stiffness: 350, damping: 22 }}
          >
            <span>
              <Icon />
            </span>
            <span>
              <strong>{name}</strong>
              <small>{hint}</small>
            </span>
          </motion.button>
        ))}
      </motion.div>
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

  function pick(list: typeof picks, size: number) {
    const unique = list.filter(({ d }, i) => list.findIndex((x) => x.d.name === d.name) === i);
    const spread = unique.filter(({ r }, i) => unique.findIndex((x) => x.r.id === r.id) === i);
    return [...spread, ...unique.filter((x) => !spread.includes(x))].slice(0, size);
  }

  const none = <p>No dishes match right now.</p>;
  const meals = (list: typeof picks) =>
    list.length ? (
      <motion.div
        className="grid three"
        variants={stagger}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: "-40px" }}
      >
        {pick(list, 3).map(({ r, d }) => (
          <motion.div key={d.id} variants={staggerItem}>
            <Meal layout="feature" r={r} d={d} actions={actions} />
          </motion.div>
        ))}
      </motion.div>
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
      {/* Budget section */}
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
          <FadeSection>
            <div className="spotlight">
              <Meal layout="feature" r={first.r} d={first.d} actions={actions} />
              <div>
                {rest.map(({ r, d }) => (
                  <Meal key={d.id} layout="line" r={r} d={d} actions={actions} />
                ))}
              </div>
            </div>
          </FadeSection>
        ) : (
          none
        )}
      </section>

      {/* Speed section */}
      <section className="wrap">
        <SectionHead title="Delivered in 30 minutes" hint="Estimated from distance and preparation time.">
          <button className="link" onClick={() => browse({ minutes: "30" })}>
            Filter by speed
          </button>
        </SectionHead>
        {meals(fast)}
      </section>

      {/* Recommended */}
      <section className="wrap">
        <SectionHead
          title={budget === undefined ? "Recommended in your city" : "Recommended for you"}
          hint="The best-rated dish from each top kitchen."
        />
        {meals(picks)}
      </section>

      {/* Showcase */}
      {open.length > 0 && (
        <section className="wrap showcase">
          <FadeSection>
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
          </FadeSection>
          <FadeSection delay={0.1}>
            <div className="card butter-bg">
              <span className="badge lilac">Local favourites</span>
              <h2>Top rated in {city ?? "your city"}</h2>
              <p>The highest-rated open kitchen for each cuisine.</p>
              <div>
                {top.map((r) => (
                  <Kitchen key={r.id} r={r} open={() => actions.menu(r.id)} />
                ))}
              </div>
            </div>
          </FadeSection>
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

      <motion.div
        className="cuisines"
        variants={stagger}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: "-40px" }}
      >
        {cuisines.map((cuisine) => (
          <motion.button
            key={cuisine}
            variants={staggerItem}
            onClick={() => browse({ cuisine })}
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.97 }}
            transition={{ type: "spring", stiffness: 400, damping: 22 }}
          >
            {cuisine}
          </motion.button>
        ))}
      </motion.div>
    </section>
  );
}
