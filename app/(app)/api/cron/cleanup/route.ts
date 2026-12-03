import { timingSafeEqual } from "node:crypto";
import { logAdminError } from "@/lib/admin-errors";
import { readEnv } from "@/lib/config";
import { runDailyRetention } from "@/lib/retention-run";

// The daily auto-delete for the online app (vercel.json). Vercel sends
// "Authorization: Bearer <CRON_SECRET>"; without that secret set, this does nothing.

function allowed(request: Request, secret: string): boolean {
  const sent = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  return sent.length === wanted.length && timingSafeEqual(sent, wanted);
}

export async function GET(request: Request): Promise<Response> {
  const secret = readEnv("CRON_SECRET");
  if (!secret) return Response.json({ error: "not set up" }, { status: 503 });
  if (!allowed(request, secret)) return Response.json({ error: "not allowed" }, { status: 401 });
  try {
    return Response.json(await runDailyRetention());
  } catch (error) {
    logAdminError("[cron] cleanup failed", {}, error);
    return Response.json({ error: "failed" }, { status: 500 });
  }
}
