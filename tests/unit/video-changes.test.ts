// "Suggest changes" instead of Redo (owner, 4 Dec 2026).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { requestDoneEmail } from "@/lib/client-request-emails";
import { CHANGE_REASONS, changesProblem, clientWords, MAX_CHANGE_ROUNDS, OTHER_NEEDS_TEXT, requestInWords } from "@/lib/video-changes";

describe("what a change request needs", () => {
  it("needs a choice, and words for Other", () => {
    expect(changesProblem(undefined, undefined)).toMatch(/Choose/);
    expect(changesProblem("lips", "x")).toMatch(/Choose/);
    expect(changesProblem("captions", undefined)).toBeNull();
    expect(changesProblem("other", " a ")).toBe(OTHER_NEEDS_TEXT);
    expect(changesProblem("other", "Cut the ending")).toBeNull();
  });

  it("matches the database: the same values and the same number of rounds", () => {
    const sql = readFileSync("supabase/migrations/20261204010000_client_video_changes.sql", "utf8");
    expect(sql).toContain(`p_reason not in (${Object.keys(CHANGE_REASONS).map((k) => `'${k}'`).join(", ")})`);
    expect(sql).toContain(`kind = 'video_changes') >= ${MAX_CHANGE_ROUNDS} then`);
  });

  it("gives the team the client's words, and the client an 'updated' email", () => {
    expect(clientWords("Changes requested (music): Too loud")).toBe("Too loud");
    expect(clientWords("Changes requested (captions)")).toBe("");
    expect(requestInWords("Changes requested (music): Too loud")).toBe("Music (or its volume): Too loud");
    expect(requestDoneEmail("video_changes", "My post", null)).toMatchObject({ subject: "Your video has been updated", path: "/dashboard/review" });
  });
});
