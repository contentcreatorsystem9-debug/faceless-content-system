// Audit fixes 1-11 (login, invite, admin vs client, customer wording).
import { afterEach, describe, expect, it, vi } from "vitest";
import { NO_ADMIN_PROFILE, resolveBrandOwnerId } from "@/lib/brand-owner";
import { inviteClient, inviteMessage, parseInviteEmail, type InviteDeps } from "@/lib/client-invite";
import { isLocalAuthBypassEnabled, isLocalDemoMode } from "@/lib/config";
import { adminPortalRedirect, isReadOnlyPortal } from "@/lib/customer-access";
import { customerClipCheckLine, customerConsentStatus, customerHeygenConsentStatus } from "@/lib/customer-labels";
import { isExistingUserError, isNoAccountError } from "@/lib/login-errors";
import { PlainError } from "@/lib/plain-error";
import { afterLoginPath } from "@/lib/safe-redirect";
import { CONSENT_DATA_SHARING } from "@/components/admin/consent-forms";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("1. auth bypass can never run in a production build", () => {
  it("development: either switch turns it on", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("ADMIN_AUTH_BYPASS", "true");
    vi.stubEnv("DEV_AUTH_BYPASS", "false");
    expect(isLocalAuthBypassEnabled()).toBe(true);
    vi.stubEnv("ADMIN_AUTH_BYPASS", "false");
    vi.stubEnv("DEV_AUTH_BYPASS", "true");
    expect(isLocalAuthBypassEnabled()).toBe(true);
  });

  it("production: off even when both switches are left at true (and demo data with it)", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ADMIN_AUTH_BYPASS", "true");
    vi.stubEnv("DEV_AUTH_BYPASS", "true");
    vi.stubEnv("DEV_DEMO_DATA", "true");
    expect(isLocalAuthBypassEnabled()).toBe(false);
    expect(isLocalDemoMode()).toBe(false);
  });

  it("anything other than exactly 'true' keeps it off", () => {
    vi.stubEnv("NODE_ENV", "development");
    for (const value of ["", "false", "TRUE", "1", "yes"]) {
      vi.stubEnv("ADMIN_AUTH_BYPASS", value);
      vi.stubEnv("DEV_AUTH_BYPASS", value);
      expect([value, isLocalAuthBypassEnabled()]).toEqual([value, false]);
    }
  });
});

describe("2. a new client gets a real owner id, also with the bypass", () => {
  const ADMIN = "11111111-1111-4111-8111-111111111111";

  it("a real admin (uuid) owns the brand; no lookup", async () => {
    const lookup = vi.fn();
    expect(await resolveBrandOwnerId(ADMIN, lookup, "boss@example.com")).toBe(ADMIN);
    expect(lookup).not.toHaveBeenCalled();
  });

  it("bypass admin ('local-preview-admin') → the profile of an ADMIN_EMAILS admin", async () => {
    const lookup = vi.fn(async (emails: string[]) => (emails.includes("boss@example.com") ? ADMIN : null));
    expect(await resolveBrandOwnerId("local-preview-admin", lookup, " Boss@Example.com , two@example.com")).toBe(ADMIN);
    expect(lookup).toHaveBeenCalledWith(["boss@example.com", "two@example.com"]);
  });

  it("no admin profile yet (or no ADMIN_EMAILS) → a plain message, never a broken insert", async () => {
    await expect(resolveBrandOwnerId("local-preview-admin", async () => null, "boss@example.com")).rejects.toThrow(NO_ADMIN_PROFILE);
    const lookup = vi.fn();
    await expect(resolveBrandOwnerId("local-preview-admin", lookup, "")).rejects.toBeInstanceOf(PlainError);
    expect(lookup).not.toHaveBeenCalled();
  });
});

describe("3 + 7. client invite", () => {
  const BRAND = "22222222-2222-4222-8222-222222222222";
  const ADMIN_ID = "33333333-3333-4333-8333-333333333333";
  const CLIENT_ID = "44444444-4444-4444-8444-444444444444";
  const NEW_ID = "55555555-5555-4555-8555-555555555555";

  function deps(over: Partial<InviteDeps> & { ownerId?: string; profiles?: Record<string, string> } = {}) {
    const profiles = over.profiles ?? { [ADMIN_ID]: "boss@example.com" };
    const calls = { invited: [] as string[], saved: [] as string[], linked: [] as [string, string, string][] };
    const d: InviteDeps = {
      adminEmails: "boss@example.com",
      getBrand: async (id) => (id === BRAND ? { id, owner_id: over.ownerId ?? ADMIN_ID } : null),
      getProfile: async (id) => (profiles[id] ? { id, email: profiles[id] } : null),
      findProfileByEmail: async (email) => {
        const hit = Object.entries(profiles).find(([, e]) => e === email);
        return hit ? { id: hit[0], email: hit[1] } : null;
      },
      inviteUser: async (email) => {
        calls.invited.push(email);
        return NEW_ID;
      },
      saveCustomerProfile: async (id) => {
        calls.saved.push(id);
      },
      linkBrand: async (brandId, ownerId, email) => {
        calls.linked.push([brandId, ownerId, email]);
      },
      ...over,
    };
    return { d, calls };
  }

  it("regression: a plain email string is accepted (the old schema refused every email)", () => {
    expect(parseInviteEmail("  Client@Example.com ")).toBe("client@example.com");
    expect(parseInviteEmail("not-an-email")).toBeNull();
    expect(parseInviteEmail(null)).toBeNull();
  });

  it("a brand still owned by the admin: invite sent, profile saved, brand linked", async () => {
    const { d, calls } = deps();
    const result = await inviteClient(BRAND, "client@example.com", d);
    expect(result).toEqual({ status: "invited", email: "client@example.com" });
    expect(calls.invited).toEqual(["client@example.com"]);
    expect(calls.saved).toEqual([NEW_ID]);
    expect(calls.linked).toEqual([[BRAND, NEW_ID, "client@example.com"]]);
    expect(inviteMessage(result)).toMatch(/Invite sent to client@example.com/);
  });

  it("bad email, admin email or unknown brand: plain refusal, nothing sent", async () => {
    const { d, calls } = deps();
    await expect(inviteClient(BRAND, "nope", d)).rejects.toThrow(/valid email/);
    await expect(inviteClient(BRAND, "BOSS@example.com", d)).rejects.toThrow(/non-admin email/);
    await expect(inviteClient("99999999-9999-4999-8999-999999999999", "c@example.com", d)).rejects.toThrow(/Client not found/);
    expect(calls).toEqual({ invited: [], saved: [], linked: [] });
  });

  it("7: a brand linked to another client is NEVER moved silently", async () => {
    const { d, calls } = deps({ ownerId: CLIENT_ID, profiles: { [CLIENT_ID]: "first@example.com" } });
    await expect(inviteClient(BRAND, "second@example.com", d)).rejects.toThrow(/already linked to first@example.com/);
    expect(calls).toEqual({ invited: [], saved: [], linked: [] });
  });

  it("the same client again: nothing changes, they just log in", async () => {
    const { d, calls } = deps({ ownerId: CLIENT_ID, profiles: { [CLIENT_ID]: "first@example.com" } });
    const result = await inviteClient(BRAND, "First@example.com", d);
    expect(result.status).toBe("already_linked");
    expect(calls).toEqual({ invited: [], saved: [], linked: [] });
  });

  it("an email that already has a login is linked without a second invite email", async () => {
    const { d, calls } = deps({ profiles: { [ADMIN_ID]: "boss@example.com", [CLIENT_ID]: "client@example.com" } });
    const result = await inviteClient(BRAND, "client@example.com", d);
    expect(result.status).toBe("linked_existing");
    expect(calls.invited).toEqual([]);
    expect(calls.linked).toEqual([[BRAND, CLIENT_ID, "client@example.com"]]);
  });

  it("Supabase says the user already exists (no profile row): plain message, brand not linked", async () => {
    const { d, calls } = deps({
      inviteUser: async () => {
        throw Object.assign(new Error("A user with this email address has already been registered"), { code: "email_exists" });
      },
    });
    await expect(inviteClient(BRAND, "ghost@example.com", d)).rejects.toThrow(/already has a login but no profile/);
    expect(calls.linked).toEqual([]);
  });
});

describe("4. after login, a client never lands on an admin page", () => {
  it("non-admin asking for /admin (the old default) → /dashboard", () => {
    expect(afterLoginPath("/admin", false)).toBe("/dashboard");
    expect(afterLoginPath("/admin/clients?x=1", false)).toBe("/dashboard");
    expect(afterLoginPath(null, false)).toBe("/dashboard");
    expect(afterLoginPath("https://evil.example", false)).toBe("/dashboard");
  });

  it("non-admin keeps their own pages; admins keep where they asked", () => {
    expect(afterLoginPath("/dashboard/review", false)).toBe("/dashboard/review");
    expect(afterLoginPath("/admin/qa", true)).toBe("/admin/qa");
    expect(afterLoginPath(null, true)).toBe("/admin");
    expect(afterLoginPath("/administrator", false)).toBe("/administrator");
  });
});

describe("6. login errors", () => {
  it("'no account and no sign-up allowed' is recognised (shown the same neutral message)", () => {
    expect(isNoAccountError({ code: "otp_disabled", message: "Signups not allowed for otp" })).toBe(true);
    expect(isNoAccountError({ code: "signup_disabled" })).toBe(true);
    expect(isNoAccountError({ message: "Signups not allowed for this instance" })).toBe(true);
    expect(isNoAccountError({ code: "over_email_send_rate_limit", message: "rate limit" })).toBe(false);
  });

  it("'user already exists' is recognised for invites", () => {
    expect(isExistingUserError({ code: "email_exists" })).toBe(true);
    expect(isExistingUserError({ message: "A user with this email address has already been registered" })).toBe(true);
    expect(isExistingUserError({ code: "unexpected_failure", message: "db down" })).toBe(false);
  });
});

describe("8. admins only ever see the client portal read-only", () => {
  const COOKIE = "66666666-6666-4666-8666-666666666666";

  it("an admin without a chosen client is sent to Admin → Clients", () => {
    expect(adminPortalRedirect({ isAdmin: true }, null, false)).toBe("/admin/clients");
    expect(adminPortalRedirect({ isAdmin: true }, "not-a-uuid", false)).toBe("/admin/clients");
  });

  it("an admin previewing a client, the laptop bypass, and real clients may open the portal", () => {
    expect(adminPortalRedirect({ isAdmin: true }, COOKIE, false)).toBeNull();
    expect(adminPortalRedirect({ isAdmin: true }, null, true)).toBeNull();
    expect(adminPortalRedirect({ isAdmin: false }, null, false)).toBeNull();
  });

  it("every admin view is read-only; a client's never is", () => {
    expect(isReadOnlyPortal({ isAdmin: true })).toBe(true);
    expect(isReadOnlyPortal({ isAdmin: false })).toBe(false);
  });
});

describe("10. customer wording never shows raw statuses or internal errors", () => {
  it("consent status", () => {
    expect(customerConsentStatus("pending").title).toBe("Being reviewed");
    expect(customerConsentStatus("approved").title).toBe("Approved");
    expect(customerConsentStatus("rejected").title).toBe("New recording needed");
    expect(customerConsentStatus("rejected").detail).not.toMatch(/admin|note/i);
  });

  it("HeyGen consent status", () => {
    expect(customerHeygenConsentStatus(null)).toMatch(/Not started/);
    expect(customerHeygenConsentStatus("accepted")).toBe("Confirmed");
    expect(customerHeygenConsentStatus("pending")).toMatch(/Waiting for you/);
  });

  it("a failed clip check never shows the internal error", () => {
    const line = customerClipCheckLine("failed");
    expect(line).toMatch(/could not finish/i);
    expect(line).not.toMatch(/Resend|HTTP|error/i);
  });
});

describe("11. the consent form names every outside service that gets the recording", () => {
  it("HeyGen, the AI frame check and speech-to-text are listed", () => {
    const text = CONSENT_DATA_SHARING.join(" ");
    // Owner (12 Dec 2026): the twin company is "our secure video partner" here; the privacy policy names it.
    expect(text).toMatch(/video partner/);
    expect(text).not.toMatch(/heygen/i);
    expect(text).toMatch(/Groq/);
    expect(text).toMatch(/Anthropic/);
    expect(text).toMatch(/speech-to-text/i);
  });
});
