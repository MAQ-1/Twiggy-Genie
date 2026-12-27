"use client";

import { useRouter } from "next/navigation";
import type { Discovery } from "./(site)/page";
import { Panel } from "./ui";
import Genie from "./genie";
import { clear } from "./history";
import { own } from "./own";
import { AccountError, checkAccount } from "./stream";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import type { Profile, Rules, effective } from "../server/policy";

type Account = {
  id: string;
  profile: Profile;
  rules: Rules;
  policy: ReturnType<typeof effective>;
  hasToken: boolean;
  version: number;
};
export const cities = ["Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune"];
const diets = { veg: "Vegetarian", jain: "Jain", eggetarian: "Eggetarian", nonveg: "Non-vegetarian" };

function ProfileFields({ value,city }: { value?: Profile;city?:string }) {
  return <>
    <label>Delivery address<input name="addressLine" required maxLength={300}
      autoComplete="street-address" defaultValue={value?.addressLine} /></label>
    <div className="pair">
      <label>City<select name="city" defaultValue={value?.city??city}>
        {cities.map(city => <option key={city}>{city}</option>)}
      </select></label>
      <label>Diet<select name="diet" defaultValue={value?.diet}>
        {Object.entries(diets).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
    </div>
    <details open={!!value?.address}>
      <summary>Delivery coordinates (optional)</summary>
      <p>Without both coordinates, delivery estimates use the city centre.</p>
      <div className="pair">
        <label>Latitude<input name="lat" type="number" step="any" min="-90" max="90" defaultValue={value?.address?.lat} /></label>
        <label>Longitude<input name="lng" type="number" step="any" min="-180" max="180" defaultValue={value?.address?.lng} /></label>
      </div>
    </details>
    <label className="allergens">Allergens, separated by commas<input name="allergens" placeholder="Nuts, milk…"
      defaultValue={value?.allergens.join(", ").replaceAll("_"," ")} /></label>
    <small>We check dairy, gluten, soy, peanuts, tree nuts, eggs and shellfish.</small>
    <label>Default budget (₹)<input name="budget" type="number" min="0" required defaultValue={value?.budget} /></label>
  </>;
}

async function request(action: string, data = {}, account?: string) {
  const response = await fetch("/api/account", {
    method: "POST", headers: { "Content-Type": "application/json", ...(account && { "X-Twiggy-Account": account }) },
    body: JSON.stringify({ action, ...data }),
  }).catch(() => { throw new Error("Could not reach Twiggy. Check your connection and try again."); });
  const result = await response.json().catch(() => ({ message: "Twiggy is unavailable. Try again shortly." }));
  if (action === "read" && response.status === 401) return null;
  if (account) checkAccount(result.reason);
  if (!response.ok) throw new Error(result.message);
  return result;
}

type Review = import("../server/cart").Quote & {
  confirmationId: string; stage: "first" | "second"; expires: string;
};

function CheckoutReview({ account, ended, initial }: {
  account: string; ended: (error: unknown) => boolean; initial?: Review;
}) {
  const [preview, setPreview] = useState<Review | null>(initial ?? null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setNotice("");
    try {
      await task();
    } catch (error) {
      if (!ended(error)) setNotice(error instanceof Error ? error.message : "Try again.");
    } finally { setBusy(false); }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const accept = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "yes";
    void run(async () => {
      if (!preview) return setPreview(await request("review", { confirmationId: data.get("confirmationId") }, account));
      await request("decide", { confirmationId: preview.confirmationId, stage: preview.stage,
        accept, acceptBudget: data.has("budget") }, account);
      setNotice(accept ? "Approved. Return to your assistant to continue checkout." : "Declined. Your cart is unchanged.");
      setPreview(null);
    });
  }

  return <section>
    {!initial && <h2>Review checkout</h2>}
    {(preview || !initial) && <form onSubmit={submit}>
      {!preview ? <>
        <label>Confirmation ID from your assistant<input spellCheck={false} autoComplete="off" required name="confirmationId" /></label>
        <div className="actions"><button disabled={busy}>Review order</button></div>
      </> : <>
        <h3>{preview.stage === "second" ? "Confirm again for orders above ₹2,000" : "Confirm your order"}</h3>
        <strong>{preview.restaurantName}</strong>
        {preview.items.map(item => <p key={item.id}>{item.quantity} × {item.name} ({item.id}) at ₹{item.price} each</p>)}
        <p>₹{preview.total} · {preview.etaMinutes} min · {preview.address.line}, {preview.address.city}</p>
        <small>Expires {new Date(preview.expires).toLocaleTimeString()}</small>
        {preview.warnings.map(w => <label key={w} className="check"><input type="checkbox" name="budget" required /> {w} I accept.</label>)}
        <div className="actions">
        <button value="yes" disabled={busy}>{preview.stage === "second" ? "Approve again" : "Approve checkout"}</button>
        <button formNoValidate disabled={busy} value="no" className="link">Decline</button>
        {!initial && <button type="button" disabled={busy} className="link" onClick={() => setPreview(null)}>Back</button>}
        </div>
      </>}
    </form>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}

export default function Home({ discovery }: { discovery: Discovery }) {
  const router = useRouter();
  const [draft, setDraft] = useState("");
  const [panel, setPanel] = useState(false);
  // Kept here because the page below starts again once the account loads.
  const [chatting, setChatting] = useState(false);
  // The order another assistant is waiting on.
  const [waiting, setWaiting] = useState<Review>();
  const [refreshing, startRefresh] = useTransition();
  const refresh = () => startRefresh(() => router.refresh());
  function open(signup = false) {
    setSignup(signup);
    setNotice("");
    setFailed("");
    setPanel(true);
  }
  function close() {
    setPanel(false);
    setWaiting(undefined);
    setToken("");
    setNotice("");
  }
  const [account, setAccount] = useState<Account | null>(null);
  const data = own(discovery, account);
  const [signup, setSignup] = useState(false);
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState("");
  const [token, setToken] = useState("");
  // A login or signup in progress, and why the last one failed.
  const [entering, setEntering] = useState(false);
  const [failed, setFailed] = useState("");
  const sending = useRef(false);
  useEffect(() => {
    request("read").then(setAccount).catch(() => setNotice("Could not load your profile. Please reload."))
      .finally(() => setBusy(false));
  }, []);

  function ended(error: unknown) {
    if (!(error instanceof AccountError)) return false;
    close();
    setChatting(false);
    if (error.reason === "account_changed") void reload("Switched to the account you signed in to in another tab.");
    else {
      setAccount(null);
      open();
      setNotice("Your session ended. Log in again.");
      refresh();
    }
    return true;
  }
  async function approve(confirmationId: string) {
    setNotice("");
    try {
      setWaiting(await request("review", { confirmationId }, account?.id));
    } catch (error) {
      if (!ended(error)) setNotice(error instanceof Error ? error.message : "Try again.");
    }
  }
  async function reload(message = "") {
    refresh();
    try {
      const next = await request("read");
      if (!next && account) return void ended(new AccountError("unauthorized"));
      setAccount(next);
      setNotice(message);
    } catch { setNotice("Could not load your profile. Check your connection and reload."); }
  }

  async function send(action: string, data = {}) {
    if (sending.current) return;
    sending.current = true;
    setEntering(action === "login" || action === "signup");
    setFailed("");
    setBusy(true);
    setNotice("");
    try {
      const result = await request(action, data, account?.id);
      if (["logout", "login", "signup"].includes(action)) {
        if (action === "logout") {
          setDraft("");
          setChatting(false);
          clear();
        }
        close();
        setSignup(false);
      }
      refresh();
      setToken(result.token ?? "");
      setAccount(action === "logout" ? null : result);
      setNotice(({ profile: "Profile saved.", limits: "Limits saved.", clarify: "Allergens updated.",
        reset: "Chat restrictions cleared.", revoke: "Token revoked.", logout: "Signed out." } as Record<string, string>)[action] ?? "");
    } catch (error) {
      if (!ended(error)) {
        const message = error instanceof Error ? error.message : "Try again.";
        if (action === "login" || action === "signup") setFailed(message);
        else setNotice(message);
      }
    } finally {
      sending.current = false;
      setEntering(false);
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { email, password, allergens, budget, lat, lng, ...rest } = Object.fromEntries(new FormData(event.currentTarget));
    if (!account && !signup) return void send("login", { email, password });
    if (!!lat !== !!lng) return setNotice("Enter both coordinates or leave both blank.");
    const profile = { ...rest, budget: Number(budget), allergens: split(allergens),
      address: lat ? { lat: Number(lat), lng: Number(lng) } : undefined };
    if (account) void send("profile", { profile, version: account.version });
    else void send("signup", { email, password, profile });
  }

  function split(value: FormDataEntryValue | null) {
    return String(value ?? "").split(",").map(name => name.trim()).filter(Boolean);
  }

  const status = <div role="status">{busy && !entering ? "Please wait…" : notice}</div>;
  return <>
    {!panel && status}
    {account && account.policy.unsupported.length > 0 && <p role="alert">
      Twiggy cannot check for {account.policy.unsupported.join(", ")}. Ordering is paused until you clarify your allergens.
      <button className="link" onClick={()=>open()}>Edit restrictions</button>
    </p>}
    <Genie draft={draft} setDraft={setDraft} chatting={chatting} setChatting={setChatting} key={account?.id ?? "guest"} account={account ?? undefined} cities={cities}
      data={data}
      loading={busy} refreshing={refreshing} open={open} approve={id => void approve(id)} ended={ended}
      reload={() => void reload()} />
    {waiting && account && <Panel title="Approve checkout" close={close}>
      <CheckoutReview key={waiting.confirmationId} initial={waiting} account={account.id} ended={ended} />
    </Panel>}
    {panel && <Panel title={account ? "Your profile" : signup ? "Create an account" : "Welcome back"} close={close}>
      {status}
      {!account && <p>{draft ? "Your message is saved here. Sign in to send it to Genie." : "Sign in for local menus and recommendations that fit your diet."}</p>}
      <fieldset disabled={busy}>
      <section>
        <form onSubmit={submit} key={account ? "profile" : signup ? "signup" : "login"}>
          {!account && <>
            <label>Email<input name="email" spellCheck={false} type="email" autoComplete="username" required /></label>
            <label>Password<input name="password" type="password" minLength={12} maxLength={256}
              autoComplete={signup ? "new-password" : "current-password"} required /></label>
            {signup && <small>Use at least 12 characters.</small>}
          </>}
          {(account || signup) && <ProfileFields value={account?.profile} city={data?.city} />}
          {failed && <p role="alert">{failed}</p>}
          <div className="actions"><button aria-busy={entering}>{entering ? <><span className="spin" />{signup ? "Creating account…" : "Logging in…"}</>
            : account ? "Save profile" : signup ? "Create account" : "Log in"}</button></div>
        </form>
        {!account && <button className="link" onClick={() => { setSignup(!signup); setNotice(""); setFailed(""); }}>
          {signup ? "Already registered? Log in" : "New to Twiggy? Create account"}</button>}
      </section>
      {account && <>
        {!!data?.orders.length&&<details><summary>Recent orders</summary>{data.orders.map(o=><p key={o.id}>{o.name} · ₹{o.total} · {new Date(o.placed).toLocaleDateString()}<small>{o.items.map(i=>i.quantity+" × "+i.name).join(", ")}</small></p>)}</details>}
        <section>
          <h2>Ordering restrictions</h2>
          <p>Every dish must satisfy {account.policy.diets.map(d => diets[d]).join(" and ")} rules.
            {account.policy.excluded.length > 0 && " Excludes " + account.policy.excluded.join(", ").replaceAll("_"," ") + "."}</p>
          {account.rules.diets.length + account.rules.allergens.length > 0 && <>
            <p>Added in chat or by an assistant: {[...account.rules.diets.map(d => diets[d]), ...account.rules.allergens].join(", ").replaceAll("_"," ")}.
              Clearing these keeps your saved diet and allergens.</p>
            <button type="button" onClick={() => {
              if (window.confirm("Clear the diets and allergens added in chat? Your saved profile still applies."))
                void send("reset", { version: account.version });
            }}>Clear chat restrictions</button>
          </>}
          {!!account.rules.allergens.length && <form key={"chat"+account.version} onSubmit={event => {
            event.preventDefault();
            void send("clarify", { version: account.version, allergens: split(new FormData(event.currentTarget).get("chat")) });
          }}>
            <label>Additional conversation allergens<input name="chat" defaultValue={account.rules.allergens.join(", ").replaceAll("_"," ")} /></label>
            <button>Update conversation allergens</button>
          </form>}
          <form key={account.version} onSubmit={event => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            const limits = Object.fromEntries(["price", "minutes"].filter(k => fields.get(k)).map(k =>
              [k, { value: Number(fields.get(k)), inclusive: fields.get(k+"Mode") === "inclusive" }]));
            void send("limits", { limits, version: account.version });
          }}>
            <p>These limits apply across clients. Leave a field blank to remove its limit.</p>
            {(["price", "minutes"] as const).map(key => <div className="pair" key={key}>
              <label>{key === "price" ? "Cart total (₹)" : "Delivery (min)"}
                <input type="number" name={key} min="0" step="any" defaultValue={account.rules.limits[key]?.value} /></label>
              <label>Comparison<select name={key+"Mode"} defaultValue={account.rules.limits[key]?.inclusive ? "inclusive" : "strict"}>
                <option value="strict">Under</option><option value="inclusive">Up to</option>
              </select></label>
            </div>)}
            <button>Save limits</button>
          </form>
        </section>
        <details><summary>Review checkout from another assistant</summary><CheckoutReview account={account.id} ended={ended} /></details>
        <details><summary>Personal MCP token</summary>
          <p>{account.hasToken ? "Active. Regenerating immediately disables your previous token." : "No active token."}</p>
          <p>Connect a Streamable HTTP client to this server and send the header with every request. <a href="/docs/mcp/connect" target="_blank">Read the setup guide</a>.</p>
          <label>Server URL<input readOnly value={window.location.origin + "/mcp"} onFocus={e => e.target.select()} /></label>
          <label>Header<input readOnly value="Authorization: Bearer <your token>" onFocus={e => e.target.select()} /></label>
          {token && <label>Copy now. This token is shown only once.<input readOnly value={token} onFocus={e => e.target.select()} /></label>}
          <div className="inline">
            {token && <button onClick={() => navigator.clipboard.writeText(token).then(() => setNotice("Token copied."))
              .catch(() => setNotice("Select the token and copy it manually."))}>Copy token</button>}
            <button onClick={() => { if (!account.hasToken || window.confirm("Disable the old token and generate a new one?")) void send("issue"); }}>{account.hasToken ? "Regenerate token" : "Generate token"}</button>
            {account.hasToken && <button className="link" onClick={() => { if (window.confirm("Revoke your personal token?")) void send("revoke"); }}>Revoke token</button>}
          </div>
        </details>
        <button className="link" onClick={() => send("logout")}>Log out</button>
      </>}
      </fieldset>
    </Panel>}
  </>;
}
