import { appUrl } from "@/lib/site-config";

// The waitlist and contact forms send their answers to the app (it owns the database and the
// email), at /api/public/waitlist and /api/public/contact.

export type FormResult = { ok: true } | { ok: false; message: string };

export async function submitForm(path: "waitlist" | "contact", body: Record<string, string>): Promise<FormResult> {
  try {
    const response = await fetch(`${appUrl}/api/public/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, page: window.location.pathname }),
    });
    if (response.ok) return { ok: true };
    const data = (await response.json().catch(() => null)) as { message?: string } | null;
    return { ok: false, message: data?.message ?? "Something went wrong. Please try again in a minute." };
  } catch {
    return { ok: false, message: "We couldn't reach the server. Check your connection and try again." };
  }
}
