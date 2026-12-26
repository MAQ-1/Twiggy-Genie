import { cookies } from "next/headers";
import { z } from "zod";
import { genieTools } from "../server/genie-tools";
import { cart, maxDishes, menu } from "../server/mcp";
import { refusal, within } from "../server/policy";
import { Refusal } from "../server/refusal";
import { database } from "../server/account-http";
import { city } from "../server/catalogue";
import { atlasCatalogue } from "../server/search";
import type { Quote } from "../server/cart";
import type { ObjectId } from "mongodb";
import Home from "./home";

async function discovery(location: string | undefined) {
  const session = (await cookies()).get("__Host-twiggy")?.value;
  const selected = city.catch("Bengaluru").parse(location);
  try {
    // An ended session browses as a guest instead of losing the catalogue.
    const tools = session
      ? await genieTools(session, () => {}, AbortSignal.timeout(12000)).catch((error) => {
          if (error instanceof Refusal && error.status === 401) return null;
          throw error;
        })
      : null;
    const { restaurants, policy } = tools
      ? await tools.call(
          "search_restaurants",
          { includeClosed: true, limit: maxDishes },
          z.object({
            restaurants: z.array(menu),
            policy: cart.shape.policy,
          }),
        )
      : {
          restaurants: await atlasCatalogue(database()).searchRestaurants(
            { city: selected },
            { includeClosed: true },
          ),
          policy: null,
        };
    const venues = restaurants.map(({ id, name, city, cuisine, rating, is_open, dishes }) => ({
      id,
      name,
      city,
      cuisine,
      rating,
      is_open,
      dishes: dishes.map((d) => {
        const reason = policy && refusal(policy, d);
        const warning = !is_open
          ? "Restaurant closed"
          : reason === "allergen"
            ? "Contains an excluded allergen"
            : reason === "diet"
              ? "Outside your diet"
              : reason
                ? "Review your allergens"
                : policy && !within(d.price, policy.limits.price)
                  ? "Above your price limit"
                  : policy && !within(d.etaMinutes, policy.limits.minutes)
                    ? "Outside your time limit"
                    : "";
        return { ...d, warning };
      }),
    }));
    const history = tools
      ? await database()
          .collection<{ _id: string; owner: ObjectId; snapshot: Quote; placed: Date }>("orders")
          .find({ owner: tools.owner.userId })
          .sort({ placed: -1 })
          .limit(12)
          .toArray()
      : [];
    const orders = history.map(({ _id, placed, snapshot }) => ({
      id: _id,
      placed: placed.toISOString(),
      name: snapshot.restaurantName,
      total: snapshot.total,
      eta: snapshot.etaMinutes,
      restaurant: snapshot.restaurantId,
      address: snapshot.address.line + ", " + snapshot.address.city,
      items: snapshot.items.map(({ id, name, quantity, price }) => ({ id, name, quantity, price })),
    }));
    return { venues, orders, version: tools?.owner.version, city: tools?.owner.profile.city ?? selected };
  } catch {
    return null;
  }
}
export type Discovery = Awaited<ReturnType<typeof discovery>>;
export default async function Page({ searchParams }: { searchParams: Promise<{ city?: string }> }) {
  return <Home discovery={await discovery((await searchParams).city)} />;
}
