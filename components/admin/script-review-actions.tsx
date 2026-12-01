import { ActionForm } from "@/components/admin/action-form";
import type { ActionState } from "@/lib/plain-error";

type ReviewAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

/**
 * The admin's two choices on a script waiting for review:
 * - Approve script (after reading it);
 * - Rewrite with AI: the note is sent to the AI as what to change, and a new version is checked
 *   again. When the client asked for changes, their note is already filled in.
 */
export function ScriptReviewActions({ approve, rewrite, clientNote }: { approve: ReviewAction; rewrite?: ReviewAction; clientNote?: string | null }) {
  return (
    <div className="space-y-4 text-left">
      <ActionForm
        action={approve}
        label="Approve script"
        pendingLabel="Approving…"
        confirmCheck={{ name: "confirm_review", label: "I reviewed the script and approve it for video." }}
        size="sm"
      />
      {rewrite ? <RewriteWithAi action={rewrite} clientNote={clientNote} /> : null}
    </div>
  );
}

/** One form that tells the AI what to change and makes a new script version (rpc insert_script_version). */
export function RewriteWithAi({ action, clientNote }: { action: ReviewAction; clientNote?: string | null }) {
  return (
    <div className="space-y-2 border-t pt-3 text-left">
      {clientNote ? (
        <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-xs text-amber-900 dark:text-amber-100">
          Client asked: “{clientNote}”
        </p>
      ) : null}
      <ActionForm
        action={action}
        label="Rewrite with AI"
        pendingLabel="Rewriting…"
        textField={{
          name: "reason",
          label: "What should the AI change?",
          minLength: 5,
          maxLength: 300,
          multiline: true,
          defaultValue: clientNote?.slice(0, 300) ?? "",
          placeholder: "For example: start with the question, not the greeting.",
        }}
        confirmCheck={{ name: "confirm", label: "Make a new script version." }}
        variant="outline"
        size="sm"
      />
    </div>
  );
}
