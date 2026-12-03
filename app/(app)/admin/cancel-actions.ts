"use server";

import { runs } from "@trigger.dev/sdk";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logAdminError } from "@/lib/admin-errors";
import { requireAdmin } from "@/lib/auth";
import { cancelClientEdit, cancelUploadEdit } from "@/lib/cancel-edit";
import type { ActionState } from "@/lib/plain-error";
import { createPipelineStore } from "@/lib/qa/pipeline-store";
import { getUpload, saveUpload } from "@/lib/uploads/store";

// The ✕ on the progress bar. Admin FIRST, then the input is checked.

const input = z.object({ kind: z.enum(["upload", "video"]), id: z.string().uuid() });

/** Best effort: our record already refuses the worker's result if this fails. */
async function stopRun(run: string): Promise<void> {
  try {
    await runs.cancel(run);
  } catch (error) {
    logAdminError("[cancel] the worker could not be stopped", { run }, error);
    throw error;
  }
}

export async function cancelEditAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = input.safeParse({ kind: formData.get("kind"), id: formData.get("id") });
  if (!parsed.success) return { status: "error", message: "Reload the page and try again." };
  const { kind, id } = parsed.data;
  try {
    const result =
      kind === "upload"
        ? await cancelUploadEdit(id, { get: getUpload, save: saveUpload, stopRun })
        : await cancelClientEdit(id, { store: createPipelineStore(), stopRun });
    revalidatePath("/admin", "layout");
    return { status: result.ok ? "ok" : "error", message: result.message };
  } catch (error) {
    logAdminError("[cancel] failed", { kind, id }, error);
    return { status: "error", message: "It could not be cancelled. Please try again." };
  }
}
