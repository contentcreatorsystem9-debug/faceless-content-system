import { afterEach, describe, expect, it, vi } from "vitest";
import { alertHtml, clientNoticeBody, clientNoticeHtml, notifyClient, type ClientNotifyDeps } from "@/lib/admin-notify";
import { inviteEmail, loginEmail } from "@/lib/auth-links";
import { EMAILABLE_KINDS, requestDoneEmail } from "@/lib/client-request-emails";
import { cleanEmailLine } from "@/lib/email-personal-line";
import { escapeHtml, renderEmailHtml } from "@/lib/email-template";
import { routeEmail } from "@/lib/resend";

// Designed HTML emails + the AI personal line + the Requests tab "done" emails (1 Dec 2026).

afterEach(() => vi.unstubAllEnvs());

describe("email template", () => {
  it("escapes every value, so a client's note can never become HTML", () => {
    const html = renderEmailHtml({ heading: "<b>Hi</b>", lines: ['Say "hi" & <script>x</script>'], quote: { label: "Your note", text: "<img src=x onerror=1>" } });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;script&gt;");
    expect(escapeHtml(`a<b>"c"&'d'`)).toBe("a&lt;b&gt;&quot;c&quot;&amp;&#39;d&#39;");
  });

  it("only http(s) links become a button", () => {
    expect(renderEmailHtml({ heading: "x", lines: [], button: { label: "Go", url: "javascript:alert(1)" } })).not.toContain("javascript:");
    expect(renderEmailHtml({ heading: "x", lines: [], button: { label: "Go", url: "https://app.example/dashboard" } })).toContain('href="https://app.example/dashboard"');
  });

  it("client email: heading, personal line, message, quoted note and a button to the right page", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://app.example");
    const notice = { brandId: "b1", subject: "Your script has been updated", lines: ["We rewrote it."], path: "/dashboard/scripts", quote: "Make it shorter", buttonLabel: "Read the new script" };
    const html = clientNoticeHtml(notice, "Your patients will like this one.");
    for (const part of ["Your script has been updated", "Your patients will like this one.", "We rewrote it.", "Make it shorter", "Read the new script", "https://app.example/dashboard/scripts"]) {
      expect(html).toContain(part);
    }
    const text = clientNoticeBody(notice, "Your patients will like this one.");
    expect(text).toContain('Your note: "Make it shorter"');
    expect(text).toContain("Your patients will like this one.");
  });

  it("team alerts and login / invite links are designed too, with the link as the button", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://app.example");
    expect(alertHtml({ brandId: "b1", subject: "Client request", lines: ["x"] })).toContain("https://app.example/admin/clients/b1");
    expect(loginEmail("https://app.example/auth/callback?token_hash=a").html).toContain("token_hash=a");
    expect(inviteEmail("https://app.example/auth/callback?token_hash=b").html).toContain("Open my dashboard");
  });

  it("test inbox: the HTML gets a bar saying who it was meant for", () => {
    const routed = routeEmail({ to: "client@x.example", subject: "S", body: "B", html: "<html><body><p>Hi</p></body></html>" }, "owner@gmail.com");
    expect(routed.html).toContain("meant for client@x.example");
    expect(routed.html).toContain("<p>Hi</p>");
  });
});

describe("AI personal line", () => {
  it("keeps one clean sentence; drops links, markup and odd lengths", () => {
    expect(cleanEmailLine('  "Your patients are lucky to hear from you this often."  ')).toBe("Your patients are lucky to hear from you this often.");
    expect(cleanEmailLine("Visit https://evil.example for more fun today ok")).toBeNull();
    expect(cleanEmailLine("<b>hello there friend of ours</b>")).toBeNull();
    expect(cleanEmailLine("Too short")).toBeNull();
    expect(cleanEmailLine("x".repeat(300))).toBeNull();
  });

  const deps = (personalLine: ClientNotifyDeps["personalLine"]) => {
    const sent: { body: string; html?: string }[] = [];
    const d: ClientNotifyDeps = {
      mock: false,
      insert: async () => "id-1",
      markStatus: async () => undefined,
      send: async (input) => void sent.push(input),
      clientEmail: async () => "client@clinic.example",
      personalLine,
    };
    return { d, sent };
  };
  const notice = { brandId: "b1", subject: "Your content plan is ready", lines: ["Your plan is ready."], path: "/dashboard/calendar" };

  it("goes into the text and the HTML", async () => {
    const { d, sent } = deps(async () => "We loved planning this month with you.");
    expect(await notifyClient(notice, d)).toBe(true);
    expect(sent[0].body).toContain("We loved planning this month with you.");
    expect(sent[0].html).toContain("We loved planning this month with you.");
  });

  it("an AI failure never stops the email", async () => {
    const { d, sent } = deps(async () => {
      throw new Error("AI down");
    });
    expect(await notifyClient(notice, d)).toBe(true);
    expect(sent[0].html).toContain("Your plan is ready.");
  });
});

describe("Requests tab: the 'done' email per request kind", () => {
  it("every request kind has its own email, page and button; the client's note is quoted", () => {
    for (const kind of EMAILABLE_KINDS) {
      const email = requestDoneEmail(kind, "Fever myths", "Please change the title")!;
      expect(email.subject.length).toBeGreaterThan(5);
      expect(email.path).toMatch(/^\/dashboard\//);
      expect(email.quote).toBe("Please change the title");
    }
    expect(requestDoneEmail("script_change", "Fever myths", null)).toMatchObject({ path: "/dashboard/scripts", quote: null });
    expect(requestDoneEmail("profile_approved", null, null)).toBeNull();
  });
});
