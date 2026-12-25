"use client";
import { useState, useRef, useEffect } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  Clock3,
  Flame,
  House,
  IceCreamBowl,
  Leaf,
  MapPin,
  ShoppingBag,
  Sparkles,
  UserRound,
  Utensils,
  Truck,
  CheckCircle2,
} from "lucide-react";
import { GenieMark, Panel } from "./ui";
import { Cuisines, Picks, Explore, Meal, Restaurant, type Cart, type Actions } from "./discovery";
import type { Profile } from "../server/policy";
import type { Discovery } from "./page";
import { Basket, Checkout, Tracking, type Review } from "./orders";
import { stream, type Update } from "./stream";
import { Reply } from "./reply";

type View = "Home" | "Explore" | "Genie" | "Orders";
type Props = {
  reload: () => void;
  open: (signup?: boolean) => void;
  profile?: Profile;
  cities: string[];
  data: Discovery;
  loading: boolean;
  refreshMenus: () => void;
  draft: string;
  setDraft: (s: string) => void;
};
export default function Genie({
  reload,
  open,
  profile,
  cities,
  data,
  loading,
  refreshMenus,
  draft,
  setDraft,
}: Props) {
  const city = profile?.city,
    menus = data?.venues;
  const [view, setView] = useState<View>("Home");
  const [panel, setPanel] = useState<"cart" | "location" | "review">();
  const [selected, select] = useState<string>();
  const [cuisine, filter] = useState("");
  const [order, track] = useState<string>();
  const [quote, review] = useState<Review>();
  const [notice, notify] = useState("");
  const [current, setCurrent] = useState<Cart>();
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Update[]>([]);
  const [confirmation, setConfirmation] = useState<string>();
  const [suggestion, setSuggestion] = useState<string>();
  const refresh = useRef(() => {});
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = end.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, view, current?.items.length]);
  useEffect(() => {
    if (!city) return;
    let sequence = 0;
    const offline = () => {
      sequence++;
      setStale(true);
    };
    const read = () => {
      if (document.hidden) return;
      const id = ++sequence;
      void stream({ cart: true }, (event) => {
        if (id !== sequence) return;
        if (event.cart) {
          setCurrent((previous) =>
            previous && previous.revision > event.cart!.revision ? previous : event.cart,
          );
          setStale(false);
        }
        if (event.error) setStale(true);
      }).catch(() => {
        if (id === sequence) setStale(true);
      });
    };
    refresh.current = read;
    read();
    const timer = setInterval(read, 5000);
    window.addEventListener("focus", read);
    window.addEventListener("online", read);
    window.addEventListener("offline", offline);
    document.addEventListener("visibilitychange", read);
    return () => {
      sequence++;
      clearInterval(timer);
      window.removeEventListener("focus", read);
      window.removeEventListener("online", read);
      window.removeEventListener("offline", offline);
      document.removeEventListener("visibilitychange", read);
    };
  }, [city, profile]);

  const locked = busy || loading || (!!city && (stale || !current));
  const count = current?.items.reduce((n, i) => n + i.quantity, 0) ?? 0;
  const close = () => setPanel(undefined);
  function go(next: View, id?: string) {
    close();
    if (next === "Orders" && !city) return open();
    if (next === "Orders") {
      track(id);
      refreshMenus();
    }
    if (next === "Explore") {
      select(id);
      if (!id) filter("");
    }
    setView(next);
    window.scrollTo(0, 0);
  }
  function browse(c: string) {
    go("Explore");
    filter(c);
  }
  function showCart() {
    if (!city) return open();
    setPanel("cart");
  }
  async function change(id: string, n: number) {
    if (!city) return open();
    if (locked || !current) return;
    if (n === 1 && !current.items.some(i=>i.id===id) && suggestion && messages.some((m) => m.suggestion === suggestion && m.dishId === id))
      return send("add it");
    setBusy(true);
    notify("");
    setConfirmation(undefined);
    setSuggestion(undefined);
    review(undefined);
    try {
      await stream(
        {
          edit: {
            dishId: id,
            revision: current.revision,
            ...(n ? { operation: "set", quantity: n } : { operation: "remove" }),
          },
        },
        (event) => {
          if (event.error) notify(event.error);
          if (event.cart) {
            setCurrent(event.cart);
            setStale(false);
          }
        },
      );
    } catch {
      notify("Connection lost. Check your cart before retrying.");
    } finally {
      setBusy(false);
      refresh.current();
    }
  }
  async function send(text: string, dish?: string) {
    if (!text.trim() || busy) return;
    if (!city) {
      setDraft(text);
      open();
      return;
    }
    if (text === draft) setDraft("");
    go("Genie");
    setBusy(true);
    notify("");
    setConfirmation(undefined);
    setSuggestion(undefined);
    review(undefined);
    setMessages((lines) => [...lines, { text, mine: true }]);
    const activities = new Map<number, Update>();
    try {
      await stream(dish ? { dish } : { text, confirmation, suggestion }, (update) => {
        if (update.settings) reload();
        if (update.cart)
          setCurrent((prev) => (prev && prev.revision > update.cart!.revision ? prev : update.cart));
        if (update.suggestion) setSuggestion(update.suggestion);
        if (update.confirmation) setConfirmation(update.confirmation);
        if (update.review) {
          review(update.review);
          setPanel("review");
        }
        if (update.activity) {
          const prev = activities.get(update.activity.id);
          activities.set(update.activity.id, update);
          setMessages((lines) => (prev ? lines.map((l) => (l === prev ? update : l)) : [...lines, update]));
        } else if (update.error || update.text || update.choices) {
          const line = { ...update, time: Date.now() };
          setMessages((lines) => [...lines, line]);
        }
      });
    } catch {
      setMessages((lines) => [...lines, { error: "Connection lost. Check your cart before retrying." }]);
    } finally {
      setBusy(false);
      refresh.current();
    }
  }
  const actions: Actions = { cart: current, locked, change, menu: (id) => go("Explore", id), ask: send };
  const basket = (
    <Basket
      actions={actions}
      menus={menus}
      budget={profile?.budget ?? 0}
      browse={() => browse("")}
      review={() => send("preview")}
    />
  );
  const composer = (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        void send(draft);
      }}
    >
      <GenieMark />
      <input
        aria-label="Message Genie"
        name="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        maxLength={400}
        autoComplete="off"
        required
        placeholder={view === "Home" ? "What are you craving today?" : "Message Genie…"}
      />
      <button className="send" aria-label="Send" disabled={busy || loading}>
        <ArrowUpRight />
      </button>
    </form>
  );
  const prompts = (
    <div className="chips prompts">
      <button onClick={() => send("Suggest spicy food under ₹300")}>
        <Flame />
        Spicy under ₹300
      </button>
      <button onClick={() => send("Suggest a Jain dinner")}>
        <Leaf />
        Jain dinner
      </button>
      <button onClick={() => send("Suggest something sweet")}>
        <IceCreamBowl />
        Something sweet
      </button>
      <button onClick={() => send("Suggest a meal within 30 minutes")}>
        <Clock3 />
        In 30 min
      </button>
    </div>
  );
  const status = (
    <>
      {stale && <p role="alert">Disconnected · Cart may be out of date</p>}
      {notice && (
        <p role="alert">
          {notice}
          <button className="link" onClick={() => notify("")}>
            Dismiss
          </button>
        </p>
      )}
    </>
  );
  const empty = loading ? (
    <div className="skeleton">Loading menus…</div>
  ) : (
    <p>
      Couldn’t load the catalogue.{" "}
      <button className="link" onClick={refreshMenus}>
        Reload
      </button>
    </p>
  );
  const price = stale ? "!" : current ? "₹" + current.total : "";
  return (
    <>
      <a href="#main" className="skip">
        Skip to content
      </a>
      <header>
        <div className="wrap bar">
          <button className="brand" onClick={() => go("Home")}>
            <GenieMark />
            Twiggy Genie
          </button>
          <button className="location" onClick={() => (city ? open() : setPanel("location"))}>
            <MapPin />
            {city ?? data?.city ?? "City"}
            <ChevronDown />
          </button>
          <nav>
            {(["Home", "Explore", "Genie", "Orders"] as const).map((v, i) => {
              const Symbol = [House, Utensils, Sparkles, Truck][i];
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
          {city ? (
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
      <main className={"wrap " + (view === "Genie" ? "chatting" : "")} id="main">
        {!panel && status}
        {view === "Home" && (
          <>
            <div className="hero">
              <div>
                <h1>
                  Good food. <br />
                  Just ask Genie.
                </h1>
                <p>Find local favourites that fit your taste, time and budget.</p>
                {composer}
                {prompts}
              </div>
            </div>
            <Cuisines browse={browse} />
            {menus ? (
              <Picks menus={menus} actions={actions} budget={profile?.budget} browse={browse} />
            ) : (
              empty
            )}
            <p>
              Photos illustrate cuisines.
              {!city && " Delivery times use the city centre. Sign in for personalised results."}
            </p>
          </>
        )}
        {view === "Explore" &&
          (menus ? (
            <>
              <div hidden={!!selected}>
                <Explore
                  key={cuisine}
                  initial={cuisine}
                  menus={menus}
                  actions={actions}
                  back={() => go("Home")}
                />
              </div>
              {selected && (
                <Explore
                  key={selected}
                  initial=""
                  selected={selected}
                  menus={menus}
                  actions={actions}
                  back={() => select(undefined)}
                />
              )}
            </>
          ) : (
            empty
          ))}
        {view === "Orders" && (data ? <Tracking orders={data.orders} initial={order} /> : empty)}
        {view === "Genie" && (
          <div className="workspace">
            <div className="conversation">
              <div className="thread" ref={end} role="log" aria-label="Conversation with Genie">
                <h2>
                  <GenieMark />
                  Ask Genie
                </h2>
                {!messages.length && (
                  <>
                    <p>Tell me what you’d like to eat, or start with a suggestion.</p>
                    {prompts}
                  </>
                )}
                {messages.map((line, i) => {
                  const a = line.activity;
                  if (a)
                    return (
                      <details key={i} className="activity">
                        <summary>
                          {a.state === "Completed" && <CheckCircle2 />}
                          {a.label} · {a.state}
                        </summary>
                        <small>
                          {a.name} {a.duration !== undefined && " · " + a.duration + " ms"} {a.result}
                        </small>
                        {a.state === "Completed" && ["preview_order", "add_to_cart"].includes(a.name) && (
                          <small>Diet and declared allergens verified</small>
                        )}
                      </details>
                    );
                  if (line.mine)
                    return (
                      <p key={i} className="mine">
                        {line.text}
                      </p>
                    );
                  const choices = line.choices ?? (line.dishId ? [line.dishId] : []);
                  const cards = choices.map((id) => {
                    const r = menus?.find((v) => v.id === id || v.dishes.some((d) => d.id === id));
                    const d = r?.dishes.find((d) => d.id === id);
                    return r ? (
                      d ? (
                        <Meal key={id} r={r} d={d} actions={actions} />
                      ) : (
                        <Restaurant key={id} r={r} actions={actions} />
                      )
                    ) : null;
                  });
                  const tracking = line.text?.match(/^(?:Order placed · )?([a-f0-9-]{36})(?: · [A-Z_]+)?$/);
                  return (
                    <div className="reply" key={i}>
                      <GenieMark />
                      <div>
                        {line.error ? (
                          <p role="alert">{line.error}</p>
                        ) : line.dishId && cards[0] ? (
                          <>
                            <div>{cards}</div>
                            {line.suggestion === suggestion && <p>{line.text?.split("\n")[1]}</p>}
                          </>
                        ) : (
                          <>
                            {line.text && (
                              <Reply
                                text={line.text}
                                offer={line.suggestion}
                                review={line.confirmation}
                                time={line.time}
                              />
                            )}
                            {cards}
                          </>
                        )}
                        {line.confirmation && line.confirmation === confirmation && quote && (
                          <button onClick={() => setPanel("review")}>Review confirmation</button>
                        )}
                        {tracking && <button onClick={() => go("Orders", tracking[1])}>Track order</button>}
                      </div>
                    </div>
                  );
                })}
                {busy && <small role="status">Genie is checking…</small>}
              </div>
              {!!messages.length && (
                <div className="chips quick">
                  {count > 0 && (
                    <button disabled={busy} onClick={() => send("Make it two")}>
                      Make it two
                    </button>
                  )}
                  <button disabled={busy} onClick={() => send("Suggest something less spicy")}>
                    Less spicy
                  </button>
                  <button disabled={busy} onClick={() => send("Suggest something under ₹300")}>
                    Under ₹300
                  </button>
                  <button onClick={() => open()}>Preferences</button>
                </div>
              )}
              {composer}
            </div>
            <div className="side">
              <h2>Your cart</h2>
              {city ? basket : <button onClick={() => open()}>Log in to order</button>}
            </div>
          </div>
        )}
      </main>
      {count > 0 && (
        <button className="mobileCart" onClick={showCart}>
          <ShoppingBag />
          {count} · View cart <strong>{price}</strong>
        </button>
      )}
      {panel === "cart" && (
        <Panel title="Your cart" close={close}>
          {status}
          {basket}
        </Panel>
      )}
      {panel === "review" && quote && (
        <Panel title="Review your order" close={close}>
          <Checkout
            key={quote.confirmationId}
            quote={quote}
            current={current}
            budget={profile?.budget ?? 0}
            busy={busy || stale}
            send={send}
            edit={()=>{setConfirmation(undefined);review(undefined);showCart()}}
          />
        </Panel>
      )}
      {panel === "location" && (
        <Panel title="Delivery city" close={close}>
          <p>Estimates use the city centre until you sign in.</p>
          {cities.map((c) => (
            <a key={c} href={"?city=" + c}>
              {c}
            </a>
          ))}
        </Panel>
      )}
    </>
  );
}
