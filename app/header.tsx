import {
  ChevronDown,
  House,
  MapPin,
  ShoppingBag,
  Sparkles,
  Truck,
  UserRound,
  Utensils,
} from "lucide-react";
import { GenieMark } from "./ui";
import { views, type View } from "./use-view";

const symbols = { Home: House, Explore: Utensils, Genie: Sparkles, Orders: Truck };

export function Header({
  view,
  go,
  city,
  signedIn,
  open,
  chooseCity,
  count,
  price,
  showCart,
}: {
  view: View;
  go: (view: View) => void;
  city?: string;
  signedIn: boolean;
  open: (signup?: boolean) => void;
  chooseCity: () => void;
  count: number;
  price: string;
  showCart: () => void;
}) {
  return (
    <header>
      <div className="wrap bar">
        <button className="brand" onClick={() => go("Home")}>
          <GenieMark />
          Twiggy Genie
        </button>
        <button className="location" onClick={() => (signedIn ? open() : chooseCity())}>
          <MapPin />
          {city ?? "City"}
          <ChevronDown />
        </button>
        <nav>
          {views.map((v) => {
            const Symbol = symbols[v];
            return (
              <button key={v} aria-current={v === view ? "page" : undefined} onClick={() => go(v)}>
                <Symbol />
                {v}
              </button>
            );
          })}
        </nav>
        <button className="bag" aria-label="Cart" onClick={showCart}>
          <ShoppingBag />
          {count}
          {price && <span>{price}</span>}
        </button>
        {signedIn ? (
          <button className="profile" aria-label="Your profile" onClick={() => open()}>
            <UserRound />
          </button>
        ) : (
          <>
            <button className="plain login" onClick={() => open()}>
              Log in
            </button>
            <button className="signup" onClick={() => open(true)}>
              Sign up
            </button>
          </>
        )}
      </div>
    </header>
  );
}
