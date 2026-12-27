import "server-only";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { ClientSession, Db, ObjectId } from "mongodb";
import { z } from "zod";
import { type edit, propose, needsSecond, progress, quote, reduces, reject, restarts, status, type Cart, type Quote } from "./cart";
import type { Account } from "./identity";

type Stage = "first" | "second";
type Preview = {
  _id: string;
  owner: ObjectId;
  checkoutKey: string;
  snapshot: Quote;
  expires: Date;
  stage: Stage;
  approved: boolean;
  // Set when Genie shows the preview, so only other clients' previews raise the approval banner.
  chat?: true;
};
type Order = {
  _id: string;
  owner: ObjectId;
  snapshot: Quote;
  placed: Date;
  cancelled: boolean;
  cancelledAt?: Date;
  // The preview that placed it. Above ₹2,000 this differs from the order ID.
  confirmationId?: string;
};

export const decision = z.strictObject({
  confirmationId: z.uuid(), stage: z.enum(["first", "second"]),
  accept: z.boolean(), acceptBudget: z.boolean(),
});
export const placement = z.strictObject({
  confirmationId: z.uuid().describe("Confirmation ID from preview_order, or the new one from confirm_again"),
  evaluation: decision.omit({ confirmationId: true }).optional()
    .describe("Simulated test accounts only. Personal accounts approve in Twiggy instead"),
});

function checkConsent(preview: Preview, input: Omit<z.infer<typeof decision>, "confirmationId">) {
  if (preview.stage !== input.stage) reject("stage", "This confirmation is at the " + preview.stage + " step. Review it, then send stage " + preview.stage + ".");
  if (input.accept && preview.snapshot.warnings.length && !input.acceptBudget)
    reject("budget", "Accept every warning in the preview, or change your order. Evaluation accounts accept them with acceptBudget: true.");
}

function show(preview: Preview) {
  const { snapshot, expires, stage, _id } = preview;
  return { ...snapshot, expires, stage, confirmationId: _id };
}

export function checkout(db: Db, now = Date.now, prefix = "") {
  const carts = db.collection<Cart>("carts");
  const previews = db.collection<Preview>("previews");
  const orders = db.collection<Order>("orders");
  const accounts = db.collection<Account & { checkoutVersion?: number }>("accounts");

  function transaction<T>(owner: ObjectId, run: (session: ClientSession, account: Account, cart: Cart) => Promise<T>) {
    return db.client.withSession(session => session.withTransaction(async () => {
      const account = await accounts.findOne({ _id: owner }, { session });
      if (!account) reject("unauthorized", "Sign in again.");
      const cart = await carts.findOne({ _id: owner }, { session }) ??
        { revision: 0, lines: [], restaurantId: null };
      return run(session, account, cart);
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } }));
  }

  async function guard(owner: ObjectId, version: number, session: ClientSession, clearLimits = false) {
    const result = await accounts.updateOne({ _id: owner, version },
      clearLimits
        ? { $set: { "rules.limits": {} }, $inc: { version: 1, checkoutVersion: 1 } }
        : { $inc: { checkoutVersion: 1 } }, { session });
    if (!result.matchedCount) reject("stale", "Review your current settings.");
  }

  function addToCart(owner: ObjectId, input: z.infer<typeof edit>) {
    return transaction(owner, async (session, account, cart) => {
      const next = propose(cart, input);
      // Placement locks and rechecks the menu. Locking here would queue everyone ordering from one restaurant.
      // A cart that starts again adds its dishes afresh, so it always gets the full checks.
      const result = await quote(db, session, account, next, false, !restarts(input) && reduces(cart, next), prefix);
      next.restaurantId = result.restaurantId;
      await guard(owner, account.version, session);
      const saved = await carts.replaceOne({ _id: owner, revision: cart.revision }, next,
        { session, upsert: cart.revision === 0 });
      if (!saved.matchedCount && !saved.upsertedCount) reject("stale", "Review your updated cart.");
      return result;
    });
  }

  function viewCart(owner: ObjectId) {
    return transaction(owner, (session, account, cart) => quote(db, session, account, cart, false, true, prefix));
  }

  function previewOrder(owner: ObjectId, revision: number, chat = false) {
    return transaction(owner, async (session, account, cart) => {
      if (cart.revision !== revision) reject("stale", "Review your updated cart.");
      if (!cart.lines.length) reject("empty", "Add a dish before checking out.");
      const snapshot = await quote(db, session, account, cart, false, false, prefix);
      const id = randomUUID();
      const preview: Preview = { _id: id, checkoutKey: id, owner, snapshot,
        expires: new Date(now() + 600000), stage: "first", approved: false,
        ...(chat ? { chat } : {}) };
      await previews.insertOne(preview, { session });
      return show(preview);
    });
  }

  async function pending(owner: ObjectId, id: string, session: ClientSession) {
    const preview = await previews.findOne({ _id: z.uuid().parse(id), owner }, { session });
    if (!preview) {
      const order = await orders.findOne({ owner, $or: [{ _id: id }, { confirmationId: id }] }, { session });
      if (order) reject("already_placed",
        "This order is already placed. Use track_order with order ID " + order._id + " instead of ordering again.");
    }
    if (!preview) reject("invalid_confirmation", "This confirmation is unavailable. Request a new preview.");
    if (preview.expires.getTime() <= now()) reject("expired", "Request a new preview.");
    return preview;
  }

  // The newest preview from another client that the signed-in user can still approve.
  async function waiting(owner: ObjectId, revision: number, version: number) {
    const preview = await previews.findOne({ owner, chat: { $exists: false }, approved: false,
      expires: { $gt: new Date(now()) }, "snapshot.revision": revision, "snapshot.policyVersion": version },
      { sort: { expires: -1 }, projection: { _id: 1 } });
    return preview?._id ?? null;
  }

  // Called exclusively by the session-authenticated account handler.
  function review(owner: ObjectId, id: string, answer?: z.infer<typeof decision>) {
    return transaction(owner, async (session, account, cart) => {
      if (account.kind !== "regular") reject("unauthorized", "Sign in to approve.");
      const preview = await pending(owner, id, session);
      if (answer && !answer.accept) {
        await previews.deleteOne({ _id: id, owner }, { session });
        return { declined: true };
      }
      if (cart.revision !== preview.snapshot.revision || account.version !== preview.snapshot.policyVersion)
        reject("stale", "Request a new preview after your changes.");
      if (!answer) return show(preview);
      checkConsent(preview, answer);
      await previews.updateOne({ _id: id, owner }, { $set: { approved: true } }, { session });
      return { approved: true };
    });
  }

  function placeOrder(owner: ObjectId, input: z.infer<typeof placement>) {
    const { confirmationId, evaluation } = placement.parse(input);
    return transaction(owner, async (session, account, cart) => {
      const preview = await pending(owner, confirmationId, session);
      if (account.kind === "eval" && evaluation) {
        checkConsent(preview, evaluation);
        if (!evaluation.accept) {
          await previews.deleteOne({ _id: confirmationId, owner }, { session });
          return { outcome: "declined" as const };
        }
      } else if (account.kind === "eval") {
        // The brief's clients send only the ID. It accepts the current step, but never a warning.
        if (preview.snapshot.warnings.length)
          reject("approval", "This preview has warnings. Ask the user, then resend this confirmationId with evaluation: { stage: \"" + preview.stage +
          "\", accept: true or false, acceptBudget: true or false }. acceptBudget: true accepts every preview warning.");
      } else if (evaluation || !preview.approved || account.kind !== "regular") {
        reject("approval", "Approve this step and any warnings before placing the order.");
      }
      const snapshot = await quote(db, session, account, cart, true, false, prefix);
      if (!isDeepStrictEqual(snapshot, preview.snapshot))
        reject("stale", "Your cart, settings or menu changed. Request a new preview.");
      const challenge = needsSecond(snapshot.total) && preview.stage === "first";
      const { price, minutes } = account.rules.limits;
      await guard(owner, account.version, session, !challenge && !!(price || minutes));
      const consumed = await previews.deleteOne({ _id: confirmationId, owner, expires: { $gt: new Date(now()) } }, { session });
      if (!consumed.deletedCount) reject("expired", "Request a new preview.");
      if (challenge) {
        const next: Preview = { ...preview, _id: randomUUID(), stage: "second", approved: false };
        await previews.insertOne(next, { session });
        return { outcome: "confirm_again" as const, ...show(next) };
      }
      const cleared = await carts.updateOne({ _id: owner, revision: snapshot.revision },
        { $inc: { revision: 1 }, $set: { lines: [], restaurantId: null } }, { session });
      if (!cleared.matchedCount) reject("stale", "Review your updated cart.");
      const orderId = preview.checkoutKey;
      await orders.insertOne({ _id: orderId, owner, snapshot, placed: new Date(now()), cancelled: false, confirmationId }, { session });
      return { outcome: "placed" as const, orderId };
    });
  }

  async function trackOrder(owner: ObjectId, orderId: string) {
    const order = await orders.findOne({ _id: z.uuid().parse(orderId), owner });
    if (!order) reject("unknown_order", "Check your order ID.");
    return { orderId, status: status(order.placed, order.cancelled, now()), placed: order.placed };
  }

  // The user's own orders, newest first, with what was bought and the current status.
  async function pastOrders(owner: ObjectId, orderId?: string) {
    const rows = await orders.find({ owner, ...(orderId && { _id: orderId }) }).sort({ placed: -1 }).limit(12).toArray();
    return rows.map((order) => {
      const { status, updatedAt } = progress(order, now());
      return { id: order._id, placed: order.placed, status, updatedAt, snapshot: order.snapshot };
    });
  }

  // Only the statuses of the same orders, for the live stream.
  async function statuses(owner: ObjectId) {
    const rows = await orders.find({ owner }).sort({ placed: -1 }).limit(12)
      .project<Pick<Order, "_id" | "placed" | "cancelled" | "cancelledAt">>({ placed: 1, cancelled: 1, cancelledAt: 1 }).toArray();
    return rows.map((order) => ({ orderId: order._id, ...progress(order, now()) }));
  }

  async function newestOrder(owner: ObjectId) {
    const order = await orders.findOne({ owner }, { sort: { placed: -1 }, projection: { _id: 1 } });
    return order?._id ?? null;
  }

  async function cancelOrder(owner: ObjectId, orderId: string) {
    const result = await orders.updateOne({ _id: z.uuid().parse(orderId), owner, cancelled: false,
      placed: { $gt: new Date(now() - 45000) } }, { $set: { cancelled: true, cancelledAt: new Date(now()) } });
    if (!result.modifiedCount) {
      const order = await trackOrder(owner, orderId);
      if (order.status !== "CANCELLED") reject("too_late", "Preparation has started. Cancellation is no longer possible.");
    }
    return { orderId, status: "CANCELLED" as const };
  }

  return { addToCart, viewCart, previewOrder, waiting, review, placeOrder, trackOrder, pastOrders, statuses, newestOrder, cancelOrder };
}
