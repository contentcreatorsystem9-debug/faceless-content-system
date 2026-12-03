// Audit fixes 5 + 6: magic link sign-ups and log out.
import { beforeEach, describe, expect, it, vi } from "vitest";

const signInWithOtp = vi.fn();
const signOutMock = vi.fn();
const deleteCookie = vi.fn();
const redirect = vi.fn((url: string) => {
  throw new Error(`REDIRECT:${url}`);
});

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { signInWithOtp, signOut: signOutMock } }),
}));
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ delete: deleteCookie }) }));

const { sendMagicLink } = await import("@/app/(app)/login/actions");
const { signOut } = await import("@/app/(app)/actions/auth");
const { CUSTOMER_PREVIEW_COOKIE } = await import("@/lib/customer-preview");

function form(email: string) {
  const data = new FormData();
  data.set("email", email);
  data.set("next", "/dashboard");
  return data;
}

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.stubEnv("ADMIN_EMAILS", "boss@example.com");
  signInWithOtp.mockReset();
  signOutMock.mockReset();
  deleteCookie.mockReset();
  redirect.mockClear();
});

describe("6. magic link: no open sign-ups", () => {
  it("a client email never creates a new account", async () => {
    signInWithOtp.mockResolvedValue({ error: null });
    const state = await sendMagicLink({ status: "idle", message: "" }, form("client@example.com"));
    expect(state.status).toBe("sent");
    expect(signInWithOtp.mock.calls[0][0].options.shouldCreateUser).toBe(false);
  });

  it("an ADMIN_EMAILS email may create its account (first admin login)", async () => {
    signInWithOtp.mockResolvedValue({ error: null });
    await sendMagicLink({ status: "idle", message: "" }, form("Boss@Example.com"));
    expect(signInWithOtp.mock.calls[0][0]).toMatchObject({ email: "boss@example.com", options: { shouldCreateUser: true } });
  });

  it("an unknown email gets the same neutral message (never reveals who has an account)", async () => {
    signInWithOtp.mockResolvedValue({ error: { status: 422, code: "otp_disabled", message: "Signups not allowed for otp" } });
    const unknown = await sendMagicLink({ status: "idle", message: "" }, form("stranger@example.com"));
    signInWithOtp.mockResolvedValue({ error: null });
    const known = await sendMagicLink({ status: "idle", message: "" }, form("client@example.com"));
    expect(unknown).toEqual({ ...known, email: "stranger@example.com" });
  });

  it("a real failure is still an error", async () => {
    signInWithOtp.mockResolvedValue({ error: { status: 500, code: "unexpected_failure", message: "boom" } });
    const state = await sendMagicLink({ status: "idle", message: "" }, form("client@example.com"));
    expect(state.status).toBe("error");
  });
});

describe("5. log out", () => {
  it("signs out of Supabase, clears the admin preview cookie and goes to /login", async () => {
    signOutMock.mockResolvedValue({ error: null });
    await expect(signOut()).rejects.toThrow("REDIRECT:/login");
    expect(signOutMock).toHaveBeenCalledTimes(1);
    expect(deleteCookie).toHaveBeenCalledWith(CUSTOMER_PREVIEW_COOKIE);
  });
});
