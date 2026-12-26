export const key = "twiggy-theme";
export const choices = ["light", "dark", "system"] as const;
export type Choice = (typeof choices)[number];

const query = "(prefers-color-scheme: dark)";

/** Runs in <head>, before anything is painted, so a reload never flashes the other theme. */
export const boot = `(function(){var c;try{c=localStorage.getItem("${key}")}catch(e){}document.documentElement.dataset.theme=c==="dark"||(c!=="light"&&matchMedia("${query}").matches)?"dark":"light"})()`;

// Kept only when the browser blocks storage, so the choice still lasts until the page closes.
let unsaved: Choice | undefined;

export function read(): Choice {
  try {
    const saved = localStorage.getItem(key);
    const known = choices.find((choice) => choice === saved);
    if (known) return known;
  } catch {}
  return unsaved ?? "system";
}

const paint = () => {
  const choice = read();
  document.documentElement.dataset.theme =
    choice === "system" ? (matchMedia(query).matches ? "dark" : "light") : choice;
};

/** Puts the current choice on the page, fading between the themes unless the user prefers less motion. */
export function show(fade = true) {
  if (!fade || !document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return paint();
  // The browser skips the fade in a hidden tab or when another starts. The theme still changes.
  document.startViewTransition(paint).ready.catch(() => {});
}

export function choose(choice: Choice) {
  try {
    localStorage.setItem(key, choice);
    unsaved = undefined;
  } catch {
    unsaved = choice;
  }
  window.dispatchEvent(new Event(key));
}

/** Calls back when the choice changes here or in another tab, or when the device changes its theme. */
export function listen(changed: () => void) {
  const device = matchMedia(query);
  const stored = (event: StorageEvent) => (event.key === key || event.key === null) && changed();
  window.addEventListener(key, changed);
  window.addEventListener("storage", stored);
  device.addEventListener("change", changed);
  return () => {
    window.removeEventListener(key, changed);
    window.removeEventListener("storage", stored);
    device.removeEventListener("change", changed);
  };
}
