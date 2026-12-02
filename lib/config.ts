// Reads settings from environment variables (.env.local on your laptop,
// project settings on Vercel and Trigger.dev). Never put real keys in code.

import { PlainError } from "@/lib/plain-error";

/** Returns the value of an env var, or undefined when it is missing or blank. */
export function readEnv(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim() !== "" ? value.trim() : undefined;
}

/**
 * Temporary auth bypass for testing on the laptop (`npm run dev`): every
 * visitor is treated as the local preview admin.
 * It can NEVER turn on in a production build (`next build` / Vercel set
 * NODE_ENV=production), even if ADMIN_AUTH_BYPASS or DEV_AUTH_BYPASS is
 * left at "true" by mistake. Set both to false before going live anyway.
 */
export function isLocalAuthBypassEnabled(): boolean {
  if (process.env.NODE_ENV === "production") return false;
  return process.env.ADMIN_AUTH_BYPASS?.trim() === "true" || process.env.DEV_AUTH_BYPASS?.trim() === "true";
}

export function isLocalDemoMode(): boolean {
  return isLocalAuthBypassEnabled() && process.env.DEV_DEMO_DATA?.trim() === "true";
}

/**
 * Money safety: HeyGen and speech-to-text run in mock mode unless the env var
 * is exactly "false". Forgetting to set it can never spend money by accident.
 */
export function isMockHeygen(): boolean {
  return process.env.MOCK_HEYGEN?.trim() !== "false";
}

export function isMockStt(): boolean {
  return process.env.MOCK_STT?.trim() !== "false";
}

/**
 * B-roll search (Pexels, Phase 4 part B) follows the same rule. In this phase
 * there is no real client at all: mock = local fixture clips; "false" = a
 * plain "not set up yet" error (lib/broll.ts).
 */
/**
 * Owner decision (2 Dec 2026): no "AI-generated" tag burned into videos. AI_LABEL=on brings it
 * back everywhere (each video's own ai_label then decides, as before). Platforms ask creators to
 * mark realistic AI videos when posting.
 */
export function isAiLabelOn(): boolean {
  return process.env.AI_LABEL?.trim() === "on";
}

export function isMockPexels(): boolean {
  return process.env.MOCK_PEXELS?.trim() !== "false";
}

/** Outbound consent/reshoot email delivery is mocked unless explicitly enabled. */
export function isMockEmail(): boolean {
  return process.env.MOCK_EMAIL?.trim() !== "false";
}

/** Claude follows the same rule: sample answers, no API calls, unless exactly "false". */
export function isMockClaude(): boolean {
  return process.env.MOCK_CLAUDE?.trim() !== "false";
}

/**
 * Music beds: the test tones in tests/fixtures/music unless MOCK_MUSIC is
 * exactly "false"; then the real royalty-free set in Supabase Storage
 * (bucket "assets", folder "music/", lib/music-store.ts).
 */
export function isMockMusic(): boolean {
  return process.env.MOCK_MUSIC?.trim() !== "false";
}

/**
 * Audit fix 26: a production build (Vercel, a Trigger.dev deploy) must never
 * quietly hand clients sample scripts, fixture videos, test music or "sent"
 * emails that were never sent. In production every mock switch is refused
 * with a plain message, unless ALLOW_MOCK_IN_PRODUCTION is exactly "true"
 * (only while testing the live site before real clients).
 */
export type MockSwitch = "MOCK_HEYGEN" | "MOCK_STT" | "MOCK_CLAUDE" | "MOCK_PEXELS" | "MOCK_EMAIL" | "MOCK_MUSIC";

export const MOCK_SWITCHES: { name: MockSwitch; isMock: () => boolean }[] = [
  { name: "MOCK_HEYGEN", isMock: isMockHeygen },
  { name: "MOCK_STT", isMock: isMockStt },
  { name: "MOCK_CLAUDE", isMock: isMockClaude },
  { name: "MOCK_PEXELS", isMock: isMockPexels },
  { name: "MOCK_EMAIL", isMock: isMockEmail },
  { name: "MOCK_MUSIC", isMock: isMockMusic },
];

export function isMockAllowedInProduction(): boolean {
  return process.env.ALLOW_MOCK_IN_PRODUCTION?.trim() === "true";
}

/** Mock switches that are on in a production build (empty on the laptop and in tests). */
export function mocksOnInProduction(): MockSwitch[] {
  if (process.env.NODE_ENV !== "production") return [];
  return MOCK_SWITCHES.filter((s) => s.isMock()).map((s) => s.name);
}

/** A PlainError, so admin pages show its sentence as it is. */
export class MockInProductionError extends PlainError {
  constructor(readonly switchName: MockSwitch) {
    super(
      `${switchName} is on (sample mode) on the live site, so nothing real would happen. Set ${switchName}=false in the hosting settings, or ALLOW_MOCK_IN_PRODUCTION=true only while testing.`,
    );
  }
}

/** Throws a plain error when this mock would run in production without ALLOW_MOCK_IN_PRODUCTION=true. */
export function assertMockAllowed(switchName: MockSwitch): void {
  if (process.env.NODE_ENV === "production" && !isMockAllowedInProduction()) throw new MockInProductionError(switchName);
}

/**
 * Money safety: the most guarded HeyGen calls per Asia/Karachi day, used when
 * app_settings has no `heygen_daily_caps` row (lib/heygen-spend.ts). The
 * migration inserts the same numbers; the admin can change them there.
 */
export const HEYGEN_DAILY_CAP_DEFAULTS = { render: 3, create_twin: 2 } as const;

export function isGoogleLoginEnabled(): boolean {
  return process.env.NEXT_PUBLIC_GOOGLE_LOGIN?.trim() === "true";
}

/** The public address of the app, used in login emails. */
export function getSiteUrl(): string {
  const configured = readEnv("NEXT_PUBLIC_SITE_URL");
  if (configured) return configured.replace(/\/+$/, "");
  const vercelUrl = readEnv("VERCEL_URL");
  if (vercelUrl) return `https://${vercelUrl}`;
  return "http://localhost:3000";
}

export type SupabasePublicConfig = { url: string; publishableKey: string };

/** Returns the Supabase address and public key, or null if not set up yet. */
export function getSupabasePublicConfig(): SupabasePublicConfig | null {
  const url = readEnv("NEXT_PUBLIC_SUPABASE_URL");
  const publishableKey = readEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  if (!url || !publishableKey) return null;
  return { url, publishableKey };
}

export const SUPABASE_NOT_SET_UP =
  "Supabase is not set up yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to .env.local, then restart the app.";

/** Env vars the app uses, which phase needs them, and whether each is secret. */
export const ENV_CHECKLIST: { name: string; phase: number; secret: boolean; note: string }[] = [
  { name: "NEXT_PUBLIC_SUPABASE_URL", phase: 1, secret: false, note: "Supabase project address" },
  { name: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", phase: 1, secret: false, note: "Supabase public key" },
  { name: "SUPABASE_SECRET_KEY", phase: 1, secret: true, note: "Supabase secret key (server only)" },
  { name: "ADMIN_EMAILS", phase: 1, secret: false, note: "Who can open /admin" },
  { name: "TRIGGER_SECRET_KEY", phase: 1, secret: true, note: "Starts background jobs" },
  { name: "ANTHROPIC_API_KEY", phase: 2, secret: true, note: "Claude API" },
  { name: "GROQ_API_KEY", phase: 2, secret: true, note: "Groq LLM and optional STT" },
  { name: "LLM_PROVIDER", phase: 2, secret: false, note: "anthropic or groq" },
  { name: "GROQ_MODEL_VISION", phase: 2, secret: false, note: "Groq vision model for clip/video QA" },
  { name: "HEYGEN_API_KEY", phase: 3, secret: true, note: "HeyGen API" },
  { name: "HEYGEN_WEBHOOK_SECRET", phase: 3, secret: true, note: "Checks HeyGen webhooks" },
  { name: "STT_API_KEY", phase: 4, secret: true, note: "Speech-to-text" },
  { name: "PEXELS_API_KEY", phase: 4, secret: true, note: "Stock b-roll" },
  { name: "PIXABAY_API_KEY", phase: 4, secret: true, note: "Stock b-roll (asked before Pexels)" },
  { name: "RESEND_API_KEY", phase: 5, secret: true, note: "Email" },
  { name: "LEMONSQUEEZY_API_KEY", phase: 7, secret: true, note: "Card payments" },
];

/** Which env vars are set. Returns names and true/false only, never values. */
export function envStatus() {
  return ENV_CHECKLIST.map((item) => ({
    ...item,
    // Groq is intentionally one key for both text and Whisper STT. Keep the
    // settings panel truthful when the optional provider-specific key is blank.
    isSet: item.name === "STT_API_KEY" && readEnv("STT_PROVIDER")?.toLowerCase() === "groq"
      ? readEnv("STT_API_KEY") !== undefined || readEnv("GROQ_API_KEY") !== undefined
      : readEnv(item.name) !== undefined,
  }));
}
