import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

// Name every file here. Older Node versions don't expand tests/*.test.ts on Windows and then run nothing.
const files = readdirSync("tests").filter((name) => name.endsWith(".test.ts")).map((name) => "tests/" + name);
if (!files.length) throw Error("No tests found");
process.exitCode = spawnSync(process.execPath, [...process.execArgv, "--test", ...process.argv.slice(2), ...files], { stdio: "inherit" }).status ?? 1;
