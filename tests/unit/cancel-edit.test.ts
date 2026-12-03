// The ✕ on the progress bar (owner, 3 Dec 2026).
import { describe, expect, it, vi } from "vitest";
import { canCancelVideo, cancelClientEdit, cancelUploadEdit } from "@/lib/cancel-edit";
import type { RevisionStore } from "@/lib/qa/revision";
import { isCancelled, uploadMetaSchema, type UploadMeta } from "@/lib/uploads/meta";

const ID = "30000000-0000-4000-8000-000000000003";
const meta = (more: Partial<UploadMeta>): UploadMeta =>
  uploadMetaSchema.parse({ version: 1, id: ID, title: "My video", created_at: new Date().toISOString(), status: "queued", source_path: `uploads-src/${ID}.mp4`, ...more });

function upload(start: UploadMeta) {
  let saved = start;
  const stopRun = vi.fn(async () => {});
  return { deps: { get: async () => saved, save: async (next: UploadMeta) => void (saved = next), stopRun }, now: () => saved, stopRun };
}

describe("cancelling an upload", () => {
  it("stops a first edit and the worker's run", async () => {
    const u = upload(meta({ status: "editing", run: "run_1", claimed_at: new Date().toISOString() }));
    expect((await cancelUploadEdit(ID, u.deps)).ok).toBe(true);
    expect(u.now()).toMatchObject({ status: "failed", run: null, claimed_at: null });
    expect(isCancelled(u.now())).toBe(true);
    expect(u.stopRun).toHaveBeenCalledWith("run_1");
  });

  it("keeps the finished video when a change is cancelled, even if the worker cannot be stopped", async () => {
    const u = upload(meta({ status: "editing", run: "run_2", final_path: "final/x.mp4" }));
    u.stopRun.mockRejectedValueOnce(new Error("403"));
    expect((await cancelUploadEdit(ID, u.deps)).ok).toBe(true);
    expect(u.now()).toMatchObject({ status: "ready", final_path: "final/x.mp4" });
  });

  it("does nothing to a finished one", async () => {
    const u = upload(meta({ status: "ready", final_path: "final/x.mp4" }));
    expect((await cancelUploadEdit(ID, u.deps)).ok).toBe(false);
    expect(u.stopRun).not.toHaveBeenCalled();
  });
});

describe("cancelling a client video", () => {
  const store = (video: { status: string; final_path: string | null }, moved = true) => {
    const moveVideo = vi.fn(async () => moved);
    const setPostStatus = vi.fn(async () => {});
    const getGateContext = vi.fn(async () => ({ video: { id: ID, post_id: "p", edit_run_id: "run_3", ...video } }));
    return { moveVideo, setPostStatus, store: { getGateContext, moveVideo, setPostStatus } as unknown as RevisionStore };
  };

  it("is offered only for a change to a finished video, never for a render or a first edit", () => {
    expect(canCancelVideo({ status: "editing", final_path: "f" })).toBe(true);
    expect(canCancelVideo({ status: "editing", final_path: null })).toBe(false);
    expect(canCancelVideo({ status: "rendering", final_path: "f" })).toBe(false);
  });

  it("sends the video back to the QA queue", async () => {
    const s = store({ status: "editing", final_path: "f" });
    const stopRun = vi.fn(async () => {});
    expect((await cancelClientEdit(ID, { store: s.store, stopRun })).ok).toBe(true);
    expect(s.moveVideo).toHaveBeenCalledWith(ID, "team_review", ["rendered", "editing"], null);
    expect(s.setPostStatus).toHaveBeenCalledWith("p", "team_review", "Re-edit cancelled by the team.");
    expect(stopRun).toHaveBeenCalledWith("run_3");
  });

  it("leaves a video that finished a moment ago alone", async () => {
    const s = store({ status: "editing", final_path: "f" }, false);
    const stopRun = vi.fn(async () => {});
    expect((await cancelClientEdit(ID, { store: s.store, stopRun })).ok).toBe(false);
    expect(s.setPostStatus).not.toHaveBeenCalled();
    expect(stopRun).not.toHaveBeenCalled();
  });
});
