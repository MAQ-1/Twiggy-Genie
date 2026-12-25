import type { Update } from "./stream";

const key = "twiggy-chat";
const limit = 60;
export const unfinished = ({ activity }: Update) =>
  activity?.state === "Pending" || activity?.state === "Running";

// Keep the conversation for this tab only. Consent is never restored, so an old preview can't be approved.
export function save(account: string, messages: Update[], storage: Storage = sessionStorage, suggestion?: string) {
  const lines = messages.slice(-limit).map((line) => ({ ...line, review: undefined, cart: undefined }));
  try {
    storage.setItem(key, JSON.stringify({ account, lines, suggestion }));
  } catch {
    // Storage can be full or blocked. The chat still works.
  }
}
export function load(account: string, storage: Storage = sessionStorage): Update[] {
  try {
    const saved = JSON.parse(storage.getItem(key) ?? "null");
    if (saved?.account !== account) return [];
    const lines: Update[] = saved.lines;
    const last = lines.at(-1);
    const done = lines.filter((line) => !unfinished(line));
    if (last?.mine || last?.activity)
      done.push({
        error: "This reply was interrupted. Check your cart and Orders before trying again.",
        orders: true,
      });
    return done;
  } catch {
    return [];
  }
}
// The server still checks that this suggestion is current before using it.
export function suggested(account: string, storage: Storage = sessionStorage): string | undefined {
  try {
    const saved = JSON.parse(storage.getItem(key) ?? "null");
    return saved?.account === account ? saved.suggestion : undefined;
  } catch {}
}
export function clear() {
  try {
    sessionStorage.removeItem(key);
  } catch {}
}
