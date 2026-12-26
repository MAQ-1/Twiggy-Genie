import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { listen, type Recognizer } from "./voice";

function recognition() {
  const { SpeechRecognition, webkitSpeechRecognition } = window as unknown as Record<string, (new () => Recognizer) | undefined>;
  return SpeechRecognition ?? webkitSpeechRecognition;
}
const never = () => () => {};

/**
 * One spoken message at a time. Listening stops as soon as Genie is `blocked` by other work, so nothing said
 * before a preview appears can answer it. The user has to tap the mic again.
 */
export function useVoice(blocked: boolean, say: (text: string) => void) {
  const supported = useSyncExternalStore(never, () => !!recognition(), () => false);
  const session = useRef<ReturnType<typeof listen>>(undefined);
  const [state, setState] = useState<"off" | "starting" | "listening">("off");
  const [heard, setHeard] = useState("");
  const [note, setNote] = useState("");
  // Uses the latest confirmation and cart, not the ones from when the mic was tapped.
  const send = useEffectEvent(say);
  const [said, setSaid] = useState<{ text: string }>();

  useEffect(() => {
    if (said) send(said.text);
  }, [said]);
  useEffect(() => {
    if (blocked) session.current?.cancel();
  }, [blocked]);
  useEffect(() => () => session.current?.cancel(), []);

  function start() {
    const Recognition = recognition();
    if (!Recognition || blocked) return;
    session.current?.cancel();
    setHeard("");
    setNote("");
    setState("starting");
    session.current = listen(new Recognition(), {
      ready: () => setState("listening"),
      heard: setHeard,
      end({ text, note = "" }) {
        setState("off");
        setNote(note);
        if (text) setSaid({ text });
      },
    });
  }

  return {
    supported,
    state,
    heard,
    note,
    start,
    finish: () => session.current?.finish(),
    cancel: () => session.current?.cancel(),
    clear: () => setNote(""),
  };
}
