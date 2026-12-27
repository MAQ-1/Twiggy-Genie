"use client";
import { useState, useEffect, useEffectEvent, useRef } from "react";
import { ShoppingBag } from "lucide-react";
import { Chat } from "./chat";
import { Checkout, type Placed } from "./checkout";
import type { Actions, Cart } from "./discovery";
import { Explore } from "./explore";
import { CartButton, CheckoutHeader, Footer, Header, type Tab } from "./header";
import { HeaderSearch } from "./header-search";
import { unfinished } from "./history";
import { Cuisines, Hero, Moods, Picks } from "./landing";
import { Menu } from "./menu";
import { Basket, pieces, type Review } from "./orders";
import type { Discovery } from "./(site)/page";
import type { Profile, effective } from "../server/policy";
import type { Activity } from "../server/genie-tools";
import { stream, type Update } from "./stream";
import { Thread } from "./thread";
import { Tracking } from "./tracking";
import { Empty, Panel, Skeleton } from "./ui";
import type { Outcome } from "./preview";
import { finished } from "./order-status";
import { useActiveOrder } from "./use-active-order";
import { useCart } from "./use-cart";
import { aside, behind, withSteps } from "./sync";
import { useChats } from "./use-chats";
import { useSearch } from "./use-search";
import { useView, type Filters, type View } from "./use-view";
import { LiveOrder, Welcome } from "./welcome";

type Props = {
  account?: { id: string; version: number; profile: Profile; policy: ReturnType<typeof effective> };
  reload: () => void;
  ended: (error: unknown) => boolean;
  open: (signup?: boolean) => void;
  approve: (confirmationId: string) => void;
  cities: string[];
  data: Discovery;
  loading: boolean;
  refreshing: boolean;
  draft: string;
  setDraft: (s: string) => void;
  chatting: boolean;
  setChatting: (open: boolean) => void;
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
  chatting,
  setChatting,
}: Props) {
  const profile = account?.profile;
  const menus = data?.venues;
  const { view, show, ...url } = useView();
  const { search, set: setSearch, reset } = useSearch(view, url.filters);
  const selected = menus?.some((r) => r.id === url.restaurant) ? url.restaurant : undefined;
  const venue = menus?.find((r) => r.id === selected);
  const [panel, setPanel] = useState<"cart" | "location">();
  const [chat, setChat] = useState(url.chat || !!draft || chatting);
  const [quote, review] = useState<Review>();
  const [placed, setPlaced] = useState<Placed>();
  const [notice, notify] = useState<Update>();
  const [toast, setToast] = useState("");

  // Live activities for the current streaming turn → fed to ThinkingPill
  const [liveActivities, setLiveActivities] = useState<Activity[]>([]);

  // Map of confirmationId → Review, so OrderPreviewCard survives new messages
  const [quotesMap, setQuotesMap] = useState<Map<string, Review>>(new Map());
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const [pressed, setPressed] = useState<{ id: string; button: "confirm" | "cancel" }>();

  const { current, stale, waiting, newest, update: setCurrent, refresh } = useCart(account, ended);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  function working(on: boolean) {
    running.current = on;
    setBusy(on);
    if (!on) setLiveActivities([]); // clear pill on finish
  }
  const [confirmation, setConfirmation] = useState<string>();
  const chats = useChats(account?.id, chat, () => running.current, () => {
    // A chat that starts or comes back never carries an approval with it.
    setConfirmation(undefined);
    review(undefined);
  });
  const { lines: messages, suggestion } = chats.now;
  const { change: setMessages, suggest: setSuggestion } = chats;

  const { all: orders, active, last, saw, ...tracker } = useActiveOrder(account?.id, data?.orders, ended);
  // Orders this page saw on their way, until it has said they arrived.
  const watched = useRef(new Set<string>());
  const arrived = useEffectEvent(() => {
    for (const { id, name, status } of orders) {
      if (!finished(status)) watched.current.add(id);
      // A reply being written comes first. This runs again when it is done.
      if (status !== "DELIVERED" || running.current) continue;
      const fresh = watched.current.delete(id);
      chats.delivered({ id, name }, fresh);
      if (fresh) setToast("Your order from " + name + " was delivered");
    }
  });
  const progress = orders.map(({ id, status }) => id + status).join();
  useEffect(() => arrived(), [progress, busy]);
  // Another assistant can change the rules or place an order. Menus and orders come with the page, so load it again.
  // Each cart check repeats this, so stop after a few tries at the same change.
  const tried = useRef({ change: "", times: 0 });
  const follow = useEffectEvent((cart: Cart) => {
    if (!account || loading || refreshing || running.current) return;
    if (!behind({ policyVersion: cart.policyVersion, newest }, account.version, data?.orders)) return;
    const change = cart.policyVersion + " " + newest;
    const times = tried.current.change === change ? tried.current.times : 0;
    if (times === 3) return;
    tried.current = { change, times: times + 1 };
    reload();
  });
  useEffect(() => {
    if (current) follow(current);
  }, [current]);

  useEffect(() => {
    const timer = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  // Turns the preview card off the moment its preview expires.
  const [time, setTime] = useState(() => Date.now());
  const expires = quote?.expires;
  useEffect(() => {
    if (!expires) return;
    const timer = setTimeout(() => setTime(Date.now()), Math.max(0, Date.parse(expires) - Date.now()) + 50);
    return () => clearTimeout(timer);
  }, [expires]);

  const locked = busy || loading || (!!account && (stale || !current));
  const count = current?.items.reduce((n, i) => n + i.quantity, 0) ?? 0;
  const close = () => setPanel(undefined);

  function openChat(open = true) {
    setChat(open);
    setChatting(open);
  }
  function showChat(open: boolean) {
    if (open === chat) return;
    if (open) chats.arrive();
    else chats.leave();
    openChat(open);
  }

  function go(next: View, details?: Parameters<typeof show>[1]) {
    close();
    if (window.innerWidth < 640) showChat(false);
    if (next === "Orders" && !account) return open();
    if (next === "Orders") reload();
    setPlaced(undefined);
    show(next, details);
    setSearch({ q: details?.q ?? "" });
    window.scrollTo(0, 0);
  }

  const browse = (filters: Filters = {}) => go("Explore", filters);
  // On Explore a new search keeps the filters already chosen there.
  const filters = view === "Explore" ? { ...url.filters, q: search.q.trim() } : {};

  function showCart() {
    if (!account) return open();
    setPanel("cart");
  }

  async function change(id: string, n: number) {
    if (!account) return open();
    if (locked || running.current || !current) return;
    if (
      n === 1 &&
      !current.items.some((i) => i.id === id) &&
      suggestion &&
      messages.some((m) => m.suggestion === suggestion && m.dishId === id)
    )
      return send("add it", { quiet: true });
    working(true);
    notify(undefined);
    setPlaced(undefined);
    setConfirmation(undefined);
    setSuggestion(undefined);
    review(undefined);
    const first = !current.items.some((i) => i.id === id);
    const name = menus?.flatMap((r) => r.dishes).find((d) => d.id === id)?.name ?? "Dish";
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
          if (event.error) notify(event);
          if (event.cart) {
            setCurrent(event.cart);
            if (first || !n) setToast(name + (n ? " added to cart" : " removed from cart"));
          }
        },
      );
    } catch (error) {
      if (!ended(error)) notify({ error: "Connection lost. Check your cart before retrying." });
    } finally {
      working(false);
      refresh();
    }
  }

  // `label` is what the chat shows when a button sent the text.
  async function send(
    text: string,
    { dish, again, quiet = false, label }: { dish?: string; again?: string; quiet?: boolean; label?: string } = {},
  ) {
    if (!text.trim() || running.current) return;
    if (!account) {
      setDraft(text);
      open();
      return;
    }
    if (text === draft) setDraft("");
    // Someone looking at the chat is still in it, however long ago it last moved.
    const talk = chat ? chats.now : chats.arrive();
    if (!quiet) openChat();
    working(true);
    notify(undefined);
    setConfirmation(undefined);
    setSuggestion(undefined);
    review(undefined);
    setMessages((lines) => [...lines, { text: label ?? text, mine: true }]);
    const resumed = talk.id === chats.now.id;
    const answering = resumed ? confirmation : undefined;
    const approving = !!answering && text !== "no";
    let answered = false;

    const report = (line: Update) => {
      setMessages((lines) => [...lines, line]);
      if (quiet && line.error) notify(line);
    };

    // Track activity updates for the live thinking pill
    const activityMap = new Map<number, Activity>();

    try {
      const asked = dish ? { dish } : again ? { again } : { text, confirmation: answering, suggestion: talk.suggestion };
      await stream(account.id, { ...asked, chat: talk.id }, (update) => {
        if (update.settings) reload();
        if (update.cart) {
          setCurrent(update.cart);
          if (update.cart.items.length) setPlaced(undefined);
        }
        if (update.suggestion) setSuggestion(update.suggestion);
        if (update.confirmation) {
          setConfirmation(update.confirmation);
          if (answering && update.review?.stage === "second") settle(answering, "again");
        }
        if (update.review) {
          review(update.review);
          // Store in quotes map so the in-chat card can render it
          if (update.review && update.confirmation) {
            setQuotesMap((prev) => {
              const next = new Map(prev);
              next.set(update.confirmation!, update.review!);
              return next;
            });
          }
        }

        if (update.activity) {
          // Update the live activity list for ThinkingPill
          activityMap.set(update.activity.id, update.activity);
          setLiveActivities(Array.from(activityMap.values()));
          // The message list gets them once the turn is over.
        } else if (update.error || update.text || update.choices) {
          answered = true;
          const line = { ...update, time: Date.now() };
          if (update.forgot) chats.forget([line]);
          else report(line);
          if (update.placed) {
            saw(update.placed.orderId, { status: "PLACED", updatedAt: new Date().toISOString() });
            if (answering) settle(answering, "confirmed");
            setPlaced({
              id: update.placed.orderId,
              name: quote?.restaurantName ?? "The kitchen",
              total: quote?.total ?? 0,
            });
          } else {
            if (answering && update.declined) settle(answering, "cancelled");
            const next = quiet ? aside(update) : undefined;
            if (next?.chat) openChat();
            else if (next) setToast(next.note);
          }
        }
      });
      if (!answered) throw Error();
    } catch (error) {
      setMessages((lines) => lines.filter((line) => !unfinished(line)));
      if (ended(error)) {
        if (!approving && !dish && !again && !quiet) setDraft(text);
      } else if (!approving)
        report({ error: "Connection lost. Check your cart before retrying." });
      else if (!answered)
        report({
          error: "Connection lost. Your order may have been placed. Check Orders before trying again.",
          orders: true,
        });
    } finally {
      setMessages((lines) => withSteps(lines, [...activityMap.values()]));
      working(false);
      refresh();
    }
  }

  function settle(id: string, outcome: Outcome) {
    setOutcomes((all) => ({ ...all, [id]: outcome }));
  }
  // The card's buttons say what the user would type, so the server applies the same checks.
  async function press(button: "confirm" | "cancel") {
    if (!confirmation || running.current) return;
    setPressed({ id: confirmation, button });
    await send(button === "confirm" ? "yes" : "no", {
      label: button === "cancel" ? "Cancel" : quote?.stage === "second" ? "Confirm again" : "Confirm order",
    });
    setPressed(undefined);
  }
  const previewActions = {
    confirm: () => void press("confirm"),
    cancel: () => void press("cancel"),
    edit: showCart,
    again: () => void send("preview", { label: "Preview again" }),
  };

  const orderAgain = (order: { id: string; name: string }) =>
    void send("Order again from " + order.name, { again: order.id });

  const actions: Actions = {
    cart: current,
    locked,
    change,
    menu: (restaurant) => go("Explore", { ...filters, restaurant }),
    ask: (text, dish) => send(text, { dish }),
  };

  const preview = () => send("preview", { quiet: true });
  function checkout() {
    go("Checkout");
    void preview();
  }

  function openCart() {
    go("Checkout");
    showChat(false);
  }

  const featured = menus?.filter((r) => r.is_open).sort((a, b) => b.rating - a.rating)[0];
  const city = profile?.city ?? data?.city;
  const home = () => go("Home");
  const tabs = [
    { name: "Discover" as const, go: home },
    { name: "Restaurants" as const, go: () => browse() },
    {
      name: "Featured Menu" as const,
      go: () => featured && go("Explore", { restaurant: featured.id }),
      disabled: !featured,
    },
    { name: "Orders" as const, go: () => go("Orders") },
  ];
  const tab: Tab | undefined =
    view === "Home"
      ? "Discover"
      : view === "Orders"
      ? "Orders"
      : selected && selected !== featured?.id
      ? undefined
      : selected
      ? "Featured Menu"
      : "Restaurants";

  const basket = (heading: boolean) => (
    <Basket
      actions={actions}
      menus={menus}
      budget={profile?.budget ?? 0}
      browse={() => browse()}
      checkout={checkout}
      heading={heading}
    />
  );

  const status = (waiting || stale || notice) && (
    <div className="wrap alerts">
      {waiting && (
        <p className="waiting" role="status">
          An assistant is waiting for your approval.
          <button className="link" onClick={() => { close(); approve(waiting); }}>
            Review order
          </button>
        </p>
      )}
      {stale && <p role="alert">Disconnected · Cart may be out of date</p>}
      {notice && (
        <p role="alert">
          {notice.error}
          {notice.orders && (
            <button className="link" onClick={() => go("Orders")}>Check Orders</button>
          )}
          <button className="link" onClick={() => notify(undefined)}>Dismiss</button>
        </p>
      )}
    </div>
  );

  const pending = loading || refreshing;
  const emptyState = (
    <div className="wrap page">
      {pending ? (
        <Skeleton />
      ) : (
        <Empty title="Couldn't load the menus">
          <p>Check your connection and try again.</p>
          <button onClick={reload}>Reload</button>
        </Empty>
      )}
    </div>
  );

  const login = (title: string, reason: string) => (
    <div className="wrap page">
      <Empty title={title}>
        <p>{reason}</p>
        <button onClick={() => open()}>Log in</button>
      </Empty>
    </div>
  );

  return (
    <>
      <a href="#main" className="skip">Skip to content</a>

      {view === "Checkout" ? (
        <CheckoutHeader
          back={() => go("Explore", { restaurant: current?.restaurantId ?? undefined })}
          home={home}
        />
      ) : (
        <Header
          tab={tab}
          tabs={tabs}
          city={city}
          signedIn={!!account}
          open={open}
          chooseCity={() => setPanel("location")}
          search={
            <HeaderSearch
              menus={menus}
              loading={loading || refreshing}
              search={search}
              type={(q) => setSearch({ q })}
              results={(q) => browse({ ...filters, q })}
              cuisine={(cuisine) => {
                if (view !== "Explore") return browse({ cuisine });
                browse({ ...filters, q: "" });
                setSearch({ cuisine });
              }}
              menu={(restaurant) => go("Explore", { ...filters, q: search.q.trim(), restaurant })}
            />
          }
          home={home}
          cart={<CartButton count={count} showCart={showCart} />}
        />
      )}

      <main id="main">
        {!panel && status}

        {view === "Home" && (
          <>
            <Hero
              city={city}
              menus={menus}
              browse={browse}
              ask={send}
              featured={featured && (() => go("Explore", { restaurant: featured.id }))}
            />
            <Moods browse={browse} />
            {menus ? (
              <Picks menus={menus} actions={actions} budget={profile?.budget} city={city} browse={browse} />
            ) : (
              emptyState
            )}
            <Cuisines browse={browse} />
            <p className="wrap note">
              Photos illustrate cuisines.
              {!account && " Delivery times use the city centre. Sign in for personalised results."}
            </p>
          </>
        )}

        {view === "Explore" &&
          (menus ? (
            <>
              <div hidden={!!venue}>
                <Explore
                  search={search}
                  set={setSearch}
                  reset={reset}
                  city={city}
                  menus={menus}
                  actions={actions}
                />
              </div>
              {venue && (
                <Menu
                  key={venue.id}
                  venue={venue}
                  actions={actions}
                  back={() => browse(filters)}
                  basket={
                    account ? (
                      basket(true)
                    ) : (
                      <>
                        <h2>Your cart</h2>
                        <p>Log in to add dishes and order.</p>
                        <button onClick={() => open()}>Log in to order</button>
                      </>
                    )
                  }
                />
              )}
            </>
          ) : (
            emptyState
          ))}

        {view === "Checkout" &&
          (account ? (
            <Checkout
              actions={actions}
              menus={menus}
              budget={profile?.budget ?? 0}
              quote={confirmation ? quote : undefined}
              placed={placed}
              busy={busy}
              preview={preview}
              answer={(text) => send(text, { quiet: true })}
              address={() => open()}
              browse={() => browse()}
              track={(order) => go("Orders", { order })}
            />
          ) : pending ? (
            emptyState
          ) : (
            login("Log in to check out", "Your cart is saved with your account.")
          ))}

        {view === "Orders" &&
          (account && data ? (
            <Tracking
              key={url.order}
              orders={data.orders}
              initial={url.order}
              tracker={tracker}
              again={orderAgain}
              busy={busy || loading}
              browse={() => browse()}
            />
          ) : pending || account ? (
            emptyState
          ) : (
            login("Track your order", "Log in to see your orders.")
          ))}
      </main>

      {view !== "Checkout" && (
        <Footer
          city={city}
          links={[
            ["Kitchens", () => browse()],
            ["Cart", showCart],
            ["Track order", () => go("Orders")],
          ]}
        />
      )}

      {count > 0 && venue && view === "Explore" && !chat && (
        <button className="mobileCart" onClick={showCart}>
          <ShoppingBag />
          {pieces(count)} · View cart <strong>₹{current?.total}</strong>
        </button>
      )}

      <Chat
        open={chat}
        toggle={showChat}
        city={city}
        offline={stale}
        busy={busy}
        sending={busy || loading}
        pinned={active && <LiveOrder key={active.id} order={active} track={() => go("Orders", { order: active.id })} />}
        welcome={
          !messages.length && (
            <Welcome
              key={"welcome " + chats.now.id}
              account={account}
              tracking={!!active}
              cart={current}
              before={chats.before}
              last={last && menus?.some((r) => r.id === last.restaurant) ? last : undefined}
              sending={busy || loading}
              send={send}
              viewCart={showCart}
              restore={chats.restore}
              dismiss={chats.dismiss}
              again={orderAgain}
            />
          )
        }
        draft={draft}
        setDraft={setDraft}
        send={send}
        changed={messages}
        activities={liveActivities}
        quick={
          <>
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
          </>
        }
      >
        <Thread
          key={"thread " + chats.now.id}
          messages={messages}
          menus={menus}
          actions={actions}
          suggestion={suggestion}
          confirmation={quote && confirmation}
          orders={(order) => go("Orders", { order })}
          statuses={tracker.statuses}
          busy={busy}
          quotes={quotesMap}
          outcomes={outcomes}
          pressed={pressed}
          time={time}
          previewActions={previewActions}
          openCart={openCart}
          answer={(text, label) => void send(text, { label })}
        />
      </Chat>

      <div className="toast" role="status">{toast}</div>

      {panel === "cart" && (
        <Panel title="Your cart" close={close} drawer>
          {status}
          {basket(false)}
        </Panel>
      )}
      {panel === "location" && (
        <Panel title="Delivery city" close={close}>
          <p>Estimates use the city centre until you sign in.</p>
          <div className="cities">
            {cities.map((c) => (
              <a key={c} href={"?city=" + c} aria-current={c === city ? "true" : undefined}>
                {c}
              </a>
            ))}
          </div>
        </Panel>
      )}
    </>
  );
}
