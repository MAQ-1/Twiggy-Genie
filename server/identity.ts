import "server-only";
import { checkout, decision } from "./checkout";
import { Refusal } from "./refusal";
import * as crypto from "node:crypto";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { isDeepStrictEqual, promisify } from "node:util";
import { argon2id } from "@noble/hashes/argon2";
import { MongoServerError, type Db, type Filter, type ObjectId, type UpdateFilter, type WithId } from "mongodb";
import { z } from "zod";
import { effective, evalRequest, limits, profile, tighten, type Profile, type Rules } from "./policy";

const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const secret = () => randomBytes(32).toString("base64url");
// Node 24, which Vercel runs, has a native Argon2id that takes under 0.1 s and leaves the event loop free.
// The JavaScript version takes seconds, so it only serves older local Node versions.
// Both give the same hash, so an account made with one can log in with the other.
const native = "argon2" in crypto ? promisify(crypto.argon2) : undefined;
export async function passwordHash(message: string, nonce: string, derive: typeof native | null = native): Promise<Buffer> {
  if (derive)
    return derive("argon2id", { message, nonce, memory: 65536, passes: 3, parallelism: 4, tagLength: 32 });
  return Buffer.from(argon2id(Buffer.from(message), Buffer.from(nonce), { m: 65536, t: 3, p: 4, dkLen: 32 }));
}

export const lifetime = 7 * 86400;
export type Account = {
  kind: "regular" | "eval";
  email?: string;
  password?: { salt: string; hash: string };
  session?: { digest: string; expires: Date };
  tokenDigest?: string;
  profile: Profile;
  rules: Rules;
  version: number;
};
export { Refusal } from "./refusal";

const unauthorized = () => new Refusal(401, "unauthorized", "Sign in again or check your credentials.");
export function sameAccount(expected: string | null | undefined, actual: ObjectId) {
  if (expected && expected !== actual.toHexString())
    throw new Refusal(409, "account_changed", "You signed in to another account in this browser. Nothing changed.");
}
const credentials = {
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(12).max(256),
};
const version = z.int().nonnegative();
export const actions = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("review"), confirmationId: z.uuid() }),
  decision.extend({ action: z.literal("decide") }),
  z.strictObject({ action: z.literal("signup"), ...credentials, profile }),
  z.strictObject({ action: z.literal("login"), ...credentials }),
  z.strictObject({ action: z.literal("profile"), profile, version }),
  z.strictObject({ action: z.literal("limits"), limits, version }),
  z.strictObject({ action: z.literal("clarify"), allergens: profile.shape.allergens, version }),
  z.strictObject({ action: z.literal("reset"), version }),
  z.strictObject({ action: z.enum(["read", "logout", "issue", "revoke"]) }),
]);

function initial(profile: Profile) {
  return { profile, version: 0, rules: { diets: [], allergens: [], limits: {} } };
}
function view(user: WithId<Account>) {
  const { _id, profile, rules, version } = user;
  return { id: _id.toHexString(), profile, rules, version, policy: effective(profile, rules), hasToken: !!user.tokenDigest };
}

export async function identity(db: Db) {
  const users = db.collection<Account>("accounts");
  const rates = db.collection<{ _id: string; count: number; expires: Date }>("identityRates");
  await Promise.all([
    ...["email", "session.digest", "tokenDigest"].map(key =>
      users.createIndex({ [key]: 1 }, { sparse: true, unique: true })),
    db.collection("previews").createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
    db.collection("previews").createIndex({ owner: 1, expires: -1 }),
    db.collection("orders").createIndex({ owner: 1, placed: -1 }),
    rates.createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
  ]);

  async function throttle(scope: string, source: string, max: number) {
    const window = Math.floor(Date.now() / 60000);
    const result = await rates.findOneAndUpdate({ _id: digest(scope + ":" + source + ":" + window) },
      { $inc: { count: 1 }, $setOnInsert: { expires: new Date((window + 2) * 60000) } },
      { upsert: true, returnDocument: "after" });
    if (!result || result.count > max) throw new Refusal(429, "rate_limit", "Try again in a minute.");
  }

  // Generous for an assistant placing several orders at once, low enough to stop a runaway client.
  async function admit(owner: ObjectId) {
    await throttle("mcp", owner.toHexString(), 240);
  }

  async function evaluate(input: unknown, source: string) {
    const profile = evalRequest.parse(input);
    await throttle("eval", source, 60);
    const token = secret();
    await users.insertOne({ ...initial(profile), kind: "eval", tokenDigest: digest(token) });
    return { token };
  }

  // A page left open in another tab names the account it shows, so it can't act on the one now signed in.
  async function browser(input: unknown, cookie: string | undefined, source: string, expected?: string | null) {
    const data = actions.parse(input);
    if (data.action === "signup" || data.action === "login") {
      await throttle("auth", source, 15);
      const { email, password } = data;
      const key = secret();
      const session = { digest: digest(key), expires: new Date(Date.now() + lifetime * 1000) };
      if (data.action === "signup") {
        const salt = secret();
        const hash = (await passwordHash(password, salt)).toString("hex");
        const account: Account = { ...initial(data.profile), kind: "regular", email, password: { salt, hash }, session };
        try {
          const { insertedId } = await users.insertOne(account);
          return { cookie: key, body: view({ ...account, _id: insertedId }) };
        } catch (error) {
          if (error instanceof MongoServerError && error.code === 11000)
            throw new Refusal(409, "unavailable", "Unable to register this email. Try signing in.");
          throw error;
        }
      }
      const account = await users.findOne({ kind: "regular", email });
      const hash = await passwordHash(password, account?.password?.salt ?? secret());
      if (!account?.password || !timingSafeEqual(hash, Buffer.from(account.password.hash, "hex"))) throw unauthorized();
      const updated = await users.findOneAndUpdate({ _id: account._id }, { $set: { session } }, { returnDocument: "after" });
      if (!updated) throw unauthorized();
      return { cookie: key, body: view(updated) };
    }
    if (!cookie) throw unauthorized();
    const owner: Filter<Account> = { kind: "regular", "session.digest": digest(cookie), "session.expires": { $gt: new Date() } };
    const current = await users.findOne(owner);
    if (!current) throw unauthorized();
    sameAccount(expected, current._id);
    if (data.action === "review" || data.action === "decide") {
      const result = await checkout(db).review(current._id, data.confirmationId,
        data.action === "decide" ? data : undefined);
      return { body: result };
    }
    if (data.action === "read") return { body: view(current) };
    let update: UpdateFilter<Account>;
    let token: string | undefined;
    switch (data.action) {
      case "logout": update = { $unset: { session: "" } }; break;
      case "issue":
        token = secret();
        update = { $set: { tokenDigest: digest(token) } };
        break;
      case "revoke": update = { $unset: { tokenDigest: "" } }; break;
      case "profile":
        update = { $set: { profile: data.profile }, $inc: { version: 1 } };
        break;
      case "clarify":
        update = { $set: { "rules.allergens": data.allergens }, $inc: { version: 1 } };
        break;
      // Only a signed-in user can relax restrictions picked up in chat or through MCP.
      case "reset":
        update = { $set: { "rules.diets": [], "rules.allergens": [] }, $inc: { version: 1 } };
        break;
      case "limits":
        update = { $set: { "rules.limits": data.limits }, $inc: { version: 1 } };
        break;
    }
    if ("version" in data) owner.version = data.version;
    const saved = await users.findOneAndUpdate(owner, update, { returnDocument: "after" });
    if (!saved) throw new Refusal(409, "stale", "Your settings changed. Reload to review them.");
    if (data.action === "logout") return { cookie: "", body: {} };
    return { body: { ...view(saved), token } };
  }

  async function bearer(header: string | null, change?: Parameters<typeof tighten>[1]) {
    const key = /^Bearer ([\w-]{43})$/i.exec(header ?? "")?.[1];
    if (!key) throw unauthorized();
    return authenticate({tokenDigest:digest(key)}, change);
  }

  async function sessionOwner(cookie:string, change?: Parameters<typeof tighten>[1]) {
    return authenticate({kind:"regular","session.digest":digest(cookie),"session.expires":{$gt:new Date()}}, change);
  }

  async function authenticate(filter:Filter<Account>, change?: Parameters<typeof tighten>[1]) {
    for (let attempt = 0; attempt < 5; attempt++) {
      let account = await users.findOne(filter);
      if (!account) throw unauthorized();
      if (change) {
        const rules = tighten(account.rules, change);
        // Repeating known restrictions must not invalidate a preview.
        if (!isDeepStrictEqual(rules, account.rules)) {
          account = await users.findOneAndUpdate({ ...filter, version: account.version },
            { $set: { rules }, $inc: { version: 1 } }, { returnDocument: "after" });
          if (!account) continue;
        }
      }
      return { userId: account._id, kind: account.kind, ...view(account) };
    }
    throw new Refusal(409, "stale", "Please retry your restrictions.");
  }
  return { browser, evaluate, bearer, sessionOwner, admit };
}
