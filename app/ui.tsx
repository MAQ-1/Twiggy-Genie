import { useEffect, useRef, type ReactNode } from "react";

const paths = {
  send: "M12 20V4m-7 7 7-7 7 7",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  back: "M20 12H4m7 7-7-7 7-7",
  close: "m6 6 12 12M6 18 18 6",
  sliders: "M3 7h4m4 0h10M3 17h10m4 0h4M7 4v6m10 4v6",
  bag: "M4 7h16l1 14H3L4 7Zm5 2V6a3 3 0 0 1 6 0v3",
  person: "M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 7 0 0 1 16 0",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2",
  leaf: "M20 3C17 7 4 3 4 13a7 7 0 0 0 7 7c10 0 10-12 9-17ZM3 21l11-11",
  flame: "M10 2c1 6-6 8-6 13a8 7 0 0 0 16 0c0-4-1-6-3-8 0 3-2 4-2 4s1-5-5-9Z",
  pin: "M19 10q0 5-7 12Q5 15 5 10a7 7 0 1 1 14 0ZM14 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  menu: "M3 3v5q0 4 3 4t3-4V3M6 3v18M19 21V3q-5 2-5 12h5",
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

export function GenieMark() {
  return <svg className="mark" width="72" height="72" viewBox="0 0 84 80" aria-hidden="true">
    <path fill="currentColor" d="M38 2C45 2 43 22 54 29S77 34 77 41 58 46 50 55 45 79 37 79 32 61 22 53 0 48 0 40 16 35 25 25 31 2 38 2"/>
    <path d="M29 36v5m17-5v5m-14 6q6 6 12-1" fill="none" stroke="white" strokeWidth="3.8" strokeLinecap="round"/>
    <path fill="currentColor" d="M68 0Q69 12 80 13 69 14 68 26 66 15 56 13 67 11 68 0M12 55Q13 63 21 64 13 65 12 73 11 65 3 64 11 63 12 55"/>
  </svg>;
}

export function Panel({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} onCancel={close} aria-label={title}>
    <div className="row panelTop"><h2>{title}</h2><button className="plain" onClick={close} aria-label="Close"><Icon name="close"/></button></div>
    {children}
  </dialog>;
}
