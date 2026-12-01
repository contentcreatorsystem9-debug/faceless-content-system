import { ActionForm } from "@/components/admin/action-form";
import type { ActionState } from "@/lib/plain-error";

/**
 * "Wrong video? Remove it": two steps (open, then confirm) so it cannot be pressed by accident.
 * Used on the client's consent page and on the admin consent page. The Server Action deletes the
 * uploaded recording while the consent is still pending; a new one can then be recorded or sent.
 */
export function RemoveVideo({
  action,
  hidden,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  hidden?: Record<string, string>;
}) {
  return (
    <details className="mt-3 rounded-xl border px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium">Wrong video? Remove it</summary>
      <div className="mt-3 space-y-3">
        <p className="text-muted-foreground">This deletes the video that was uploaded, so you can record or upload a new one. Nothing else changes.</p>
        <ActionForm action={action} hidden={hidden} label="Yes, remove this video" pendingLabel="Removing…" variant="outline" size="sm" />
      </div>
    </details>
  );
}
