"use server";

import { runs } from "@trigger.dev/sdk";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseAdminEmails } from "@/lib/admin";
import { logAdminError } from "@/lib/admin-errors";
import { notifyClient } from "@/lib/admin-notify";
import { requireAdmin } from "@/lib/auth";
import { deleteClientForever, type DeleteClientResult } from "@/lib/client-delete";
import { createClientDeleteStore, createClientFiles } from "@/lib/client-delete-store";
import { readEnv } from "@/lib/config";
import { heygen } from "@/lib/heygen";
import { PlainError } from "@/lib/plain-error";

// Admin → client → "Delete client forever". Admin FIRST, then the input, then lib/client-delete.ts.

export type DeleteClientState = { status: "idle" | "ok" | "error"; message: string };

const input = z.object({
  brandId: z.string().uuid(),
  typedName: z.string().trim().min(1).max(200),
  confirmed: z.literal("yes"),
  emailClient: z.enum(["yes", "no"]),
});

export async function deleteClientAction(brandId: string, _previous: DeleteClientState, formData: FormData): Promise<DeleteClientState> {
  const admin = await requireAdmin();
  const parsed = input.safeParse({
    brandId,
    typedName: formData.get("typed_name"),
    confirmed: formData.get("confirmed"),
    emailClient: formData.get("email_client") === "yes" ? "yes" : "no",
  });
  if (!parsed.success) {
    return { status: "error", message: "Type the client's name and tick the box. Nothing was deleted." };
  }
  try {
    const client = heygen({ forPage: true });
    const result = await deleteClientForever(
      {
        brandId: parsed.data.brandId,
        typedName: parsed.data.typedName,
        confirmed: true,
        adminEmail: admin.email ?? "admin",
        emailClient: parsed.data.emailClient === "yes",
      },
      {
        store: createClientDeleteStore(),
        files: createClientFiles(),
        heygen: client,
        heygenMock: client.mock,
        cancelRun: readEnv("TRIGGER_SECRET_KEY") ? async (run) => void (await runs.cancel(run)) : undefined,
        notifyClient: (id) =>
          notifyClient({
            brandId: id,
            subject: "Your data has been deleted",
            lines: [
              "As you asked, we have deleted your account with us.",
              "Your recording, your digital twin, your cloned voice, your videos, scripts and brand details are gone, from our systems and from HeyGen.",
              "If you ever want to come back, you are always welcome: you would start fresh with a new recording.",
            ],
            path: "/",
            buttonLabel: "Visit our website",
            noPersonalLine: true,
          }),
        adminEmails: parseAdminEmails(process.env.ADMIN_EMAILS),
      },
    );
    revalidatePath("/admin/clients");
    revalidatePath("/admin");
    return { status: "ok", message: summary(result) };
  } catch (error) {
    if (error instanceof PlainError) return { status: "error", message: error.message };
    logAdminError("[admin] delete client failed", { brandId: parsed.data.brandId }, error);
    return { status: "error", message: "Something went wrong while deleting. Press Delete again: what is already gone stays gone." };
  }
}

function summary(r: DeleteClientResult): string {
  const account = { deleted: "Their login is deleted.", blocked: "Their login is blocked (payment records kept).", kept: "Their login is kept (an admin, or they have another brand)." }[r.account];
  const heygenLine = r.heygenMock
    ? "HeyGen is in test mode here, so nothing was deleted at HeyGen: delete this client's twin and voice in the HeyGen dashboard by hand."
    : `HeyGen: ${r.heygen.groups} twin, ${r.heygen.voices} voice, ${r.heygen.videos} video(s) removed.`;
  return `Client deleted. ${heygenLine} ${r.files} file(s) removed. ${account}${r.clientEmailed ? " The client was emailed." : ""}`;
}
