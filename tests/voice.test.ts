import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { listen, type Recognizer } from "../app/voice";

function setup(patience?: number) {
  const calls: string[] = [];
  const heard: string[] = [];
  const ends: { text?: string; note?: string }[] = [];
  const mic: Recognizer = {
    lang: "", continuous: true, interimResults: false,
    onstart: null, onresult: null, onerror: null, onend: null,
    start: () => void calls.push("start"),
    stop: () => void calls.push("stop"),
    abort: () => void calls.push("abort"),
  };
  const session = listen(mic, { ready: () => calls.push("ready"), heard: (text) => heard.push(text), end: (r) => ends.push(r) }, patience);
  const say = (...parts: [string, boolean][]) =>
    mic.onresult!({ results: parts.map(([transcript, isFinal]) => ({ isFinal, 0: { transcript } })) });
  return { mic, session, calls, heard, ends, say };
}

test("only a finished sentence is sent, once, after the microphone closes", () => {
  const { mic, heard, ends, say } = setup();
  mic.onstart!();
  say(["do paneer", false]);
  say(["do paneer roll", true], [" add karo", true]);
  assert.deepEqual(heard, ["do paneer", "do paneer roll add karo"]);
  assert.equal(ends.length, 0);
  mic.onend!();
  mic.onend!();
  assert.deepEqual(ends, [{ text: "do paneer roll add karo" }]);
});

test("a partial, silent or overlong recording is never sent", () => {
  for (const parts of [[["yes", false]], [["add two", true], ["dosas", false]], [["  ", true]], [["a".repeat(401), true]], []] as [string, boolean][][]) {
    const { mic, ends, say } = setup();
    mic.onstart!();
    if (parts.length) say(...parts);
    mic.onend!();
    assert.equal(ends.length, 1);
    assert.equal(ends[0].text, undefined);
    assert(ends[0].note);
  }
});

test("cancelling discards even a finished sentence and anything that arrives later", () => {
  const { mic, session, calls, ends, say } = setup();
  mic.onstart!();
  say(["yes", true]);
  session.cancel();
  mic.onerror!({ error: "aborted" });
  say(["yes", true]);
  mic.onend!();
  session.cancel();
  assert.deepEqual(ends, [{ note: undefined }]);
  assert.deepEqual(calls, ["start", "ready", "abort"]);
});

test("errors explain what to do and never send", () => {
  for (const [error, note] of [["not-allowed", /blocked/], ["audio-capture", /No microphone/], ["no-speech", /didn't catch/], ["network", /type instead/]] as const) {
    const { mic, ends, say } = setup();
    say(["yes", true]);
    mic.onerror!({ error });
    mic.onend!();
    assert.equal(ends.length, 1);
    assert.equal(ends[0].text, undefined);
    assert.match(ends[0].note!, note);
  }
});

test("a browser that never reports the end is switched off", async () => {
  const { mic, session, calls, ends, say } = setup(20);
  mic.onstart!();
  say(["yes", true]);
  session.finish();
  await wait(80);
  assert.equal(calls.at(-1), "abort");
  assert.equal(ends.length, 1);
  assert.equal(ends[0].text, undefined);
});
