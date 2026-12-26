"use client";

import { ArrowLeft, ChevronDown, MapPin, Search, ShoppingBag, UserRound } from "lucide-react";
import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { ThemeSwitch } from "./theme-switch";
import { Logo } from "./ui";

export type Tab = "Discover" | "Restaurants" | "Featured Menu" | "Orders";

export function CartButton({ count, showCart }: { count: number; showCart: () => void }) {
  return (
    <button className="bag" aria-label={"Cart, " + count + (count === 1 ? " item" : " items")} onClick={showCart}>
      <ShoppingBag />
      <span className="bagLabel">Cart</span>
      <motion.span
        className="count"
        key={count}
        initial={{ scale: 1.5 }}
        animate={{ scale: 1 }}
        transition={{ type: "spring", stiffness: 400, damping: 18 }}
      >
        {count}
      </motion.span>
    </button>
  );
}

export function Header({
  tab,
  tabs,
  city,
  signedIn,
  open,
  chooseCity,
  search,
  home,
  cart,
}: {
  tab?: Tab;
  tabs: { name: Tab; go: () => void; disabled?: boolean }[];
  city?: string;
  signedIn: boolean;
  open: (signup?: boolean) => void;
  chooseCity: () => void;
  search: () => void;
  home: () => void;
  cart: ReactNode;
}) {
  return (
    <header className="top">
      <div className="wrap bar">
        <div className="start">
          <button className="brand" onClick={home} aria-label="Twiggy home">
            <Logo />
            Twiggy
          </button>
          <button
            className="location"
            aria-label={"Delivery city, " + (city ?? "not set")}
            onClick={() => (signedIn ? open() : chooseCity())}
          >
            <MapPin />
            <span>{city ?? "City"}</span>
            <ChevronDown />
          </button>
        </div>

        <nav aria-label="Primary navigation">
          {tabs.map(({ name, go, disabled }) => (
            <button
              key={name}
              aria-current={name === tab ? "page" : undefined}
              disabled={disabled}
              onClick={go}
            >
              {name}
            </button>
          ))}
        </nav>

        <div className="end">
          <button className="searchLink" onClick={search}>
            <Search />
            Search dishes…
          </button>
          {cart}
          <ThemeSwitch />
          {signedIn ? (
            <button className="profile" aria-label="Your profile" onClick={() => open()}>
              <UserRound />
            </button>
          ) : (
            <>
              <button className="outline login" onClick={() => open()}>
                Log in
              </button>
              <button className="outline signup" onClick={() => open(true)}>
                Sign up
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function CheckoutHeader({ back, home }: { back: () => void; home: () => void }) {
  return (
    <header className="top">
      <div className="wrap bar">
        <button className="back" onClick={back}>
          <ArrowLeft />
          Back to menu
        </button>
        <button className="brand" onClick={home} aria-label="Twiggy home">
          <Logo />
          Twiggy Checkout
        </button>
        <div className="balance">
          <ThemeSwitch />
        </div>
      </div>
    </header>
  );
}

export function Footer({ city, links }: { city?: string; links: [string, () => void][] }) {
  return (
    <footer>
      <div className="wrap">
        <p>
          <strong>Twiggy</strong>
          {city && " • " + city}
          {" • "}Powered by Genie
        </p>
        <div>
          {links.map(([name, go]) => (
            <button key={name} onClick={go}>
              {name}
            </button>
          ))}
        </div>
      </div>
    </footer>
  );
}
