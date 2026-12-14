import "server-only";
import { cookies } from "next/headers";

/** Which affiliate or email campaign brought this browser here. Last click wins, 30 days. */
export const REF_COOKIE = "mk_ref";
export const CAMPAIGN_COOKIE = "mk_camp";
export const ATTRIBUTION_SECONDS = 30 * 86_400;

export async function readAttribution() {
  const jar = await cookies();
  const campaignId = jar.get(CAMPAIGN_COOKIE)?.value;
  return {
    refCode: jar.get(REF_COOKIE)?.value,
    campaignId: campaignId && /^[0-9a-f-]{36}$/i.test(campaignId) ? campaignId : undefined,
  };
}
