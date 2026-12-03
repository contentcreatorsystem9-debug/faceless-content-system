// Audit fixes 27-32 (client approvals, request inbox, redo alerts, library, preview video).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const requireUser = vi.fn();
const rlsVideo = vi.fn();
const serverVideo = vi.fn();
const signedUrl = vi.fn(async (path: string, seconds: number, name?: string) => `https://storage.example/${path}?s=${seconds}${name ? `&download=${name}` : ""}`);

vi.mock("@/lib/auth", () => ({ requireUser: (next: string) => requireUser(next) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: () => rlsVideo() }) }) }) }),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => serverVideo() }) }) }),
  }),
}));
vi.mock("@/lib/video-store", () => ({ createVideoFiles: () => ({ signedUrl }) }));

const { GET } = await import("@/app/(app)/api/dashboard/videos/[id]/route");
const { notifyAdmins } = await import("@/lib/admin-notify");
const { customerVideoState, planFullyApproved } = await import("@/lib/customer-dashboard");
const { feedbackLabel, needsAction } = await import("@/lib/client-feedback-store");
const { NextRequest } = await import("next/server");

const VIDEO = "31000000-0000-4000-8000-00000000000a";
const call = (query = "") => GET(new NextRequest(`http://localhost/api/dashboard/videos/${VIDEO}${query}`), { params: Promise.resolve({ id: VIDEO }) });

beforeEach(() => {
  requireUser.mockReset();
  rlsVideo.mockReset();
  serverVideo.mockReset();
  signedUrl.mockClear();
  serverVideo.mockResolvedValue({ data: { final_path: "final/b/v.mp4", status: "ready", kind: "post" }, error: null });
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("32. the video link works in the admin preview; clients only get their own", () => {
  it("an admin (preview) skips the customer check and gets the 5-minute link", async () => {
    requireUser.mockResolvedValue({ id: "a", email: "boss@example.com", isAdmin: true });
    const res = await call();
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://storage.example/final/b/v.mp4?s=300");
    expect(rlsVideo).not.toHaveBeenCalled();
  });

  it("a client: only a video RLS shows them; otherwise 404 and no link", async () => {
    requireUser.mockResolvedValue({ id: "c", email: "client@example.com", isAdmin: false });
    rlsVideo.mockResolvedValue({ data: null, error: null });
    expect((await call()).status).toBe(404);
    expect(signedUrl).not.toHaveBeenCalled();
    rlsVideo.mockResolvedValue({ data: { id: VIDEO, status: "ready" }, error: null });
    expect((await call()).status).toBe(307);
  });

  it("?download=1 makes the browser save the file", async () => {
    requireUser.mockResolvedValue({ id: "c", email: "client@example.com", isAdmin: false });
    rlsVideo.mockResolvedValue({ data: { id: VIDEO, status: "ready" }, error: null });
    await call("?download=1");
    expect(signedUrl).toHaveBeenCalledWith("final/b/v.mp4", 300, "video-31000000.mp4");
  });

  it("a video that is not ready (or a likeness test) is never handed out, even to an admin", async () => {
    requireUser.mockResolvedValue({ id: "a", email: "boss@example.com", isAdmin: true });
    serverVideo.mockResolvedValue({ data: { final_path: "x.mp4", status: "failed", kind: "post" }, error: null });
    expect((await call()).status).toBe(404);
    serverVideo.mockResolvedValue({ data: { final_path: "x.mp4", status: "ready", kind: "likeness_test" }, error: null });
    expect((await call()).status).toBe(404);
  });
});

describe("29 + 31. what the client sees for a video", () => {
  it("approved / needs review / in progress / skipped", () => {
    expect(customerVideoState({ status: "ready", customer_approved_at: "2026-11-30T10:00:00Z" })).toBe("approved");
    expect(customerVideoState({ status: "ready", customer_approved_at: null })).toBe("needs_review");
    expect(customerVideoState({ status: "editing", customer_approved_at: null })).toBe("in_progress");
    expect(customerVideoState({ status: "skipped", customer_approved_at: null })).toBe("skipped");
  });
});

describe("27. plan approval shown to the client", () => {
  it("approved only when every upcoming planned post is stamped", () => {
    const at = "2026-11-30T10:00:00Z";
    expect(planFullyApproved([{ status: "planned", plan_approved_at: at }, { status: "ready", plan_approved_at: null }])).toBe(true);
    expect(planFullyApproved([{ status: "planned", plan_approved_at: at }, { status: "scripting", plan_approved_at: null }])).toBe(false);
    expect(planFullyApproved([{ status: "ready", plan_approved_at: null }])).toBe(false);
  });
});

describe("28. request inbox labels", () => {
  it("approvals need no action; changes and redos do", () => {
    expect(needsAction("plan_approved")).toBe(false);
    expect(needsAction("script_approved")).toBe(false);
    expect(needsAction("profile_approved")).toBe(false);
    expect(feedbackLabel("profile_approved")).toBe("Profile approved");
    expect(needsAction("video_redo")).toBe(true);
    expect(needsAction("profile_change")).toBe(true);
    expect(feedbackLabel("video_redo")).toBe("Video redo requested");
  });
});

describe("30. admin alert emails", () => {
  const alert = { brandId: "b1", subject: "Redo requested: Brand", lines: ["Brand asked for a new version."] };
  function deps(over: { mock?: boolean; sendFails?: boolean } = {}) {
    const rows: { to_email: string; status: string }[] = [];
    const marks: [string, string][] = [];
    const sent: string[] = [];
    return {
      rows,
      marks,
      sent,
      d: {
        adminEmails: "boss@example.com, two@example.com",
        mock: over.mock ?? false,
        insert: async (row: { to_email: string; status: "mocked" | "queued" }) => {
          rows.push({ to_email: row.to_email, status: row.status });
          return `id-${rows.length}`;
        },
        markStatus: async (id: string, status: "sent" | "failed") => {
          marks.push([id, status]);
        },
        send: async (input: { to: string }) => {
          if (over.sendFails) throw new Error("Resend 403");
          sent.push(input.to);
        },
      },
    };
  }

  it("real mode: one email per admin, saved then marked sent, with a link to the client", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://app.example");
    const { d, rows, marks, sent } = deps();
    expect(await notifyAdmins(alert, d)).toBe(2);
    expect(rows).toEqual([{ to_email: "boss@example.com", status: "queued" }, { to_email: "two@example.com", status: "queued" }]);
    expect(sent).toEqual(["boss@example.com", "two@example.com"]);
    expect(marks).toEqual([["id-1", "sent"], ["id-2", "sent"]]);
    const { alertBody } = await import("@/lib/admin-notify");
    expect(alertBody(alert)).toContain("https://app.example/admin/clients/b1");
  });

  it("mock mode: saved as mocked, nothing sent", async () => {
    const { d, rows, sent } = deps({ mock: true });
    expect(await notifyAdmins(alert, d)).toBe(2);
    expect(rows.every((r) => r.status === "mocked")).toBe(true);
    expect(sent).toEqual([]);
  });

  it("a failed send is marked failed and never breaks the client's action", async () => {
    const { d, marks } = deps({ sendFails: true });
    await expect(notifyAdmins(alert, d)).resolves.toBe(0);
    expect(marks).toEqual([["id-1", "failed"], ["id-2", "failed"]]);
  });

  it("mock email on the live site: nothing pretends to be sent, and the action still does not fail", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { d, rows } = deps({ mock: true });
    await expect(notifyAdmins(alert, d)).resolves.toBe(0);
    expect(rows).toEqual([]);
  });
});
