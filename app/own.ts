import type { Discovery } from "./(site)/page";

type Account = { id: string; version: number; profile: { city: string } };
/**
 * The page data, only when it was made for whoever is signed in now. Null means it is still loading.
 * Versions and cities repeat between accounts, so the owner has to match as well.
 */
export function own(data: Discovery, account?: Account | null): Discovery {
  if (!account) return data?.owner === undefined ? data : null;
  return data?.owner === account.id && data.version === account.version && data.city === account.profile.city ? data : null;
}
