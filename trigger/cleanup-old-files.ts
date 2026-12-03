import { schedules } from "@trigger.dev/sdk";
import { runDailyRetention } from "../lib/retention-run";

// The daily auto-delete (lib/retention.ts), 02:00 Pakistan time. Runs while the background worker is
// on; the online app also runs it from Vercel (app/api/cron/cleanup).
export const cleanupOldFilesTask = schedules.task({
  id: "cleanup-old-files",
  cron: "0 21 * * *",
  maxDuration: 600,
  run: async () => runDailyRetention(),
});
