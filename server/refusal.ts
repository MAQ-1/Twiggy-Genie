import type { z } from "zod";

export class Refusal extends Error {
  constructor(readonly status: number, readonly reason: string, message: string) { super(message); }
}

type Issue = z.core.$ZodIssue;
function lines(issue: Issue, parent: PropertyKey[]): string[] {
  const path = [...parent, ...issue.path];
  if (issue.code === "invalid_union" && issue.errors.length)
    return [[...new Set(issue.errors.map(branch => branch.flatMap(i => lines(i, path)).join(", ")))].join(" or ")];
  // Zod names unknown keys, which are the client's own text.
  const text = issue.code === "unrecognized_keys" ? "Remove fields this request does not accept" : issue.message;
  return [(path.length ? path.join(".") + ": " : "") + text];
}
// Say which field is wrong and what it needs. Never repeat what the client sent.
export function explain(error: { issues: Issue[] }) {
  return [...new Set(error.issues.flatMap(issue => lines(issue, [])))].slice(0, 5)
    .map(line => line.replace(/[.]?$/, ".")).join(" ");
}
