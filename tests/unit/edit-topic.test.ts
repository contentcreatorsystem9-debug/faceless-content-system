import { beforeEach, describe, expect, it, vi } from "vitest";

// Admin → content plan → "Edit topic" (app/admin/clients/[id]/actions.ts editTopicAction) with fakes:
// admin only, only before the video is made, clears the client's approval of the old topic, and
// marks the client's open topic request as done. Plus the client dashboard helper hasOpenRequest.

const requireAdmin = vi.fn(async () => ({ id: "admin-1", email: "boss@example.com", isAdmin: true }));
let postRow: Record<string, unknown> | null;
const updates: { table: string; payload: Record<string, unknown>; filters: [string, string, unknown][] }[] = [];

function fakeDb() {
  return {
    from: (table: string) => ({
      select: () => {
        const q = { eq: () => q, maybeSingle: async () => ({ data: postRow, error: null }) };
        return q;
      },
      update: (payload: Record<string, unknown>) => {
        const entry = { table, payload, filters: [] as [string, string, unknown][] };
        updates.push(entry);
        const q = {
          eq: (col: string, val: unknown) => (entry.filters.push(["eq", col, val]), q),
          in: (col: string, val: unknown) => (entry.filters.push(["in", col, val]), q),
          select: () => q,
          then: (resolve: (v: { data: { id: string }[]; error: null }) => void) => resolve({ data: openRequests.map((id) => ({ id })), error: null }),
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
vi.mock("@/lib/admin-notify", () => ({ notifyClient: (...a: unknown[]) => notifyClient(...(a as [])), notifyAdmins: async () => 0 }));
let openRequests: string[] = [];

const { editTopicAction } = await import("@/app/(app)/admin/clients/[id]/actions");
const { hasOpenRequest } = await import("@/lib/customer-dashboard");

const POST = "41000000-0000-4000-8000-000000000001";
const idle = { status: "idle" as const, message: "" };
const form = (title: string, hook = "") => {
  const f = new FormData();
  f.set("title", title);
  f.set("hook", hook);
  return f;
};

beforeEach(() => {
  vi.clearAllMocks();
  updates.length = 0;
  postRow = { id: POST, brand_id: "brand-1", status: "planned", scripts: [] };
  openRequests = ["req-1"];
});

describe("Edit topic (admin)", () => {
  it("saves the new title and hook, clears the old approval, resolves the client's topic request", async () => {
    const out = await editTopicAction(POST, idle, form("Healthy diet for kids", "What should kids eat?"));
    expect(out).toMatchObject({ status: "ok" });
    expect(out.message).toContain("can approve it");
    const post = updates.find((u) => u.table === "posts")!;
    expect(post.payload).toEqual({ title: "Healthy diet for kids", hook: "What should kids eat?", plan_approved_at: null });
    expect(post.filters).toContainEqual(["in", "status", ["planned", "scripting", "script_review", "needs_you"]]);
    const resolved = updates.find((u) => u.table === "client_feedback")!;
    expect(resolved.payload).toMatchObject({ status: "resolved", resolved_by: "boss@example.com" });
    expect(resolved.filters).toEqual([["eq", "post_id", POST], ["eq", "kind", "plan_change"], ["eq", "status", "open"]]);
    // The client asked for it, so they hear that it is done.
    expect(notifyClient).toHaveBeenCalledWith(expect.objectContaining({ brandId: "brand-1", subject: "We changed the topic you asked about", path: "/dashboard/calendar" }));
  });

  it("no open request from the client: the topic is saved, but no email", async () => {
    openRequests = [];
    expect((await editTopicAction(POST, idle, form("Healthy diet for kids"))).status).toBe("ok");
    expect(notifyClient).not.toHaveBeenCalled();
  });

  it("with a script already written: saved, and the admin is told to rewrite the script", async () => {
    postRow = { id: POST, brand_id: "brand-1", status: "script_review", scripts: [{ id: "s1" }] };
    const out = await editTopicAction(POST, idle, form("Healthy diet for kids"));
    expect(out.message).toContain("Rewrite with AI");
  });

  it("refused once the video is being made, for a too-short title, or a bad id; nothing written", async () => {
    postRow = { id: POST, brand_id: "brand-1", status: "rendering", scripts: [{ id: "s1" }] };
    expect((await editTopicAction(POST, idle, form("Healthy diet for kids"))).status).toBe("error");
    postRow = { id: POST, brand_id: "brand-1", status: "planned", scripts: [] };
    expect((await editTopicAction(POST, idle, form("Hi"))).message).toContain("at least 3");
    expect((await editTopicAction("not-a-uuid", idle, form("Healthy diet for kids"))).status).toBe("error");
    expect(updates).toEqual([]);
  });
});

describe("hasOpenRequest (client dashboard)", () => {
  it("matches the post and the kind", () => {
    const open = [{ post_id: "p1", kind: "plan_change" }, { post_id: "p2", kind: "script_change" }];
    expect(hasOpenRequest(open, "p1", "plan_change")).toBe(true);
    expect(hasOpenRequest(open, "p1", "script_change")).toBe(false);
    expect(hasOpenRequest(open, "p3", "plan_change")).toBe(false);
  });
});
