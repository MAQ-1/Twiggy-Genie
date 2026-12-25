"use client";

import { GenieMark } from "./ui";

export default function ErrorPage() {
  return (
    <main className="wrap notice">
      <GenieMark />
      <h1>Something went wrong</h1>
      <p>Your cart and orders are saved. If you were ordering, check Orders before trying again.</p>
      <button onClick={() => window.location.reload()}>Reload</button>
      <button
        className="link"
        onClick={() => {
          window.history.replaceState(null, "", "/?view=orders");
          window.location.reload();
        }}
      >
        Check Orders
      </button>
    </main>
  );
}
