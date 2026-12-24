"use client";

import Genie from "./genie";
import { useEffect, useState, type FormEvent } from "react";
import type { Profile, Rules, effective } from "../server/policy";

type Account = {
  profile: Profile;
  rules: Rules;
  policy: ReturnType<typeof effective>;
  hasToken: boolean;
  version: number;
};
const cities = ["Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune"];
const diets = { veg: "Vegetarian", jain: "Jain", eggetarian: "Eggetarian", nonveg: "Non-vegetarian" };

function ProfileFields({ value }: { value?: Profile }) {
  return <>
    <label>Delivery address<input name="addressLine" required maxLength={300}
      autoComplete="street-address" defaultValue={value?.addressLine} /></label>
    <div className="pair">
      <label>City<select name="city" defaultValue={value?.city}>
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
    <label>Allergens, separated by commas<input name="allergens" placeholder="e.g. nuts, milk"
      defaultValue={value?.allergens.join(", ")} /></label>
    <small>We check dairy, gluten, soy, peanuts, tree nuts, eggs and shellfish.</small>
    <label>Default budget (₹)<input name="budget" type="number" min="0" required defaultValue={value?.budget} /></label>
  </>;
}

async function request(action: string, data = {}) {
  const response = await fetch("/api/account", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...data }),
  });
  const result = await response.json();
  if (action === "read" && response.status === 401) return null;
  if (!response.ok) throw new Error(result.message);
  return result;
}

type Review = import("../server/cart").Quote & {
  confirmationId: string; stage: "first" | "second"; expires: string;
};

function CheckoutReview() {
  const [preview, setPreview] = useState<Review | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const accept = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "yes";
    setBusy(true);
    setNotice("");
    try {
      if (!preview) {
        setPreview(await request("review", { confirmationId: data.get("confirmationId") }));
      } else {
        await request("decide", { confirmationId: preview.confirmationId, stage: preview.stage,
          accept, acceptBudget: data.has("budget") });
        setNotice(accept ? "Approved. Return to your assistant to continue checkout." : "Declined. Your cart is unchanged.");
        setPreview(null);
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Try again.");
    } finally { setBusy(false); }
  }

  return <section>
    <h2>Review checkout</h2>
    <form onSubmit={submit}>
      {!preview ? <>
        <label>Confirmation ID from your assistant<input required name="confirmationId" /></label>
        <button disabled={busy}>Review order</button>
      </> : <>
        <h3>{preview.stage === "second" ? "Confirm again for orders above ₹2,000" : "Confirm your order"}</h3>
        <strong>{preview.restaurantName}</strong>
        {preview.items.map(item => <p key={item.id}>{item.quantity} × {item.name} ({item.id}) at ₹{item.price} each</p>)}
        <p>₹{preview.total} · {preview.etaMinutes} min · {preview.address.line}, {preview.address.city}</p>
        <small>Expires {new Date(preview.expires).toLocaleTimeString()}</small>
        {preview.warnings.map(w => <label key={w}><input style={{width:"auto"}} type="checkbox" name="budget" required /> {w} I accept.</label>)}
        <button value="yes" disabled={busy}>{preview.stage === "second" ? "Approve again" : "Approve checkout"}</button>
        <button formNoValidate disabled={busy} value="no" className="link">Decline</button>
        <button type="button" disabled={busy} className="link" onClick={() => setPreview(null)}>Back</button>
      </>}
    </form>
    {notice && <p role="status">{notice}</p>}
  </section>;
}

export default function Home() {
  const [account, setAccount] = useState<Account | null>(null);
  const [signup, setSignup] = useState(false);
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState("");
  const [token, setToken] = useState("");
  useEffect(() => {
    request("read").then(setAccount).catch(() => setNotice("Could not load your profile. Please reload."))
      .finally(() => setBusy(false));
  }, []);

  async function send(action: string, data = {}) {
    setBusy(true);
    setNotice("");
    try {
      const result = await request(action, data);
      if (action === "logout") setSignup(false);
      setToken(result.token ?? "");
      setAccount(action === "logout" ? null : result);
      setNotice(({ profile: "Profile saved.", limits: "Limits saved.", clarify: "Allergens updated.",
        revoke: "Token revoked.", logout: "Signed out." } as Record<string, string>)[action] ?? "");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Try again.");
    } finally { setBusy(false); }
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

  return <main>
    <header><div className="brand"><svg width="54" height="48" viewBox="0 0 112 96" fill="none" aria-hidden="true">
      <path d="M10 52a46 46 0 0 0 92 0Z" fill="#bf421f" />
      <path d="M38 41c-11-13 14-16 4-31m19 31c-9-9 7-13 4-22" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      <path d="M88 3q1 16 16 17-15 1-16 17-1-16-16-17Q87 19 88 3" fill="#e09418" />
    </svg>Twiggy Genie</div>
    {account && <button className="link" disabled={busy} onClick={() => send("logout")}>Log out</button>}</header>
    <div role="status">{busy ? "Please wait…" : notice}</div>
    {account && account.policy.unsupported.length > 0 && <p role="alert">
      Twiggy cannot check for {account.policy.unsupported.join(", ")}. Ordering is paused until you clarify your allergens.
    </p>}
    <fieldset disabled={busy}>
      {account && <Genie reload={()=>{void request("read").then(setAccount).catch(()=>setNotice("Reload to check your limits."));}} />}
      {account && <CheckoutReview />}
      <section>
        <h1>{account ? "Your profile" : signup ? "Create an account" : "Welcome back"}</h1>
        <form onSubmit={submit} key={account ? "profile" : signup ? "signup" : "login"}>
          {!account && <>
            <label>Email<input name="email" type="email" autoComplete="username" required /></label>
            <label>Password<input name="password" type="password" minLength={12} maxLength={256}
              autoComplete={signup ? "new-password" : "current-password"} required /></label>
            {signup && <small>Use at least 12 characters.</small>}
          </>}
          {(account || signup) && <ProfileFields value={account?.profile} />}
          <button>{account ? "Save profile" : signup ? "Create account" : "Log in"}</button>
        </form>
        {!account && <button className="link" onClick={() => { setSignup(!signup); setNotice(""); }}>
          {signup ? "Already registered? Log in" : "New to Twiggy? Create account"}</button>}
      </section>
      {account && <>
        <section>
          <h2>Ordering restrictions</h2>
          <p>Every dish must satisfy {account.policy.diets.map(d => diets[d]).join(" and ")} rules.
            {account.policy.excluded.length > 0 && " Excludes " + account.policy.excluded.join(", ") + "."}</p>
          {!!account.rules.allergens.length && <form key={"chat"+account.version} onSubmit={event => {
            event.preventDefault();
            void send("clarify", { version: account.version, allergens: split(new FormData(event.currentTarget).get("chat")) });
          }}>
            <label>Additional conversation allergens<input name="chat" defaultValue={account.rules.allergens.join(", ")} /></label>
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
        <section>
          <h2>Personal MCP token</h2>
          <p>{account.hasToken ? "Active. Regenerating immediately disables your previous token." : "No active token."}</p>
          {token && <><label>Copy now. This token is shown only once.<input readOnly value={token} onFocus={e => e.target.select()} /></label>
            <button onClick={() => navigator.clipboard.writeText(token).then(() => setNotice("Token copied."))
              .catch(() => setNotice("Select the token and copy it manually."))}>Copy token</button></>}
          <button onClick={() => send("issue")}>{account.hasToken ? "Regenerate token" : "Generate token"}</button>
          {account.hasToken && <button className="link" onClick={() => send("revoke")}>Revoke token</button>}
        </section>
      </>}
    </fieldset>
  </main>;
}
