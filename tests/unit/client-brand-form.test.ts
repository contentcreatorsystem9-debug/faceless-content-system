import { beforeEach, describe, expect, it, vi } from "vitest";

// Client → Your brand → "Send to the team" (app/dashboard/brand/actions.ts) with fakes:
// only the signed-in client's own brand is written, never after they approved a profile,
// the team's autopilot setting is never changed, a profile draft is made and the team emailed.

const requireUser = vi.fn(async () => ({ id: "client-1", email: "client@x.example", isAdmin: false }));
const isClientPreview = vi.fn(async () => false);
const notifyAdmins = vi.fn(async () => 1);
const runClaudeTask = vi.fn(async () => ({ profile_md: "x".repeat(250), pillars: [] }));
const saveBrandVersion = vi.fn(async () => 1);
const getBrand = vi.fn(async () => ({ id: "brand-1" }));
const redirect = vi.fn((to: string) => {
  throw new Error(`REDIRECT ${to}`);
});

let brandRow: Record<string, unknown> | null;
const updates: { payload: Record<string, unknown>; filters: [string, unknown][] }[] = [];
const selects: [string, unknown][][] = [];

function fakeDb() {
  return {
    from: () => ({
      select: () => {
        const filters: [string, unknown][] = [];
        const q = {
          eq: (col: string, val: unknown) => (filters.push([col, val]), q),
          order: () => q,
          limit: () => q,
          maybeSingle: async () => (selects.push(filters), { data: brandRow, error: null }),
        };
        return q;
      },
      update: (payload: Record<string, unknown>) => {
        const entry = { payload, filters: [] as [string, unknown][] };
        updates.push(entry);
        const q = {
          eq: (col: string, val: unknown) => (entry.filters.push([col, val]), q),
          then: (resolve: (v: { error: null }) => void) => resolve({ error: null }),
        };
        return q;
      },
    }),
  };
}

vi.mock("@/lib/auth", () => ({ requireUser: () => requireUser() }));
vi.mock("@/lib/customer-preview", () => ({ isClientPreview: () => isClientPreview() }));
vi.mock("@/lib/admin-notify", () => ({ notifyAdmins: (...a: unknown[]) => notifyAdmins(...(a as [])) }));
vi.mock("@/lib/claude", () => ({ runClaudeTask: (...a: unknown[]) => runClaudeTask(...(a as [])) }));
vi.mock("@/lib/brand-versions", () => ({ saveBrandVersion: (...a: unknown[]) => saveBrandVersion(...(a as [])) }));
vi.mock("@/lib/brands", () => ({ getBrand: () => getBrand() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => fakeDb() }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => redirect(to) }));

const { submitClientBrandAction } = await import("@/app/(app)/dashboard/brand/actions");

function goodForm(): FormData {
  const f = new FormData();
  f.set("name", "Dr. Ali Raza Clinic");
  f.set("niche", "doctor");
  f.set("audience", "Parents in Lahore");
  f.set("offers", "Free first check-up");
  f.set("tone", "Calm and kind");
  f.set("sound_greeting", "Assalam o alaikum");
  f.set("sound_phrases", "Simple steps");
  f.set("sound_never_say", "Miracle cure");
  for (const n of [1, 2, 3]) f.set(`sample_${n}`, `Writing sample number ${n} with enough words in it.`);
  f.append("posting_days", "1");
  f.append("posting_days", "3");
  f.set("posts_per_week", "2");
  f.set("language", "en");
  f.set("autopilot_level", "full_autopilot"); // a client must never be able to set this
  return f;
}

const idle = { status: "idle" as const, message: "" };

beforeEach(() => {
  vi.clearAllMocks();
  updates.length = 0;
  selects.length = 0;
  brandRow = { id: "brand-1", name: "Dr. Ali Raza Clinic", profile_approved_at: null };
});

describe("client brand form", () => {
  it("saves the answers on the client's OWN brand, keeps autopilot, drafts a profile, emails the team", async () => {
    await expect(submitClientBrandAction(idle, goodForm())).rejects.toThrow("REDIRECT /dashboard/brand?sent=first");
    expect(selects[0]).toContainEqual(["owner_id", "client-1"]);
    expect(updates).toHaveLength(1);
    expect(updates[0].filters).toEqual([["id", "brand-1"], ["owner_id", "client-1"]]);
    expect(updates[0].payload).toMatchObject({ niche: "doctor", audience: "Parents in Lahore", profile_sent_at: null });
    expect(updates[0].payload.client_form_submitted_at).toEqual(expect.any(String));
    expect(updates[0].payload).not.toHaveProperty("autopilot_level");
    expect(updates[0].payload).not.toHaveProperty("owner_id");
    expect(updates[0].payload).not.toHaveProperty("is_managed");
    expect(saveBrandVersion).toHaveBeenCalledTimes(1);
    expect(notifyAdmins).toHaveBeenCalledWith(expect.objectContaining({ kind: "admin_notice", brandId: "brand-1" }));
  });

  it("sending again (answers already sent) says 'updated' so the client sees the right pop-up", async () => {
    brandRow = { id: "brand-1", name: "X", profile_approved_at: null, client_form_submitted_at: "2026-12-01T10:00:00Z" };
    await expect(submitClientBrandAction(idle, goodForm())).rejects.toThrow("REDIRECT /dashboard/brand?sent=updated");
    expect(notifyAdmins).toHaveBeenCalledWith(expect.objectContaining({ subject: "Brand form updated: Dr. Ali Raza Clinic" }));
  });

  it("a profile draft that fails still saves the answers and tells the team to press Write profile", async () => {
    runClaudeTask.mockRejectedValueOnce(new Error("Groq is down"));
    await expect(submitClientBrandAction(idle, goodForm())).rejects.toThrow("REDIRECT");
    expect(updates).toHaveLength(1);
    const alert = (notifyAdmins.mock.calls[0] as unknown as [{ lines: string[] }])[0];
    expect(alert.lines.join(" ")).toContain("Write profile");
  });

  it("refused: preview mode, missing answers, an approved profile, or no brand of their own", async () => {
    isClientPreview.mockResolvedValueOnce(true);
    expect(await submitClientBrandAction(idle, goodForm())).toMatchObject({ status: "error", message: "Preview mode is read-only." });

    const empty = new FormData();
    expect(await submitClientBrandAction(idle, empty)).toMatchObject({ status: "error", message: "Please fix the answers marked below." });

    brandRow = { id: "brand-1", name: "X", profile_approved_at: "2026-12-01T10:00:00Z" };
    expect((await submitClientBrandAction(idle, goodForm())).message).toContain("already approved");

    brandRow = null;
    expect((await submitClientBrandAction(idle, goodForm())).message).toContain("not ready");
    expect(updates).toEqual([]);
    expect(runClaudeTask).not.toHaveBeenCalled();
  });
});
