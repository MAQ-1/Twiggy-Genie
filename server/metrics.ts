import "server-only";
import type { Db } from "mongodb";
import type { Trace } from "./llm";

// One row per chat turn for cost and latency reports. No account, message or dish is stored.
export type Metric = Trace & {
  at: Date;
  expires: Date;
  action: string;
  tools: number;
  retrieved: number;
  contextTokens: number;
  ms: number;
  failed: boolean;
};
let ready: Promise<unknown> | undefined;
export async function record(db: Db, metric: Omit<Metric, "at" | "expires">) {
  const rows = db.collection<Metric>("genieMetrics");
  await (ready ??= rows.createIndex({ expires: 1 }, { expireAfterSeconds: 0 }).catch(() => (ready = undefined)));
  const at = new Date();
  await rows.insertOne({ ...metric, at, expires: new Date(at.getTime() + 30 * 86_400_000) });
}

export function summarize(rows: Metric[]) {
  const calls = rows.flatMap((row) => row.calls);
  const sorted = (values: number[]) => [...values].sort((a, b) => a - b);
  const latency = (values: number[]) => {
    const ms = sorted(values);
    return ms.length
      ? { average: Math.round(ms.reduce((a, b) => a + b, 0) / ms.length), p50: ms[Math.floor(ms.length / 2)], p95: ms[Math.min(ms.length - 1, Math.floor(ms.length * 0.95))] }
      : null;
  };
  const provider = (name: "groq" | "paid") => {
    const mine = calls.filter((call) => call.provider === name);
    const sum = (key: "input" | "output" | "reasoning" | "cached" | "spent") => mine.reduce((n, call) => n + call[key], 0);
    return {
      calls: mine.length, failed: mine.filter((call) => !call.ok).length,
      input: sum("input"), cached: sum("cached"), output: sum("output"), reasoning: sum("reasoning"),
      rupees: sum("spent") / 1e6, latency: latency(mine.filter((call) => call.ok).map((call) => call.ms)),
    };
  };
  const withModel = rows.filter((row) => row.calls.length);
  const reasons: Record<string, number> = {};
  for (const row of withModel) reasons[row.reason ?? "unknown"] = (reasons[row.reason ?? "unknown"] ?? 0) + 1;
  return {
    turns: rows.length,
    withoutModel: rows.length - withModel.length,
    failed: rows.filter((row) => row.failed).length,
    callsPerModelTurn: withModel.length ? calls.length / withModel.length : 0,
    fallbacks: withModel.filter((row) => /^(?:groq|paid) /.test(row.reason ?? "")).length,
    retrievals: rows.filter((row) => row.retrieved).length,
    toolCalls: rows.reduce((n, row) => n + row.tools, 0),
    reasons,
    groq: provider("groq"),
    paid: provider("paid"),
    turnLatency: { withoutModel: latency(rows.filter((row) => !row.calls.length).map((row) => row.ms)), withModel: latency(withModel.map((row) => row.ms)) },
  };
}
