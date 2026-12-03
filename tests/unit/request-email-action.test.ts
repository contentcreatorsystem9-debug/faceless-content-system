import { beforeEach, describe, expect, it, vi } from "vitest";

// Admin → client → Requests → "Email client" (app/admin/clients/[id]/feedback-actions.ts) with
// fakes: only a resolved request, only once, and the claim is freed when no email went out.

const requireAdmin = vi.fn(async () => ({ id: "admin-1", email: "boss@example.com", isAdmin: true }));
let row: Record<string, unknown> | null;
let claimable = true;
const updates: { payload: Record<string, unknown>; filters: string[] }[] = [];

function fakeDb() {
  return {
    from: () => ({
      select: () => {
        const q = { eq: () => q, maybeSingle: async () => ({ data: row, error: null }) };
        return q;
      },
      update: (payload: Record<string, unknown>) => {
        const entry = { payload, filters: [] as string[] };
        updates.push(entry);
        const q = {
          eq: (col: string) => (entry.filters.push(`eq:${col}`), q),
          is: (col: string) => (entry.filters.push(`is:${col}`), q),
          select: async () => ({ data: claimable ? [{ id: "r1" }] : [], error: null }),
          then: (resolve: (v: { error: null }) => void) => resolve({ error: null }),
        };
        return q;
      },
    }),
  };
}

vi.mock("@/lib/auth", () => ({ requireAdmin: () => requireAdmin() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => fakeDb() }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const notifyClient = vi.fn(async () => true);
vi.mock("@/lib/admin-notify", () => ({ notifyClient: (...a: unknown[]) => notifyClient(...(a as [])) }));

const { emailClientAboutRequestAction } = await import("@/app/(app)/admin/clients/[id]/feedback-actions");
const ID = "51000000-0000-4000-8000-000000000001";

beforeEach(() => {
  vi.clearAllMocks();
  updates.length = 0;
  claimable = true;
  row = { id: ID, brand_id: "brand-1", kind: "script_change", message: "Shorter please", status: "resolved", notified_at: null, posts: { title: "Fever myths" } };
});

describe("Email client (Requests tab)", () => {
  it("resolved + not emailed: claims the request, then emails the client with their note", async () => {
    expect(await emailClientAboutRequestAction(ID)).toMatchObject({ status: "ok" });
    expect(updates[0].payload).toHaveProperty("notified_at");
    expect(updates[0].filters).toContain("is:notified_at");
    expect(notifyClient).toHaveBeenCalledWith(
      expect.objectContaining({ brandId: "brand-1", subject: "Your script has been updated", path: "/dashboard/scripts", quote: "Shorter please" }),
    );
  });

  it("refused while the request is still open, after it was emailed, or on a double click", async () => {
    row = { ...row!, status: "open" };
    expect((await emailClientAboutRequestAction(ID)).message).toContain("Resolve the request first");
    row = { ...row!, status: "resolved", notified_at: "2026-12-01T10:00:00Z" };
    expect((await emailClientAboutRequestAction(ID)).message).toContain("already emailed");
    row = { ...row!, notified_at: null };
    claimable = false;
    expect((await emailClientAboutRequestAction(ID)).message).toContain("already emailed");
    expect(notifyClient).not.toHaveBeenCalled();
  });

  it("no email went out (client not invited): the claim is freed so the button works again", async () => {
    notifyClient.mockResolvedValueOnce(false);
    expect((await emailClientAboutRequestAction(ID)).status).toBe("error");
    expect(updates.at(-1)!.payload).toEqual({ notified_at: null });
  });

  it("approvals and bad ids get no email", async () => {
    row = { ...row!, kind: "plan_approved" };
    expect((await emailClientAboutRequestAction(ID)).status).toBe("error");
    expect((await emailClientAboutRequestAction("nope")).status).toBe("error");
    expect(notifyClient).not.toHaveBeenCalled();
  });
});
