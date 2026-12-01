import { afterEach, describe, expect, it, vi } from "vitest";
import { authLinkUrl, emailInvite, emailLoginLink, type AuthLinkDeps } from "@/lib/auth-links";
import { notifyAdmins, notifyClient, type ClientNotifyDeps } from "@/lib/admin-notify";
import { brandStep } from "@/lib/customer-onboarding";
import { emailTestInbox, routeEmail } from "@/lib/resend";

// Client onboarding + notification emails (1 Dec 2026): the EMAIL_TEST_TO switch, login and
// invite links sent through our own email, emails to the client, and where the client is.

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("EMAIL_TEST_TO: every email to one test inbox", () => {
  const email = { to: "client@clinic.example", subject: "Your plan is ready", body: "Hi" };

  it("off: the email goes to its real recipient, unchanged", () => {
    expect(routeEmail(email, null)).toEqual(email);
  });

  it("on: sent to the test inbox, and the subject and body say who it was meant for", () => {
    const routed = routeEmail(email, "owner@gmail.com");
    expect(routed.to).toBe("owner@gmail.com");
    expect(routed.subject).toBe("[TEST → client@clinic.example] Your plan is ready");
    expect(routed.body).toContain("meant for client@clinic.example");
    expect(routed.body).toContain("Hi");
  });

  it("an email already for the test inbox is not marked; a bad address turns the switch off", () => {
    expect(routeEmail({ ...email, to: "OWNER@gmail.com" }, "owner@gmail.com").subject).toBe("Your plan is ready");
    vi.stubEnv("EMAIL_TEST_TO", "not an email");
    expect(emailTestInbox()).toBeNull();
    vi.stubEnv("EMAIL_TEST_TO", " Owner@Gmail.com ");
    expect(emailTestInbox()).toBe("owner@gmail.com");
  });
});

describe("login and invite links through our own email", () => {
  const fake = () => {
    const sent: { to: string; subject: string; body: string }[] = [];
    const generate = vi.fn(async (type: "magiclink" | "invite", email: string) => ({ tokenHash: `hash-${type}-${email}`, userId: "user-1" }));
    const createConfirmedUser = vi.fn(async () => undefined);
    const deps: AuthLinkDeps = { generate, createConfirmedUser, send: async (e) => void sent.push(e), site: "https://app.example" };
    return { deps, sent, generate, createConfirmedUser };
  };

  it("the link opens /auth/callback with the token, its type and where to land", () => {
    const url = new URL(authLinkUrl("https://app.example", "abc", "invite", "/dashboard/brand"));
    expect(url.origin + url.pathname).toBe("https://app.example/auth/callback");
    expect(Object.fromEntries(url.searchParams)).toEqual({ token_hash: "abc", type: "invite", next: "/dashboard/brand" });
  });

  it("invite: makes the login, emails the invite link, returns the new user id", async () => {
    const { deps, sent, generate } = fake();
    expect(await emailInvite("client@x.example", "/dashboard/brand", deps)).toBe("user-1");
    expect(generate).toHaveBeenCalledWith("invite", "client@x.example");
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("client@x.example");
    expect(sent[0].body).toContain("token_hash=hash-invite-client%40x.example");
    expect(sent[0].body).toContain("next=%2Fdashboard%2Fbrand");
  });

  it("login: an account gets a link; an unknown client email gets nothing; an admin without an account is created first", async () => {
    const a = fake();
    expect(await emailLoginLink("client@x.example", "/dashboard", { hasAccount: true, isAdmin: false }, a.deps)).toBe("sent");
    expect(a.sent[0].body).toContain("type=magiclink");

    const b = fake();
    expect(await emailLoginLink("stranger@x.example", "/dashboard", { hasAccount: false, isAdmin: false }, b.deps)).toBe("no_account");
    expect(b.sent).toEqual([]);
    expect(b.generate).not.toHaveBeenCalled();

    const c = fake();
    expect(await emailLoginLink("boss@x.example", "/admin", { hasAccount: false, isAdmin: true }, c.deps)).toBe("sent");
    expect(c.createConfirmedUser).toHaveBeenCalledWith("boss@x.example");
    expect(c.sent).toHaveLength(1);
  });
});

describe("emails to the client and the team", () => {
  const deps = (over: { clientEmail?: string | null; mock?: boolean; adminEmails?: string } = {}) => {
    const rows: { to_email: string; kind: string; status: string; body: string }[] = [];
    const sent: string[] = [];
    const d: ClientNotifyDeps = {
      mock: over.mock ?? false,
      adminEmails: over.adminEmails ?? "boss@example.com",
      insert: async (row) => {
        rows.push({ to_email: row.to_email, kind: row.kind, status: row.status, body: row.body });
        return `id-${rows.length}`;
      },
      markStatus: async () => undefined,
      send: async (input) => void sent.push(input.to),
      clientEmail: async () => (over.clientEmail === undefined ? "client@clinic.example" : over.clientEmail),
    };
    return { d, rows, sent };
  };
  const notice = { brandId: "b1", subject: "Your content plan is ready", lines: ["Your plan is ready."], path: "/dashboard/calendar" };

  it("client: one email (kind client_notice) with a link to the right dashboard page", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://app.example");
    const { d, rows, sent } = deps();
    expect(await notifyClient(notice, d)).toBe(true);
    expect(sent).toEqual(["client@clinic.example"]);
    expect(rows[0]).toMatchObject({ to_email: "client@clinic.example", kind: "client_notice", status: "queued" });
    expect(rows[0].body).toContain("https://app.example/dashboard/calendar");
  });

  it("client not invited yet (no email): nothing saved or sent, the admin is told", async () => {
    const { d, rows, sent } = deps({ clientEmail: null });
    expect(await notifyClient(notice, d)).toBe(false);
    expect(rows).toEqual([]);
    expect(sent).toEqual([]);
  });

  it("team news uses kind admin_notice; requests keep client_request", async () => {
    const { d, rows } = deps({ adminEmails: "a@example.com,b@example.com" });
    await notifyAdmins({ brandId: "b1", subject: "Brand form received", lines: ["x"], kind: "admin_notice" }, d);
    await notifyAdmins({ brandId: "b1", subject: "Client request", lines: ["y"] }, d);
    expect(rows.map((r) => r.kind)).toEqual(["admin_notice", "admin_notice", "client_request", "client_request"]);
  });

  it("never throws, even when the email setup is missing", async () => {
    await expect(notifyClient(notice)).resolves.toBe(false);
  });
});

describe("where the client is (Your brand)", () => {
  const none = { client_form_requested_at: null, client_form_submitted_at: null, profile_sent_at: null, profile_approved_at: null };
  const t = "2026-12-01T10:00:00Z";
  it.each([
    [{ ...none, client_form_requested_at: t }, "form"],
    [{ ...none, client_form_requested_at: t, client_form_submitted_at: t }, "waiting_profile"],
    [{ ...none, client_form_requested_at: t, client_form_submitted_at: t, profile_sent_at: t }, "review_profile"],
    [{ ...none, profile_sent_at: t, profile_approved_at: t }, "approved"],
    [{ ...none, profile_sent_at: t }, "review_profile"],
    [none, "none"],
  ] as const)("%o → %s", (dates, step) => {
    expect(brandStep(dates)).toBe(step);
  });
});
