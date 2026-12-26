"use client";

import { Check, Monitor, Moon, Sun } from "lucide-react";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { choices, choose, listen, read, show } from "./theme";
import { useDismiss } from "./use-dismiss";

const options = { light: ["Light", Sun], dark: ["Dark", Moon], system: ["System", Monitor] } as const;

/** Keeps the page on the chosen theme. The first paint is handled by the script in the layout. */
export function ThemeSync() {
  useLayoutEffect(() => {
    // React's development mode clears the attribute the script set.
    show(false);
    return listen(() => show());
  }, []);
  return null;
}

export function ThemeSwitch() {
  const choice = useSyncExternalStore(listen, read, () => "system" as const);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useDismiss(box, open, () => setOpen(false));

  function close() {
    setOpen(false);
    button.current?.focus();
  }

  return (
    <div
      className="theme"
      ref={box}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) close();
      }}
    >
      <button
        ref={button}
        className="themeButton"
        aria-label={"Theme, " + options[choice][0]}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Sun className="sun" />
        <Moon className="moon" />
      </button>
      {open && (
        <div className="themeMenu" role="group" aria-label="Theme">
          {choices.map((name) => {
            const [label, Icon] = options[name];
            return (
              <button
                key={name}
                aria-pressed={name === choice}
                onClick={() => {
                  choose(name);
                  close();
                }}
              >
                <Icon />
                {label}
                {name === choice && <Check />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
