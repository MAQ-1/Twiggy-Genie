"use client";
import { useState, useRef, useEffect } from "react";
import { ArrowUpRight, Clock3, Flame, IceCreamBowl, Leaf, ShoppingBag } from "lucide-react";
import { GenieMark, Panel } from "./ui";
import { cuisines, Cuisines, Picks, Explore, type Actions } from "./discovery";
import type { Profile } from "../server/policy";
import type { Discovery } from "./page";
import { Header } from "./header";
import { load, save, suggested, unfinished } from "./history";
import { Basket, Checkout, Tracking, type Review } from "./orders";
import { stream, type Update } from "./stream";
import { Thread } from "./thread";
import { useCart } from "./use-cart";
import { useView, type View } from "./use-view";

type Props = {
  account?: { id: string; version: number; profile: Profile };
  // Fetch the account and the menus again.
  reload: () => void;
  // Handles an ended session or a changed account. False for any other error.
  ended: (error: unknown) => boolean;
  open: (signup?: boolean) => void;
  approve: (confirmationId: string) => void;
  cities: string[];
  data: Discovery;
  loading: boolean;
  refreshing: boolean;
  draft: string;
  setDraft: (s: string) => void;
};
export default function Genie({
  account,
  reload,
  ended,
  open,
  approve,
  cities,
  data,
  loading,
  refreshing,
  draft,
  setDraft,
}: Props) {
  const profile = account?.profile;
  const menus = data?.venues;
  const { view, show, ...url } = useView();
  const selected = menus?.some((r) => r.id === url.restaurant) ? url.restaurant : undefined;
  const cuisine = cuisines.find((c) => c === url.cuisine) ?? "";
  const [panel, setPanel] = useState<"cart" | "location" | "review">();
  const [quote, review] = useState<Review>();
  const [notice, notify] = useState("");
  const { current, stale, waiting, update: setCurrent, refresh } = useCart(account, ended);
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Update[]>(() => (account ? load(account.id) : []));
  const [confirmation, setConfirmation] = useState<string>();
  const [suggestion, setSuggestion] = useState<string | undefined>(() => (account ? suggested(account.id) : undefined));
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = end.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, view, current?.items.length]);
  const id = account?.id;
  useEffect(() => {
    if (id && messages.length) save(id, messages, undefined, suggestion);
  }, [id, messages, suggestion]);

  const locked = busy || loading || (!!account && (stale || !current));
  const count = current?.items.reduce((n, i) => n + i.quantity, 0) ?? 0;
  const close = () => setPanel(undefined);
  function go(next: View, details?: Parameters<typeof show>[1]) {
    close();
    if (next === "Orders" && !account) return open();
    if (next === "Orders") reload();
    show(next, details);
    window.scrollTo(0, 0);
  }
  const browse = (cuisine: string) => go("Explore", { cuisine });
  function showCart() {
    if (!account) return open();
    setPanel("cart");
  }
  async function change(id: string, n: number) {
    if (!account) return open();
    if (locked || !current) return;
    if (n === 1 && !current.items.some((i) => i.id === id) && suggestion && messages.some((m) => m.suggestion === suggestion && m.dishId === id))
      return send("add it");
    setBusy(true);
    notify("");
    setConfirmation(undefined);
    setSuggestion(undefined);
    review(undefined);
    try {
      await stream(
        account.id,
        {
          edit: {
            dishId: id,
            revision: current.revision,
            ...(n ? { operation: "set", quantity: n } : { operation: "remove" }),
          },
        },
        (event) => {
          if (event.error) notify(event.error);
          if (event.cart) setCurrent(event.cart);
        },
      );
    } catch (error) {
      if (!ended(error)) notify("Connection lost. Check your cart before retrying.");
    } finally {
      setBusy(false);
      refresh();
    }
  }
  async function send(text: string, dish?: string) {
    if (!text.trim() || busy) return;
    if (!account) {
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
    const approving = !!confirmation && text !== "no";
    let answered = false;
    const activities = new Map<number, Update>();
    try {
      await stream(account.id, dish ? { dish } : { text, confirmation, suggestion }, (update) => {
        if (update.settings) reload();
        if (update.cart) setCurrent(update.cart);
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
          answered = true;
          const line = { ...update, time: Date.now() };
          setMessages((lines) => [...lines, line]);
        }
      });
      // A reply that stops before any answer is a lost connection too.
      if (!answered) throw Error();
    } catch (error) {
      setMessages((lines) => lines.filter((line) => !unfinished(line)));
      if (ended(error)) {
        if (!approving && !dish) setDraft(text);
      } else if (!approving)
        setMessages((lines) => [...lines, { error: "Connection lost. Check your cart before retrying." }]);
      else if (!answered)
        setMessages((lines) => [
          ...lines,
          {
            error: "Connection lost. Your order may have been placed. Check Orders before trying again.",
            orders: true,
          },
        ]);
    } finally {
      setBusy(false);
      refresh();
    }
  }
  const actions: Actions = {
    cart: current,
    locked,
    change,
    menu: (restaurant) => go("Explore", { restaurant, cuisine }),
    ask: send,
  };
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
      {waiting && (
        <p className="waiting" role="status">
          An assistant is waiting for your approval.
          <button className="link" onClick={() => {
              close();
              approve(waiting);
            }}>
            Review order
          </button>
        </p>
      )}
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
  const pending = loading || refreshing;
  const empty = pending ? (
    <div className="skeleton">Loading menus…</div>
  ) : (
    <p>
      Couldn’t load the catalogue.{" "}
      <button className="link" onClick={reload}>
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
      <Header
        view={view}
        go={go}
        city={profile?.city ?? data?.city}
        signedIn={!!account}
        open={open}
        chooseCity={() => setPanel("location")}
        count={count}
        price={price}
        showCart={showCart}
      />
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
              {!account && " Delivery times use the city centre. Sign in for personalised results."}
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
                  back={() => go("Explore", { cuisine })}
                />
              )}
            </>
          ) : (
            empty
          ))}
        {view === "Orders" &&
          (account && data ? (
            <Tracking
              key={url.order}
              orders={data.orders}
              initial={url.order}
              account={account.id}
              ended={ended}
            />
          ) : pending || account ? (
            empty
          ) : (
            <section>
              <h1>Track your order</h1>
              <p>Log in to see your orders.</p>
              <button onClick={() => open()}>Log in</button>
            </section>
          ))}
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
                <Thread
                  messages={messages}
                  menus={menus}
                  actions={actions}
                  suggestion={suggestion}
                  confirmation={quote && confirmation}
                  review={() => setPanel("review")}
                  orders={(order) => go("Orders", { order })}
                />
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
              {account ? basket : <button onClick={() => open()}>Log in to order</button>}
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
            edit={() => {
              setConfirmation(undefined);
              review(undefined);
              showCart();
            }}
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
