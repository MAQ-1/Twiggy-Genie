// What an evaluation report says about its cost and about the code it measured.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import type { Db, ObjectId } from "mongodb";
import type { Meter } from "../server/llm";

export type Call = Parameters<Meter>[0];
// A paid call reports its reservation first, then its real cost if the provider sent one.
export function recordCall(calls: Call[], event: Call) {
  const last = calls.at(-1);
  if (event.spent !== undefined && last && last.spent === undefined) calls[calls.length - 1] = event;
  else calls.push(event);
}
// `spent` is missing when any call's usage is unknown. `held` is what the ledger keeps either way.
export function addUp(calls: Call[]) {
  if (!calls.length) return;
  const sum = (pick: (call: Call) => number | undefined) => calls.reduce((total, call) => total + (pick(call) ?? 0), 0);
  const unknownCalls = calls.filter((call) => call.spent === undefined).length;
  return {
    calls: calls.length,
    unknownCalls,
    reserve: sum((c) => c.reserve),
    held: sum((c) => c.spent ?? c.reserve),
    inputRate: calls[0].inputRate,
    outputRate: calls[0].outputRate,
    prompt: sum((c) => c.prompt),
    completion: sum((c) => c.completion),
    ...(!unknownCalls && { spent: sum((c) => c.spent) }),
  };
}
export const estimate = (usage: ReturnType<typeof addUp>) =>
  !usage ? 0 : usage.spent === undefined ? null : usage.spent / 1e6;

const measured = ["scripts", "server"];
// Reads `git status --porcelain --untracked-files=all`. A new file matters only where the evaluation loads code.
export function changes(status: string) {
  return status
    .split(/\r?\n/)
    .filter((line) => line && (!line.startsWith("??") || measured.some((dir) => line.slice(3).startsWith(dir + "/"))));
}
export function sources(): [string, string][] {
  return measured.flatMap((dir) =>
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry): [string, string] => {
        const path = (entry.parentPath + "/" + entry.name).replaceAll("\\", "/");
        return [path, readFileSync(path, "utf8")];
      }),
  );
}
// The same on every system, whatever order files are listed in and however Git ends its lines.
export function hashSources(files: [string, string][]) {
  const hash = createHash("sha256");
  for (const [path, text] of [...files].sort(([a], [b]) => (a < b ? -1 : 1)))
    hash.update(path + "\0" + text.replaceAll("\r\n", "\n") + "\0");
  return hash.digest("hex");
}

// Its message is safe to print.
export class Stop extends Error {}
export function readOptions(args: string[]) {
  try {
    const { values } = parseArgs({
      args,
      options: { "dry-run": { type: "boolean" }, trial: { type: "boolean" }, deployed: { type: "string" } },
    });
    return { dryRun: !!values["dry-run"], trial: !!values.trial, deployed: values.deployed };
  } catch {
    throw new Stop("Unknown option. Use --dry-run, --trial or --deployed <commit>.");
  }
}
// Why a paid run may not start, or nothing.
export function refusal(options: ReturnType<typeof readOptions>, changed: string[]) {
  if (!options.deployed) return "Name the commit the deployed /mcp runs, with --deployed <commit>.";
  if (changed.length && !options.trial)
    return "The working tree has changes. Commit them, or add --trial to run without replacing the published report.";
}

// Removes everything a temporary account owns and returns how many records are left.
export async function removeAccount(db: Db, owner: ObjectId) {
  const owned = ["orders", "previews", "genieTurns"],
    single = ["accounts", "carts", "genie"];
  await Promise.all([
    ...owned.map((name) => db.collection(name).deleteMany({ owner })),
    ...single.map((name) => db.collection(name).deleteOne({ _id: owner })),
  ]);
  const left = await Promise.all([
    ...owned.map((name) => db.collection(name).countDocuments({ owner })),
    ...single.map((name) => db.collection(name).countDocuments({ _id: owner })),
  ]);
  return left.reduce((total, count) => total + count, 0);
}
