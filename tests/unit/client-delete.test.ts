import { describe, expect, it, vi } from "vitest";
import {
  DELETE_FILES_FAILED,
  DELETE_HEYGEN_FAILED,
  DELETE_NAME_MISMATCH,
  DELETE_NOT_CONFIRMED,
  clientFilePrefixes,
  deleteClientForever,
  sameClientName,
  type ClientDeleteStore,
  type DeleteTarget,
} from "@/lib/client-delete";
import { HeygenError, createHeygenClient } from "@/lib/heygen";

// "Delete client forever" (owner, 12 Dec 2026): HeyGen first (twin, voice, videos), then our
// files, then the rows and the login. A failure part way leaves enough to press Delete again.

const BRAND = "11111111-1111-4111-8111-111111111111";
const OWNER = "22222222-2222-4222-8222-222222222222";

function target(over: Partial<DeleteTarget> = {}): DeleteTarget {
  return {
    brand: { id: BRAND, name: "Test Clinic", ownerId: OWNER },
    owner: { email: "client@clinic.example", role: "customer" },
    ownerOtherBrands: 0,
    ownerPaymentRows: 0,
    avatars: [{ groupId: "group_1", voiceId: "voice_1" }],
    heygenVideoIds: ["hv_1", "hv_2", "hv_1"],
    editRunIds: ["run_1"],
    ...over,
  };
}

function setup(t: DeleteTarget | null = target()) {
  const steps: string[] = [];
  const store: ClientDeleteStore = {
    loadTarget: vi.fn(async () => t),
    deleteOutbox: vi.fn(async () => (steps.push("outbox"), 3)),
    deleteBrand: vi.fn(async () => void steps.push("brand")),
    deleteLogin: vi.fn(async () => void steps.push("login:deleted")),
    blockLogin: vi.fn(async () => void steps.push("login:blocked")),
    audit: vi.fn(async (note: string) => void steps.push(`audit:${note}`)),
  };
  const heygen = {
    deleteVideo: vi.fn(async (id: string) => (steps.push(`hg:video:${id}`), "deleted" as const)),
    deleteAvatarGroup: vi.fn(async (id: string) => (steps.push(`hg:group:${id}`), "deleted" as const)),
    deleteVoice: vi.fn(async (id: string) => (steps.push(`hg:voice:${id}`), "already_gone" as const)),
  };
  const files = { removeAll: vi.fn(async (bucket: string, prefixes: string[]) => (steps.push(`files:${bucket}:${prefixes.join(",")}`), 2)) };
  const cancelRun = vi.fn(async (run: string) => void steps.push(`cancel:${run}`));
  const notifyClient = vi.fn(async () => (steps.push("email"), true));
  const deps = { store, heygen, files, cancelRun, notifyClient, adminEmails: ["boss@team.example"], log: () => undefined };
  return { steps, store, heygen, files, deps, notifyClient };
}

const input = { brandId: BRAND, typedName: "test clinic ", confirmed: true, adminEmail: "boss@team.example", emailClient: true };

describe("delete client forever", () => {
  it("does HeyGen, files, runs, the email, old emails, the brand, the login and the audit in that order", async () => {
    const { steps, deps } = setup();
    const result = await deleteClientForever(input, deps);
    expect(steps.slice(0, 9)).toEqual([
      "hg:video:hv_1",
      "hg:video:hv_2",
      "hg:group:group_1",
      "hg:voice:voice_1",
      `files:consent-clips:${BRAND}/`,
      `files:videos:raw/${BRAND}/,final/${BRAND}/,progress/${BRAND}/,backgrounds/${BRAND}/`,
      "cancel:run_1",
      "email",
      "outbox",
    ]);
    expect(steps[9]).toBe("brand");
    expect(steps[10]).toBe("login:deleted");
    expect(steps[11]).toMatch(/^audit:client_deleted brand=1111.* by=boss@team.example .*account=deleted/);
    expect(steps[11]).not.toContain("Test Clinic");
    expect(steps[11]).not.toContain("client@clinic.example");
    expect(result).toEqual({ heygen: { groups: 1, voices: 1, videos: 2 }, heygenMock: false, files: 4, emails: 3, account: "deleted", clientEmailed: true });
  });

  it("refuses a wrong name or a missing tick before touching anything", async () => {
    const a = setup();
    await expect(deleteClientForever({ ...input, typedName: "Other Clinic" }, a.deps)).rejects.toThrow(DELETE_NAME_MISMATCH);
    await expect(deleteClientForever({ ...input, confirmed: false }, a.deps)).rejects.toThrow(DELETE_NOT_CONFIRMED);
    expect(a.steps).toEqual([]);
  });

  it("an unknown client is a plain error", async () => {
    const { deps } = setup(null);
    await expect(deleteClientForever(input, deps)).rejects.toThrow("That client was not found");
  });

  it("HeyGen failing stops everything else, so the ids are still there to try again", async () => {
    const { steps, deps } = setup();
    deps.heygen.deleteAvatarGroup.mockRejectedValueOnce(new HeygenError("failed", "HeyGen had a problem (500)."));
    await expect(deleteClientForever(input, deps)).rejects.toThrow(DELETE_HEYGEN_FAILED);
    expect(steps.some((s) => s.startsWith("files") || s === "brand" || s.startsWith("login"))).toBe(false);
  });

  it("a file failure keeps the client listed (press Delete again)", async () => {
    const { steps, deps } = setup();
    deps.files.removeAll.mockRejectedValueOnce(new Error("storage down"));
    await expect(deleteClientForever(input, deps)).rejects.toThrow(DELETE_FILES_FAILED);
    expect(steps).not.toContain("brand");
  });

  it("the login is kept for an admin owner or one with another brand, blocked when there are payments", async () => {
    const admin = setup(target({ owner: { email: "Boss@Team.example", role: "customer" } }));
    expect((await deleteClientForever(input, admin.deps)).account).toBe("kept");
    const roleAdmin = setup(target({ owner: { email: "x@y.example", role: "admin" } }));
    expect((await deleteClientForever(input, roleAdmin.deps)).account).toBe("kept");
    const other = setup(target({ ownerOtherBrands: 1 }));
    expect((await deleteClientForever(input, other.deps)).account).toBe("kept");
    const paid = setup(target({ ownerPaymentRows: 2 }));
    expect((await deleteClientForever(input, paid.deps)).account).toBe("blocked");
    expect(paid.store.deleteLogin).not.toHaveBeenCalled();
  });

  it("no email when the box is off; a stuck run or a lost audit row does not stop the delete", async () => {
    const { deps, notifyClient, store } = setup();
    deps.cancelRun.mockRejectedValueOnce(new Error("run gone"));
    vi.mocked(store.audit).mockRejectedValueOnce(new Error("db"));
    const result = await deleteClientForever({ ...input, emailClient: false }, deps);
    expect(notifyClient).not.toHaveBeenCalled();
    expect(result.clientEmailed).toBe(false);
    expect(store.deleteBrand).toHaveBeenCalled();
  });

  it("a client without a twin or videos still deletes (nothing sent to HeyGen)", async () => {
    const { deps, heygen } = setup(target({ avatars: [{ groupId: null, voiceId: null }], heygenVideoIds: [], editRunIds: [] }));
    const result = await deleteClientForever(input, deps);
    expect(heygen.deleteVideo).not.toHaveBeenCalled();
    expect(heygen.deleteAvatarGroup).not.toHaveBeenCalled();
    expect(result.heygen).toEqual({ groups: 0, voices: 0, videos: 0 });
  });

  it("HeyGen test mode is reported honestly (and noted in the audit row)", async () => {
    const { steps, deps } = setup();
    const result = await deleteClientForever(input, { ...deps, heygenMock: true });
    expect(result.heygenMock).toBe(true);
    expect(steps.find((s) => s.startsWith("audit:"))).toContain("heygen_mock=true");
  });

  it("names match ignoring case and spaces; prefixes refuse anything but a uuid", () => {
    expect(sameClientName("  test   CLINIC ", "Test Clinic")).toBe(true);
    expect(sameClientName("", "")).toBe(false);
    expect(sameClientName("Test", "Test Clinic")).toBe(false);
    expect(() => clientFilePrefixes("../x")).toThrow();
    expect(clientFilePrefixes(BRAND).videos).toEqual([`raw/${BRAND}/`, `final/${BRAND}/`, `progress/${BRAND}/`, `backgrounds/${BRAND}/`]);
  });
});

describe("HeyGen delete calls (docs read 12 Dec 2026)", () => {
  function client(status: number) {
    const fetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response(status === 200 ? '{"data":{}}' : '{"error":{"code":"avatar_not_found"}}', { status }));
    return { fetch, c: createHeygenClient({ mock: false, apiKey: "k", fetch, sleep: async () => undefined }) };
  }

  it("send DELETE to the documented paths; 200 = deleted, 404 = already gone", async () => {
    const ok = client(200);
    expect(await ok.c.deleteAvatarGroup("g 1")).toBe("deleted");
    expect(await ok.c.deleteVoice("v1")).toBe("deleted");
    expect(await ok.c.deleteVideo("vid1")).toBe("deleted");
    expect(ok.fetch.mock.calls.map(([url, init]) => [String(url), init?.method])).toEqual([
      ["https://api.heygen.com/v3/avatars/g%201", "DELETE"],
      ["https://api.heygen.com/v3/models/audio/voices/v1", "DELETE"],
      ["https://api.heygen.com/v3/videos/vid1", "DELETE"],
    ]);
    expect(await client(404).c.deleteAvatarGroup("g1")).toBe("already_gone");
  });

  it("a 500 is retried (a delete can be repeated) and then fails plainly; mock mode never calls fetch", async () => {
    const bad = client(500);
    await expect(bad.c.deleteVoice("v1")).rejects.toThrow(HeygenError);
    expect(bad.fetch).toHaveBeenCalledTimes(3);
    const fetch = vi.fn();
    const mock = createHeygenClient({ mock: true, apiKey: "k", fetch });
    expect(await mock.deleteAvatarGroup("g1")).toBe("deleted");
    expect(fetch).not.toHaveBeenCalled();
  });
});
