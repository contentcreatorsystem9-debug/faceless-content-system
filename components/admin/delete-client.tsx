"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { announce } from "@/components/progress/announcer";
import { Button } from "@/components/ui/button";
import type { DeleteClientState } from "@/app/(app)/admin/clients/[id]/delete-actions";

const idle: DeleteClientState = { status: "idle", message: "" };

/**
 * "Delete client forever" (Admin → client → Overview, at the bottom). Closed by default; to press
 * the red button the admin types the client's name and ticks the box. After it is done the admin
 * lands on the client list with a message that stays for a while.
 */
export function DeleteClient({
  clientName,
  action,
}: {
  clientName: string;
  action: (prev: DeleteClientState, formData: FormData) => Promise<DeleteClientState>;
}) {
  const [state, formAction, pending] = useActionState(action, idle);
  const [typed, setTyped] = useState("");
  const [ticked, setTicked] = useState(false);
  const router = useRouter();
  const matches = typed.trim().toLowerCase() === clientName.trim().toLowerCase() && typed.trim() !== "";

  useEffect(() => {
    if (state.status !== "ok") return;
    announce({ tone: "done", title: "Client deleted", text: state.message });
    router.replace("/admin/clients");
  }, [state, router]);

  return (
    <details className="rounded-xl border border-red-300 bg-red-50/40 px-4 py-3 text-sm dark:border-red-900 dark:bg-red-950/20">
      <summary className="cursor-pointer font-medium text-red-700 dark:text-red-400">Delete client forever</summary>
      <form action={formAction} className="mt-3 space-y-3" aria-busy={pending}>
        <p>Use this when the client asks us to delete their data. It removes, and it cannot be undone:</p>
        <ul className="text-muted-foreground list-disc space-y-1 pl-5">
          <li>their digital twin, cloned voice and videos at HeyGen</li>
          <li>their consent recording and every video file we keep</li>
          <li>their brand profile, plans, scripts, requests and old emails</li>
          <li>their login (kept only if they are an admin or have another brand; blocked if they have payment records)</li>
        </ul>
        <p className="text-muted-foreground">Our money records (HeyGen and AI costs) keep their numbers, without the client&apos;s name.</p>
        <label className="block space-y-1">
          <span>
            Type the client&apos;s name to confirm: <strong>{clientName}</strong>
          </span>
          <input
            name="typed_name"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
            maxLength={200}
            className="border-input bg-background block w-full max-w-sm rounded-md border px-2 py-1.5"
          />
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="confirmed" value="yes" checked={ticked} onChange={(event) => setTicked(event.target.checked)} className="mt-1" />
          <span>I understand this deletes everything for this client and cannot be undone.</span>
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="email_client" value="yes" defaultChecked className="mt-1" />
          <span>Email the client that their data is deleted</span>
        </label>
        <Button type="submit" disabled={!matches || !ticked || pending} className="bg-red-600 text-white hover:bg-red-700">
          <Trash2 className="size-4" /> {pending ? "Deleting… (keep this page open)" : "Delete this client forever"}
        </Button>
        {state.status === "error" ? (
          <p role="alert" className="text-destructive">
            {state.message}
          </p>
        ) : null}
      </form>
    </details>
  );
}
