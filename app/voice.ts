// The parts of the browser's speech recognition used here. TypeScript doesn't ship these types.
export type Recognizer = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};

const unheard = "I didn't catch that. Tap the mic and try again.";
const unavailable = "Voice isn't available in this browser right now. You can type instead.";
const notes: Record<string, string> = {
  "no-speech": unheard,
  "not-allowed": "Microphone access is blocked. Allow it in your browser's site settings, or type instead.",
  "audio-capture": "No microphone found. You can type instead.",
};
// The server accepts messages up to this length.
const longest = 400;

/**
 * Listens for one message. `end` runs exactly once. It gets text only when the browser marked every word
 * final, so a half-heard sentence is never sent. Cancelling, errors and silence end without text.
 */
export function listen(
  recognizer: Recognizer,
  on: { ready: () => void; heard: (text: string) => void; end: (result: { text?: string; note?: string }) => void },
  patience = 12000,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let over = false;
  let text = "";
  let complete = false;

  function end(result: { text?: string; note?: string }) {
    if (over) return;
    over = true;
    clearTimeout(timer);
    on.end(result);
  }
  function abandon(note?: string) {
    if (over) return;
    end({ note });
    recognizer.abort();
  }
  // Some browsers never report the end, which would leave the microphone looking active.
  function wait() {
    clearTimeout(timer);
    timer = setTimeout(() => abandon(unheard), patience);
  }

  recognizer.lang = "en-IN";
  recognizer.continuous = false;
  recognizer.interimResults = true;
  recognizer.onstart = () => {
    if (over) return;
    wait();
    on.ready();
  };
  recognizer.onresult = ({ results }) => {
    if (over) return;
    wait();
    const parts = Array.from(results);
    text = parts.map((part) => part[0].transcript.trim()).filter(Boolean).join(" ");
    complete = parts.every((part) => part.isFinal);
    on.heard(text);
  };
  recognizer.onerror = ({ error }) => end({ note: error === "aborted" ? undefined : (notes[error] ?? unavailable) });
  recognizer.onend = () => {
    if (!text || !complete) end({ note: unheard });
    else if (text.length > longest) end({ note: "That was too long to send. Try a shorter message." });
    else end({ text });
  };
  try {
    recognizer.start();
  } catch {
    end({ note: unavailable });
  }

  return {
    /** Stop listening and use what was said. */
    finish() {
      if (over) return;
      wait();
      recognizer.stop();
    },
    /** Stop listening and forget what was said. */
    cancel: () => abandon(),
  };
}
