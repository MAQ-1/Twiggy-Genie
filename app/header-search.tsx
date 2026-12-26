"use client";

import { ArrowRight, Search as Glass, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { Venues } from "./discovery";
import { suggest, type Search } from "./search";
import { useDismiss } from "./use-dismiss";

const kitchens = (n: number) => n + (n === 1 ? " kitchen" : " kitchens");

type Option = { id: string; name: ReactNode; detail?: string; go: () => void };

/** The search field in the header. Below 1220px it opens from a button and covers the first row. */
export function HeaderSearch({
  menus,
  loading,
  search,
  type,
  results,
  cuisine,
  menu,
}: {
  menus?: Venues;
  loading: boolean;
  search: Search;
  type: (q: string) => void;
  results: (q: string) => void;
  cuisine: (name: string) => void;
  menu: (restaurant: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<string>();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const id = useId();

  const q = search.q.trim();
  const [settled, settle] = useState(q);
  useEffect(() => {
    const timer = setTimeout(() => settle(q), 300);
    return () => clearTimeout(timer);
  }, [q]);

  const showing = open && !!q;
  const found = showing && menus && settled ? suggest(menus, { ...search, q: settled }) : undefined;
  const waiting = q !== settled || (!menus && loading);

  function close() {
    setOpen(false);
    setActive(undefined);
  }
  useDismiss(box, open, close);
  const pick = (go: () => void) => () => {
    close();
    go();
  };

  const groups: { title: string; options: Option[] }[] = found
    ? [
        {
          title: "Dishes",
          options: found.dishes.map((d) => ({
            id: "dish " + d.name,
            name: d.name,
            detail: kitchens(d.kitchens) + " • from ₹" + d.from,
            go: () => results(d.name),
          })),
        },
        {
          title: "Restaurants",
          options: found.kitchens.map(({ r, dishes }) => ({
            id: "kitchen " + r.id,
            name: r.name,
            detail:
              r.cuisine + " • " + r.rating + "\u00a0★" +
              (dishes.length ? " • " + dishes.length + (dishes.length === 1 ? " dish matches" : " dishes match") : "") +
              (r.is_open ? "" : " • Closed"),
            go: () => menu(r.id),
          })),
        },
        {
          title: "Cuisines",
          options: found.cuisines.map((c) => ({
            id: "cuisine " + c.name,
            name: c.name,
            detail: kitchens(c.kitchens),
            go: () => cuisine(c.name),
          })),
        },
      ].filter((group) => group.options.length)
    : [];
  const all: Option | undefined =
    found && found.total + found.closed > 0
      ? { id: "all", name: <>See all results for “{settled}”<ArrowRight /></>, go: () => results(settled) }
      : undefined;
  const options = [...groups.flatMap((group) => group.options), ...(all ? [all] : [])];
  const chosen = options.find((option) => option.id === active);
  const domId = (option: Option) => id + option.id.replaceAll(" ", "-");

  const chosenId = chosen && domId(chosen);
  useEffect(() => {
    if (chosenId) document.getElementById(chosenId)?.scrollIntoView({ block: "nearest" });
  }, [chosenId]);

  function press(event: KeyboardEvent) {
    // The keys below belong to the keyboard's own word list while it is open.
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape" && open) {
      // Keeps the text. A second Escape clears it.
      event.preventDefault();
      close();
      // Only the narrow layout has a button to go back to.
      if (toggle.current?.offsetParent) toggle.current.focus();
    } else if (event.target !== input.current) return;
    else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (!options.length) return;
      const at = chosen ? options.indexOf(chosen) : -1;
      const next = event.key === "ArrowDown" ? at + 1 : at < 0 ? options.length - 1 : at - 1;
      setActive(options[(next + options.length) % options.length].id);
    } else if (event.key === "Enter" && chosen) {
      event.preventDefault();
      pick(chosen.go)();
    }
  }

  const row = (option: Option) => (
    <button
      key={option.id}
      id={domId(option)}
      type="button"
      role="option"
      aria-selected={option === chosen}
      tabIndex={-1}
      onMouseDown={(event) => event.preventDefault()}
      onClick={pick(option.go)}
    >
      <span>{option.name}</span>
      {option.detail && <small>{option.detail}</small>}
    </button>
  );

  return (
    <div className={"headSearch" + (open ? " open" : "")} ref={box} onKeyDown={press}>
      <button
        ref={toggle}
        className="searchToggle"
        aria-label="Search"
        aria-expanded={open}
        onClick={() => {
          // Phones only show the keyboard when the field gets focus during the tap.
          flushSync(() => setOpen(true));
          input.current?.focus();
        }}
      >
        <Glass />
      </button>
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          pick(() => results(q))();
        }}
      >
        <label className="searchBox">
          {showing && waiting ? <span className="spin" /> : <Glass />}
          <input
            ref={input}
            type="search"
            role="combobox"
            aria-label="Search dishes, restaurants and cuisines"
            aria-expanded={showing}
            aria-controls={id}
            aria-autocomplete="list"
            aria-activedescendant={chosenId}
            autoComplete="off"
            enterKeyHint="search"
            placeholder="Search dishes…"
            value={search.q}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onChange={(event) => {
              setOpen(true);
              setActive(undefined);
              type(event.target.value);
            }}
          />
        </label>
        <button type="button" className="icon searchClose" aria-label="Close search" onClick={close}>
          <X />
        </button>
        {showing && (
          <div className="suggestions scroll" aria-busy={waiting}>
            {!groups.length && (
              <p role="status">
                {waiting
                  ? "Searching…"
                  : !found
                    ? "Couldn't load the menus. Try again shortly."
                    : found.total
                      ? "Matching dishes don't fit your saved diet, allergies or limits."
                      : found.closed
                        ? "Matching kitchens are closed right now."
                        : "No matches for “" + settled + "”. Try another search or fewer filters."}
              </p>
            )}
            <div id={id} role="listbox" aria-label="Search suggestions">
              {groups.map(({ title, options }) => (
                <div key={title} role="group" aria-label={title}>
                  <h3 aria-hidden="true">{title}</h3>
                  {options.map(row)}
                </div>
              ))}
              {all && row(all)}
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
