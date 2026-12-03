import { corsHeaders, handleWaitlist } from "@/lib/public-forms";
import { publicFormDeps } from "@/lib/public-forms-deps";

// Public (no login): called by the merged landing site. Saves with the secret key, never
// reads anything back, and only grants browser permission to same-origin posts.
const MAX_BYTES = 12_000;

const headersFor = (request: Request) => {
  const origin = request.headers.get("origin");
  return corsHeaders(origin, origin === new URL(request.url).origin);
};

export async function OPTIONS(request: Request) {
  return new Response(null, { status: 204, headers: headersFor(request) });
}

export async function POST(request: Request) {
  const headers = headersFor(request);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) {
    return Response.json({ ok: false, message: "That message is too long." }, { status: 413, headers });
  }
  let raw: unknown = null;
  try {
    raw = await request.json();
  } catch {
    raw = null;
  }
  const outcome = await handleWaitlist(raw, publicFormDeps());
  return Response.json(outcome.body, { status: outcome.status, headers });
}
