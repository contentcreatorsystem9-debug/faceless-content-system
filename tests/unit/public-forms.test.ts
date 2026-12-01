import { describe, expect, it } from "vitest";
import { allowedOrigins, corsHeaders, FLOOD, handleContact, handleWaitlist, type PublicFormDeps } from "@/lib/public-forms";

// The landing site's waitlist and contact forms (app/api/public/*): validation, the spam trap,
// duplicates, the flood guard, the emails, and which websites may call the API.

function fakeDeps(over: Partial<PublicFormDeps> & { existing?: string[]; count?: number } = {}) {
  const waitlist: { email: string; source: string | null }[] = [];
  const contacts: { name: string; email: string; message: string; source: string | null }[] = [];
  const mails: { to: string; subject: string; body: string; html: string }[] = [];
  const deps: PublicFormDeps = {
    insertWaitlist: async (row) => {
      if (over.existing?.includes(row.email)) return "duplicate";
      waitlist.push(row);
      return "created";
    },
    insertContact: async (row) => void contacts.push(row),
    recentCount: async () => over.count ?? 0,
    sendMail: async (mail) => void mails.push(mail),
    adminEmails: ["boss@example.com"],
    ...over,
  };
  return { deps, waitlist, contacts, mails };
}

describe("waitlist", () => {
  it("saves a lower-cased email with the page, thanks the visitor and tells the team", async () => {
    const { deps, waitlist, mails } = fakeDeps();
    const out = await handleWaitlist({ email: "  Dr.Ali@Clinic.Example ", page: "/early-access" }, deps);
    expect(out).toEqual({ status: 200, body: { ok: true } });
    expect(waitlist).toEqual([{ email: "dr.ali@clinic.example", source: "/early-access" }]);
    expect(mails.map((m) => m.to)).toEqual(["dr.ali@clinic.example", "boss@example.com"]);
    expect(mails[0].subject).toContain("waitlist");
    expect(mails[0].html).toContain("You&#39;re on the list");
  });

  it("a bad email is refused with a plain message", async () => {
    const { deps, waitlist } = fakeDeps();
    for (const email of ["", "nope", "a@b", 5, null]) {
      const out = await handleWaitlist({ email }, deps);
      expect(out.status).toBe(400);
      expect(out.body.message).toContain("valid email");
    }
    expect(await handleWaitlist(null, deps)).toMatchObject({ status: 400 });
    expect(waitlist).toEqual([]);
  });

  it("the hidden field filled (a robot): looks fine to it, nothing saved or sent", async () => {
    const { deps, waitlist, mails } = fakeDeps();
    expect((await handleWaitlist({ email: "bot@example.com", website: "http://spam" }, deps)).status).toBe(200);
    expect(waitlist).toEqual([]);
    expect(mails).toEqual([]);
  });

  it("a repeat sign-up looks the same to the visitor and sends no second email", async () => {
    const { deps, mails } = fakeDeps({ existing: ["a@b.example"] });
    expect(await handleWaitlist({ email: "a@b.example" }, deps)).toEqual({ status: 200, body: { ok: true } });
    expect(mails).toEqual([]);
  });

  it("the flood guard stops a burst, and a database or email failure never leaks details", async () => {
    expect((await handleWaitlist({ email: "a@b.example" }, fakeDeps({ count: FLOOD.waitlist_max }).deps)).status).toBe(429);
    const broken = fakeDeps({ insertWaitlist: async () => { throw new Error("password=secret relation missing"); } }).deps;
    const out = await handleWaitlist({ email: "a@b.example" }, broken);
    expect(out.status).toBe(500);
    expect(JSON.stringify(out)).not.toContain("secret");
    // A failing email does not fail the sign-up.
    const noMail = fakeDeps({ sendMail: async () => { throw new Error("resend down"); } }).deps;
    expect((await handleWaitlist({ email: "ok@b.example" }, noMail)).status).toBe(200);
  });

  it("the page field only counts when it is a path on our own site", async () => {
    const { deps, waitlist } = fakeDeps();
    await handleWaitlist({ email: "x@b.example", page: "https://evil.example" }, deps);
    expect(waitlist[0].source).toBeNull();
  });
});

describe("contact", () => {
  const good = { name: "Dr Ali", email: "ali@clinic.example", message: "Do you work with clinics in Lahore?", page: "/contact" };

  it("saves the message and emails the team with the reply address; the message is escaped", async () => {
    const { deps, contacts, mails } = fakeDeps();
    expect((await handleContact({ ...good, message: "<script>alert(1)</script> hello" }, deps)).status).toBe(200);
    expect(contacts[0]).toMatchObject({ name: "Dr Ali", email: "ali@clinic.example", source: "/contact" });
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toBe("boss@example.com");
    expect(mails[0].html).toContain("Reply to: ali@clinic.example");
    expect(mails[0].html).not.toContain("<script>");
  });

  it("missing name, message or a bad email is refused; the trap and the flood guard work", async () => {
    const { deps, contacts } = fakeDeps();
    expect((await handleContact({ ...good, name: " " }, deps)).body.message).toContain("name and a message");
    expect((await handleContact({ ...good, message: "" }, deps)).status).toBe(400);
    expect((await handleContact({ ...good, email: "nope" }, deps)).body.message).toContain("valid email");
    expect((await handleContact({ ...good, message: "x".repeat(5001) }, deps)).status).toBe(400);
    expect((await handleContact({ ...good, website: "spam" }, deps)).status).toBe(200);
    expect(contacts).toEqual([]);
    expect((await handleContact(good, fakeDeps({ count: FLOOD.contact_max }).deps)).status).toBe(429);
  });
});

describe("who may call the API from a browser", () => {
  it("only the listed websites get CORS headers; localhost:3100 outside production only", () => {
    const prod = allowedOrigins({ LANDING_ORIGINS: "https://twinly.example/, https://www.twinly.example", NODE_ENV: "production" });
    expect(prod).toEqual(["https://twinly.example", "https://www.twinly.example"]);
    expect(allowedOrigins({ NODE_ENV: "development" })).toEqual(["http://localhost:3100"]);
    expect(corsHeaders("https://twinly.example", prod)["Access-Control-Allow-Origin"]).toBe("https://twinly.example");
    expect(corsHeaders("https://evil.example", prod)["Access-Control-Allow-Origin"]).toBeUndefined();
    expect(corsHeaders(null, prod)["Access-Control-Allow-Origin"]).toBeUndefined();
  });
});
