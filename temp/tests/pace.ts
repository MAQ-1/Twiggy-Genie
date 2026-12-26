// Holds Groq calls until the key's per-minute token limit has room, and notes what each model call returned.
export type Note = { provider: string; status: number; ms: number; input: number; output: number; cached: number; intent: string };
export function pace() {
  const real = globalThis.fetch;
  let notes: Note[] = [], waited = 0, room = 8000, at = Date.now(), requests = "unknown";
  let queue: Promise<unknown> = Promise.resolve();
  globalThis.fetch = async (url, init) => {
    const target = String(url instanceof Request ? url.url : url);
    if (!target.endsWith("/chat/completions")) return real(url, init);
    const isGroq = target.includes("groq");
    if (isGroq) {
      const need = Math.ceil(String(init?.body).length / 3.6) + 500;
      const start = Date.now();
      await (queue = queue.then(async () => {
        const now = Math.min(8000, room + ((Date.now() - at) / 60000) * 8000);
        if (now < need) await new Promise((r) => setTimeout(r, ((need - now) / 8000) * 60000));
        room = Math.min(8000, room + ((Date.now() - at) / 60000) * 8000) - need;
        at = Date.now();
      }));
      waited += Date.now() - start;
    }
    const begin = performance.now();
    // Waiting must not use up the app's own timeout.
    const send = () => real(url, isGroq ? { ...init, signal: AbortSignal.timeout(9000) } : init);
    let response = await send();
    // The per-minute limit is this key's, not the behaviour under test, so wait it out.
    for (let i = 0; isGroq && response.status === 429 && i < 3; i++) {
      const wait = Number(response.headers.get("retry-after") ?? 10);
      if (wait > 60) break;
      await new Promise((r) => setTimeout(r, wait * 1000 + 300));
      response = await send();
    }
    const body = await response.text();
    requests = response.headers.get("x-ratelimit-remaining-requests") ?? requests;
    // Trust the provider's own count of what is left this minute over the estimate.
    const left = Number(response.headers.get("x-ratelimit-remaining-tokens") ?? NaN);
    if (isGroq && Number.isFinite(left)) { room = left; at = Date.now(); }
    let usage: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } } = {}, intent = body.slice(0, 300);
    if (isGroq) {
      try { const data = JSON.parse(body); usage = data.usage ?? {}; intent = data.choices?.[0]?.message?.content ?? intent; } catch {}
    } else {
      intent = "";
      for (const line of body.split("\n").filter((l) => l.startsWith("data: {"))) {
        const event = JSON.parse(line.slice(6));
        if (event.usage) usage = event.usage;
        intent += event.choices?.[0]?.delta?.tool_calls?.[0]?.function?.arguments ?? "";
      }
    }
    intent = intent.replace(/"\w+":null,?/g, "").replace(/\s+/g, " ");
    notes.push({ provider: isGroq ? "groq" : "paid", status: response.status, ms: Math.round(performance.now() - begin), input: usage.prompt_tokens ?? 0, output: usage.completion_tokens ?? 0, cached: usage.prompt_tokens_details?.cached_tokens ?? 0, intent });
    return new Response(body, { status: response.status, headers: response.headers });
  };
  return {
    reset() { notes = []; waited = 0; },
    waited: () => waited,
    calls: () => notes,
    left: () => requests,
    notes: () => notes.map((n) => `\n    [${n.provider} ${n.status} ${n.ms}ms in ${n.input} (${n.cached} cached) out ${n.output}] ${n.intent}`).join(""),
  };
}
