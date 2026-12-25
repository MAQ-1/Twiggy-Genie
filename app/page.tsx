import { cookies } from "next/headers";
import { z } from "zod";
import { genieTools } from "../server/genie-tools";
import { cart, menu } from "../server/mcp";
import { refusal, within } from "../server/policy";
import Home from "./home";

async function discovery() {
  const session = (await cookies()).get("__Host-twiggy")?.value;
  if (!session) return null;
  try {
    const tools = await genieTools(session, () => {}, AbortSignal.timeout(12000));
    const { restaurants, policy } = await tools.call("search_restaurants", {}, z.object({
      restaurants: z.array(menu), policy: cart.shape.policy,
    }));
    const venues = restaurants.filter(r => r.is_open).map(r => ({
      id: r.id, name: r.name, cuisine: r.cuisine, rating: r.rating,
      dishes: r.dishes.filter(d => !refusal(policy, d) &&
        within(d.price, policy.limits.price) && within(d.etaMinutes, policy.limits.minutes)),
    })).filter(r => r.dishes.length);
    return { venues, version: tools.owner.version, city: tools.owner.profile.city };
  } catch {
    return null;
  }
}

export type Discovery = Awaited<ReturnType<typeof discovery>>;

export default async function Page() {
  return <Home discovery={await discovery()} />;
}
