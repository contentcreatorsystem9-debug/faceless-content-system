import "server-only";
import { createCleanupStore, createRunFileStorage } from "@/lib/edit-store";
import { runRetention, type RetentionResult } from "@/lib/retention";
import { listUploads, removeUpload } from "@/lib/uploads/store";

/** The daily auto-delete with the real stores (the cron route and the scheduled task). */
export const runDailyRetention = (): Promise<RetentionResult> =>
  runRetention({ listUploads, removeUpload, store: createCleanupStore(), storage: createRunFileStorage() });
