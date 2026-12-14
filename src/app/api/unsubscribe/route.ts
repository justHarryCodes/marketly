import { limitByIp } from "@/lib/request";
import { setSubscription } from "@/lib/subscribers";

/** One-click unsubscribe, called by the mail app itself (List-Unsubscribe-Post). */
export async function POST(request: Request) {
  const token = new URL(request.url).searchParams.get("t") ?? "";
  try {
    await limitByIp("unsubscribe", 60, 600);
  } catch {
    return new Response("Slow down", { status: 429 });
  }
  if (/^[a-f0-9]{32}$/.test(token)) await setSubscription(token, false);
  return new Response("Unsubscribed");
}
